// Node check of the v2 model (no browser). It checks three things:
//   1. The quadrature for the exact period converges to the small-amplitude period as the amplitude goes to 0.
//   2. Integrating the same step() the page uses, with the tick counting the readout uses, gives the
//      exact period at the measured peak amplitude, at three weight positions.
//   3. The starting weight (0.20 m) gives 120 BPM at the held amplitude.
// Run: node figure/v2/check-model.mjs
import * as M from "./model.mjs";

console.log("1. quadrature at 0.20 m:");
for (const n of [100, 400, 4000]) {
  console.log(`   n=${n} exact(24°)=${M.exactPeriod(0.2, M.HOLD_AMP, n).toFixed(7)} exact(0.001 rad)=${M.exactPeriod(0.2, 0.001, n).toFixed(7)} small T0=${M.smallPeriod(0.2).toFixed(7)}`);
}

// The same loop as live.js: fixed RK4 sub-steps, a tick on each zero crossing, the readout from the last two intervals.
function integrate(s, seconds) {
  const dt = 1 / 4000;
  let state = { theta: M.HOLD_AMP, omega: 0 };
  let t = 0;
  let runPeak = 0;
  let amp = M.HOLD_AMP;
  const ticks = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    const r = M.step(state, s, dt);
    state = { theta: r.theta, omega: r.omega };
    t += dt;
    runPeak = Math.max(runPeak, Math.abs(state.theta));
    if (r.tick) {
      amp = runPeak;
      runPeak = 0;
      ticks.push(t);
      if (ticks.length > 3) ticks.shift();
    }
  }
  const readoutBpm = (60 / ((ticks[2] - ticks[0]) / 2));
  return { readoutBpm, amp };
}

console.log("2. integrated readout against the exact period at the measured peak:");
for (const s of [0.13, 0.2, 0.28]) {
  const { readoutBpm, amp } = integrate(s, 30);
  const exactBpm = 120 / M.exactPeriod(s, amp);
  console.log(`   s=${s.toFixed(2)} peak=${((amp * 180) / Math.PI).toFixed(3)}° readout=${readoutBpm.toFixed(4)} exact-at-peak=${exactBpm.toFixed(4)} relative diff=${(((readoutBpm - exactBpm) / exactBpm) * 100).toExponential(2)}%`);
}

console.log("3. starting weight:");
console.log(`   s=0.20 m exact BPM at HOLD_AMP=${(120 / M.exactPeriod(0.2, M.HOLD_AMP)).toFixed(4)}; SPRING=${M.SPRING}; stable at S_MAX=${M.SPRING > M.gravity(M.S_MAX)}`);
console.log(`   tempo range over [${M.S_MIN}, ${M.S_MAX}] m: ${(120 / M.exactPeriod(M.S_MAX, M.HOLD_AMP)).toFixed(1)} to ${(120 / M.exactPeriod(M.S_MIN, M.HOLD_AMP)).toFixed(1)} BPM`);
