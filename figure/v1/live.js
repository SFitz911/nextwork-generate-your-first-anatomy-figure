// Live behaviour for the metronome. The swing is integrated here with the same model the build
// uses (MODEL), and the arm and the sliding weight are drawn from its angle every frame.
const CFG = __CONFIG__;
const MODEL = (() => {
__MODEL_SRC__
return { ARM, S_MIN, S_MAX, bpm, period, step };
})();

const { P, PIV, ARM_MM, S_MIN_MM, S_MAX_MM, AMP0 } = CFG;
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const armG = svg.querySelector('[data-part="arm"]');
const weightG = svg.querySelector('[data-part="weight"]');
const lamp = svg.querySelector('[data-part="lamp"]');
const readout = document.querySelector("[data-readout]");
weightG.style.cursor = "grab";
weightG.style.touchAction = "none";
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Simulation state (metres for the position, radians for the angle).
let sMM = CFG.S0_MM;
let state = { theta: AMP0, omega: 0 };
let amp = AMP0;      // amplitude of the last completed half swing (rad)
let runPeak = 0;     // largest |θ| since the last tick
let ticks = 0;
const SUB = 1 / 2000; // RK4 sub-step (s)
let lastFrame = 0;
let frame = 0;
let visible = false;
let dragging = false;

// Arm point at local (a along the arm, b across it in the swing plane, c sideways).
const pt = (a, b, c) => {
  const th = state.theta;
  const u = [Math.sin(th), -Math.cos(th)];
  const n = [Math.cos(th), Math.sin(th)];
  return [PIV[0] + a * u[0] + b * n[0], PIV[1] + c, PIV[2] + a * u[1] + b * n[1]];
};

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

// A box along the arm: a from `a0` to `a1`, b across the plane, c sideways.
function boxPath(a0, a1, b, c) {
  const corners = [];
  for (const a of [a0, a1]) for (const bb of [-b, b]) for (const cc of [-c, c]) corners.push(k_iso(pt(a, bb, cc)));
  return hullPath(corners);
}
const k_iso = (p) => iso(p, P);

function draw() {
  const armPath = boxPath(0, ARM_MM, 2.5, 3);
  const weightPath = boxPath(sMM - 7, sMM + 7, 6, 4.5);
  const [armFill, armLine] = armG.querySelectorAll("path");
  const [weightFill, weightLine] = weightG.querySelectorAll("path");
  armFill.setAttribute("d", armPath);
  armLine.setAttribute("d", armPath);
  weightFill.setAttribute("d", weightPath);
  weightLine.setAttribute("d", weightPath);
  const deg = (state.theta * 180) / Math.PI;
  stage.dataset.theta = deg.toFixed(3);
  stage.dataset.amplitude = ((amp * 180) / Math.PI).toFixed(2);
  stage.dataset.position = (sMM / 1000).toFixed(4);
  const A = iso(PIV, P);
  const B = iso(pt(ARM_MM, 0, 0), P);
  stage.dataset.pivot = A[0].toFixed(2) + "," + A[1].toFixed(2);
  stage.dataset.tip = B[0].toFixed(2) + "," + B[1].toFixed(2);
  const bpm = MODEL.bpm(sMM / 1000, amp);
  stage.dataset.bpm = bpm.toFixed(3);
  const text = bpm.toFixed(1) + " BPM · ±" + ((amp * 180) / Math.PI).toFixed(1) + "°";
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
    runPeak = Math.max(runPeak, Math.abs(state.theta));
    if (r.tick) {
      amp = runPeak;
      runPeak = 0;
      ticks++;
      flashLamp();
    }
    left -= h;
  }
}

function loop(now) {
  const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 1 / 30) : 1 / 60;
  lastFrame = now;
  advance(dt);
  draw();
  frame = visible ? requestAnimationFrame(loop) : 0;
}
const run = () => {
  if (!frame && visible) {
    lastFrame = 0;
    frame = requestAnimationFrame(loop);
  }
};

// Drag: project the pointer onto the arm's screen axis (pivot to tip) to get the weight's position.
const toSvg = (event) => {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
};
const setFromPointer = (event) => {
  const q = toSvg(event);
  const A = iso(PIV, P);
  const B = iso(pt(ARM_MM, 0, 0), P);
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

// Keyboard: arrows move the weight 5 mm (up or right: toward the tip, slower).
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
