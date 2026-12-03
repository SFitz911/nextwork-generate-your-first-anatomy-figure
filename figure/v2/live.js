// Live behaviour for the metronome, v2. The swing is integrated here with the same model the build
// uses (MODEL). The readout is counted from the simulated ticks, so the number and the drawn swing
// come from the same motion. Parts are drawn from the state every frame.
const CFG = __CONFIG__;
const MODEL = (() => {
__MODEL_SRC__
return { ARM, S_MIN, S_MAX, HOLD_AMP, step };
})();

const { P, PIV, ARM_MM, S_MIN_MM, S_MAX_MM, S0_MM, AMP0, WHEEL, OFFSETS } = CFG;
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const armG = svg.querySelector('[data-part="arm"]');
const weightG = svg.querySelector('[data-part="weight"]');
const wheelG = svg.querySelector('[data-part="wheel"]');
const lamp = svg.querySelector('[data-part="lamp"]');
const partG = Object.fromEntries(Object.keys(OFFSETS).map((name) => [name, svg.querySelector(`[data-part="${name}"]`)]));
const readout = document.querySelector("[data-readout]");
const toggle = document.querySelector("[data-explode-toggle]");
weightG.style.cursor = "grab";
weightG.style.touchAction = "none";
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const deg = (rad) => (rad * 180) / Math.PI;

// Simulation state: positions in mm for the weight, radians for the angle, seconds for time.
let sMM = S0_MM;
let state = { theta: AMP0, omega: 0 };
let simT = 0;
let amp = AMP0;      // amplitude of the last completed half swing (rad)
let runPeak = 0;     // largest |θ| since the last tick
let ticks = [];      // times of the last three ticks (s)
let tickCount = 0;
const SUB = 1 / 4000; // RK4 sub-step (s)
let lastFrame = 0;
let frame = 0;
let visible = false;
let dragging = false;

// Explode: a tween from the current value (0 assembled, 1 exploded) to the target.
const TWEEN_MS = 700;
const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let explode = 0;
let explodeFrom = 0;
let explodeTo = 0;
let tweenStart = null;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Arm point at local (a along the rod, b across it in the swing plane, c sideways).
// The rod rises from the pivot at θ = 0 (vertical); θ is measured from vertical, toward +x.
const pt = (a, b, c) => {
  const th = state.theta;
  const u = [Math.sin(th), Math.cos(th)];
  const n = [Math.cos(th), -Math.sin(th)];
  return [PIV[0] + a * u[0] + b * n[0], PIV[1] + c, PIV[2] + a * u[1] + b * n[1]];
};
const k_iso = (p) => iso(p, P);

// Convex hull (monotone chain) of projected points, returned as an SVG path.
function hullPath(points) {
  const sorted = points.map(([x, y]) => [x, y]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper = [];
  for (const p of sorted.slice().reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const ring = lower.slice(0, -1).concat(upper.slice(0, -1));
  return "M" + ring.map(([x, y]) => x.toFixed(2) + " " + y.toFixed(2)).join("L") + "Z";
}

// A box along the rod: a from `a0` to `a1`, b across the plane, c sideways.
function boxPath(a0, a1, b, c) {
  const corners = [];
  for (const a of [a0, a1]) for (const bb of [-b, b]) for (const cc of [-c, c]) corners.push(k_iso(pt(a, bb, cc)));
  return hullPath(corners);
}

// Escape wheel: its axis runs along y, so the wheel lies in the x-z plane. Its angle is one tooth
// per tick. Teeth are small boxes on a disc; each tooth is a convex hull on screen.
const TOOTH_HALF = 2.0; // tangential half-width (mm)
const WHEEL_HALF_THICK = 2.5;
function wheelPaths(angle) {
  const C = [WHEEL.x, WHEEL.y, WHEEL.z];
  const disc = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    for (const c of [-WHEEL_HALF_THICK, WHEEL_HALF_THICK]) {
      disc.push(k_iso([C[0] + WHEEL.r * Math.cos(a), C[1] + c, C[2] + WHEEL.r * Math.sin(a)]));
    }
  }
  const pieces = [hullPath(disc)];
  for (let i = 0; i < WHEEL.teeth; i++) {
    const phi = angle + (i / WHEEL.teeth) * Math.PI * 2;
    const tooth = [];
    for (const r of [WHEEL.r - 1, WHEEL.rOut]) {
      for (const t of [-TOOTH_HALF, TOOTH_HALF]) {
        for (const c of [-WHEEL_HALF_THICK, WHEEL_HALF_THICK]) {
          const cp = Math.cos(phi);
          const sp = Math.sin(phi);
          tooth.push(k_iso([C[0] + r * cp - t * sp, C[1] + c, C[2] + r * sp + t * cp]));
        }
      }
    }
    pieces.push(hullPath(tooth));
  }
  return pieces.join("");
}

// Screen shift of a part for the current explode value (translation only; the kit's projection is affine).
const origin = k_iso([0, 0, 0]);
function shiftOf(name) {
  const off = OFFSETS[name].map((v) => v * explode);
  const q = k_iso(off);
  return [q[0] - origin[0], q[1] - origin[1]];
}

function draw() {
  const armPath = boxPath(0, ARM_MM, 2.5, 3);
  const weightPath = boxPath(sMM - 7, sMM + 7, 6, 4.5);
  const [armFill, armLine] = armG.querySelectorAll("path");
  const [weightFill, weightLine] = weightG.querySelectorAll("path");
  armFill.setAttribute("d", armPath);
  armLine.setAttribute("d", armPath);
  weightFill.setAttribute("d", weightPath);
  weightLine.setAttribute("d", weightPath);
  // One tooth per tick: the wheel turns a tooth's pitch each time the escapement releases it.
  const wheelPath = wheelPaths(-tickCount * ((2 * Math.PI) / WHEEL.teeth));
  const [wheelFill, wheelLine] = wheelG.querySelectorAll("path");
  wheelFill.setAttribute("d", wheelPath);
  wheelLine.setAttribute("d", wheelPath);

  // Explode: move each part on the screen by its offset times the current explode value.
  for (const name of Object.keys(partG)) {
    const [dx, dy] = shiftOf(name);
    partG[name].setAttribute("transform", `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
  }

  // Readout: the period is two tick intervals (each half a swing), so BPM = 60 / mean interval.
  const bpm = ticks.length >= 3 ? 60 / ((ticks[2] - ticks[0]) / 2) : null;
  const deg0 = deg(state.theta);
  stage.dataset.theta = deg0.toFixed(3);
  stage.dataset.amplitude = deg(amp).toFixed(2);
  stage.dataset.position = (sMM / 1000).toFixed(6);
  stage.dataset.exploded = explode.toFixed(3);
  const [sx, sy] = shiftOf("pendulum");
  const A = [k_iso(PIV)[0] + sx, k_iso(PIV)[1] + sy];
  const B = [k_iso(pt(ARM_MM, 0, 0))[0] + sx, k_iso(pt(ARM_MM, 0, 0))[1] + sy];
  stage.dataset.pivot = A[0].toFixed(2) + "," + A[1].toFixed(2);
  stage.dataset.tip = B[0].toFixed(2) + "," + B[1].toFixed(2);
  stage.dataset.bpm = bpm === null ? "" : bpm.toFixed(3);
  stage.dataset.ticks = String(tickCount);
  const bpmText = bpm === null ? "— BPM" : bpm.toFixed(1) + " BPM";
  const text = bpmText + " · ±" + deg(amp).toFixed(1) + "°";
  if (readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuenow", String(Math.round(sMM)));
  stage.setAttribute("aria-valuetext", text);
}

// The beat lamp lights for 120 ms on every tick.
function flashLamp() {
  lamp.setAttribute("fill", "#1a1a1a");
  setTimeout(() => lamp.setAttribute("fill", "#d6d3cb"), 120);
}

// Advance the swing by dt seconds in fixed RK4 sub-steps.
function advance(dt) {
  let left = dt;
  while (left > 1e-9) {
    const h = Math.min(SUB, left);
    const r = MODEL.step(state, sMM / 1000, h);
    state = { theta: r.theta, omega: r.omega };
    simT += h;
    runPeak = Math.max(runPeak, Math.abs(state.theta));
    if (r.tick) {
      amp = runPeak;
      runPeak = 0;
      ticks.push(simT);
      if (ticks.length > 3) ticks.shift();
      tickCount++;
      flashLamp();
    }
    left -= h;
  }
}

// Tween the explode value toward its target (calm ease; snaps if the user prefers reduced motion).
function tweenExplode(t) {
  if (tweenStart === null) tweenStart = t;
  const u = reduceMotion ? 1 : clamp((t - tweenStart) / TWEEN_MS, 0, 1);
  explode = explodeFrom + (explodeTo - explodeFrom) * easeInOut(u);
  if (u >= 1) explode = explodeTo;
}

function loop(t) {
  const dt = lastFrame ? Math.min((t - lastFrame) / 1000, 1 / 30) : 1 / 60;
  lastFrame = t;
  advance(dt);
  tweenExplode(t);
  draw();
  frame = visible ? requestAnimationFrame(loop) : 0;
}
const run = () => {
  if (!frame && visible) {
    lastFrame = 0;
    frame = requestAnimationFrame(loop);
  }
};

function setExploded(on) {
  explodeFrom = explode;
  explodeTo = on ? 1 : 0;
  tweenStart = null;
  toggle.setAttribute("aria-pressed", String(on));
  toggle.textContent = on ? "Assemble" : "Explode";
  run();
}
toggle.addEventListener("click", () => setExploded(explodeTo === 0));
document.addEventListener("keydown", (event) => {
  if ((event.key === "e" || event.key === "E") && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    setExploded(explodeTo === 0);
  }
});

// Drag: project the pointer onto the rod's screen axis (pivot to tip) to get the weight's position.
const toSvg = (event) => {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
};
const setFromPointer = (event) => {
  const q = toSvg(event);
  const [sx, sy] = shiftOf("pendulum");
  const A = [k_iso(PIV)[0] + sx, k_iso(PIV)[1] + sy];
  const B = [k_iso(pt(ARM_MM, 0, 0))[0] + sx, k_iso(pt(ARM_MM, 0, 0))[1] + sy];
  const ab = [B[0] - A[0], B[1] - A[1]];
  const len2 = ab[0] * ab[0] + ab[1] * ab[1];
  const f = ((q.x - A[0]) * ab[0] + (q.y - A[1]) * ab[1]) / len2;
  sMM = clamp(f * ARM_MM, S_MIN_MM, S_MAX_MM);
  draw();
  run();
};
weightG.addEventListener("pointerdown", (event) => {
  dragging = true;
  weightG.setPointerCapture(event.pointerId);
  setFromPointer(event);
  event.preventDefault();
});
weightG.addEventListener("pointermove", (event) => {
  if (dragging) setFromPointer(event);
});
const endDrag = (event) => {
  dragging = false;
  if (weightG.hasPointerCapture(event.pointerId)) weightG.releasePointerCapture(event.pointerId);
};
weightG.addEventListener("pointerup", endDrag);
weightG.addEventListener("pointercancel", endDrag);

// Keyboard on the figure: arrows move the weight 5 mm (up or right: toward the tip, slower).
stage.addEventListener("keydown", (event) => {
  const delta = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[event.key];
  if (!delta) return;
  event.preventDefault();
  sMM = clamp(sMM + delta, S_MIN_MM, S_MAX_MM);
  draw();
  run();
});

new IntersectionObserver((entries) => {
  visible = entries[entries.length - 1].isIntersecting;
  if (visible) run();
}, { rootMargin: "120px 0px" }).observe(stage);

draw();
