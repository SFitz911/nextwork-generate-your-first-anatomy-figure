// Headless check of figure/v2/metronome.html in Chrome over the DevTools protocol.
// For each state it samples, on every animation frame inside the page, the drawn arm angle
// (data-theta) and the readout (data-bpm). The measured tempo comes from the drawn angle's rising
// zero crossings; the readout is the page's own number; the theory is the model's exact period
// at the measured amplitude. Run: node figure/v2/measure.mjs
// Writes screenshots to docs/ and the numbers to figure/v2/measure-output.json.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const PAGE = pathToFileURL(join(HERE, "metronome.html")).href;
const DOCS = join(ROOT, "docs");
mkdirSync(DOCS, { recursive: true });
const PORT = 9334;
const PROFILE = join(HERE, ".chrome-profile"); // inside the project; removed at the end

const chrome = spawn(
  "google-chrome",
  ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--window-size=700,1000",
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, "about:blank"],
  { stdio: "ignore" },
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let i = 0; i < 80; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(150);
  }
  throw new Error("Chrome did not start");
}

const wsUrl = await connect();
const ws = new WebSocket(wsUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let nextId = 1;
const pending = new Map();
const errors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
  }
  if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "eval failed");
  return r.result.value;
};
const shot = async (name) => {
  const r = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(DOCS, name), Buffer.from(r.data, "base64"));
  return name;
};

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 700, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url: PAGE });
await sleep(1500);

const read = () => evaluate(`(() => {
  const s = document.querySelector('.iso-stage');
  return { readout: document.querySelector('[data-readout]').textContent, bpm: s.dataset.bpm === '' ? null : +s.dataset.bpm,
    amplitude: +s.dataset.amplitude, position: +s.dataset.position, theta: +s.dataset.theta, exploded: +s.dataset.exploded,
    ticks: +s.dataset.ticks, pivot: s.dataset.pivot, tip: s.dataset.tip };
})()`);

// Sample each animation frame for `ms`: drawn angle (deg) and the readout's bpm (null before two ticks).
const sample = (ms) => evaluate(`new Promise((resolve) => {
  const s = document.querySelector('.iso-stage');
  const out = [];
  const t0 = performance.now();
  const tick = () => {
    const now = performance.now();
    out.push([now - t0, +s.dataset.theta, s.dataset.bpm === '' ? null : +s.dataset.bpm, +s.dataset.amplitude]);
    if (now - t0 < ${ms}) requestAnimationFrame(tick); else resolve(out);
  };
  requestAnimationFrame(tick);
})`);

// Measured tempo from the drawn angle: rising zero crossings, linearly interpolated between frames.
function analyse(samples) {
  const crossings = [];
  let peak = 0;
  for (let i = 1; i < samples.length; i++) {
    const [t1, a1] = samples[i - 1];
    const [t2, a2] = samples[i];
    peak = Math.max(peak, Math.abs(a2));
    if (a1 < 0 && a2 >= 0) crossings.push(t1 + ((0 - a1) * (t2 - t1)) / (a2 - a1));
  }
  const periods = crossings.slice(1).map((t, i) => (t - crossings[i]) / 1000);
  const mean = periods.reduce((a, b) => a + b, 0) / periods.length;
  const spread = Math.max(...periods) - Math.min(...periods);
  const readouts = samples.map((r) => r[2]).filter((v) => v !== null);
  const readoutMean = readouts.reduce((a, b) => a + b, 0) / readouts.length;
  const ampMean = samples.map((r) => r[3]).reduce((a, b) => a + b, 0) / samples.length;
  return {
    cycles: periods.length,
    measuredPeriodS: mean,
    measuredBpm: 120 / mean,
    periodSpreadS: spread,
    drawnPeakDeg: peak,
    readoutBpmMean: readoutMean,
    readoutBpmMin: Math.min(...readouts),
    readoutBpmMax: Math.max(...readouts),
    readoutAmpMeanDeg: ampMean,
  };
}

const report = {};
const withTheory = (state, result) => {
  const amp = (result.readoutAmpMeanDeg * Math.PI) / 180;
  const T = M.exactPeriod(state.position, amp);
  result.theoryPeriodS = T;
  result.theoryBpm = 120 / T;
  return result;
};

// State 1: assembled, start position.
report.start = await read();
report.startWindow = withTheory({ position: report.start.position }, analyse(await sample(10000)));
report.startShot = await shot("v2-assembled.png");
report.startAfter = await read();

// Drag: press on the weight, then move the pointer in steps along the rod's current screen axis.
const pointAt = (f) => evaluate(`(() => {
  const s = document.querySelector('.iso-stage');
  const svg = s.querySelector('svg');
  const ctm = svg.getScreenCTM();
  const [ax, ay] = s.dataset.pivot.split(',').map(Number);
  const [bx, by] = s.dataset.tip.split(',').map(Number);
  const p = svg.createSVGPoint(); p.x = ax + (bx - ax) * ${f}; p.y = ay + (by - ay) * ${f};
  const q = p.matrixTransform(ctm);
  return [q.x, q.y];
})()`);
const dragTo = async (targetS) => {
  const ANCHOR = 0.3; // rod length in metres (model.ARM)
  const w = await evaluate(`(() => { const r = document.querySelector('[data-part="weight"] path').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const from = await read();
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: w[0], y: w[1] });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: w[0], y: w[1], button: "left", buttons: 1, clickCount: 1 });
  const steps = 12;
  const start = from.position;
  let last = w;
  for (let i = 1; i <= steps; i++) {
    const want = start + ((targetS - start) * i) / steps;
    last = await pointAt(want / ANCHOR);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: last[0], y: last[1], button: "left", buttons: 1 });
    await sleep(30);
  }
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: last[0], y: last[1], button: "left", buttons: 0, clickCount: 1 });
  return { grab: w, released: last };
};

// Time after the release until the readout is within 0.5% of the theory, from the samples.
const settleSeconds = (samples, theoryBpm) => {
  let last = -1;
  samples.forEach(([t, , bpm]) => { if (bpm === null || Math.abs(bpm - theoryBpm) / theoryBpm > 0.005) last = t; });
  return last < 0 ? 0 : (last + (1000 / 60)) / 1000;
};

// Two weight positions, measured the same way. Each drag is followed by a settling trace (the readout
// against the theory), then a ten-second window, which starts after the readout has settled.
for (const [key, target, file] of [["dragA", 0.15, "v2-drag-0.15m.png"], ["dragB", 0.27, "v2-drag-0.27m.png"]]) {
  report[key] = { target };
  report[key].geom = await dragTo(target);
  report[key].afterDrag = await read();
  const pos = report[key].afterDrag.position;
  const settleSamples = await sample(6000);
  const theoryNow = 120 / M.exactPeriod(pos, (report[key].afterDrag.amplitude * Math.PI) / 180);
  report[key].settle = { theoryBpm: theoryNow, settledAfterS: settleSeconds(settleSamples, theoryNow), trace: settleSamples.filter((_, i) => i % 6 === 0).map(([t, , bpm]) => [Math.round(t), bpm === null ? null : +bpm.toFixed(2)]) };
  report[key].window = withTheory({ position: (await read()).position }, analyse(await sample(10000)));
  report[key].after = await read();
  report[key].shot = await shot(file);
}

// Exploded view: press E, wait for the tween, capture, and measure the swing with the parts apart.
await send("Input.dispatchKeyEvent", { type: "keyDown", key: "e", code: "KeyE", text: "e", windowsVirtualKeyCode: 69 });
await send("Input.dispatchKeyEvent", { type: "keyUp", key: "e", code: "KeyE", windowsVirtualKeyCode: 69 });
await sleep(1200);
report.explodedState = await read();
report.explodedWindow = withTheory({ position: report.explodedState.position }, analyse(await sample(6000)));
report.explodedShot = await shot("v2-exploded.png");
const partTransforms = `[...document.querySelectorAll('.iso-stage svg g[data-part]')].filter((g) => g.getAttribute('transform') && g.dataset.part !== 'wheel').map((g) => g.dataset.part + ' ' + g.getAttribute('transform'))`;
report.explodedTransforms = await evaluate(partTransforms);
report.explodedButton = await evaluate(`document.querySelector('[data-explode-toggle]').textContent + ' aria-pressed=' + document.querySelector('[data-explode-toggle]').getAttribute('aria-pressed')`);

// Back to assembled with the button, to check that the parts return to their places.
await evaluate(`document.querySelector('[data-explode-toggle]').click(); 'ok'`);
await sleep(1200);
report.reassembled = await read();
report.reassembledTransforms = await evaluate(partTransforms);
report.reassembledButton = await evaluate(`document.querySelector('[data-explode-toggle]').textContent + ' aria-pressed=' + document.querySelector('[data-explode-toggle]').getAttribute('aria-pressed')`);
report.reassembledWindow = withTheory({ position: report.reassembled.position }, analyse(await sample(6000)));
report.reassembledShot = await shot("v2-reassembled.png");

report.errors = errors;
console.log(JSON.stringify(report, null, 2));
writeFileSync(join(HERE, "measure-output.json"), JSON.stringify(report, null, 2));
ws.close();
chrome.kill();
await sleep(500);
rmSync(PROFILE, { recursive: true, force: true });
