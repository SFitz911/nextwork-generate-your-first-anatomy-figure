// Pure model of the metronome pendulum. Everything the figure shows comes from here.
// Units: metres, kilograms, seconds, radians. Pivot at the origin, arm hangs down at θ = 0.
export const G = 9.81;
export const ARM = 0.30;        // pivot to arm tip (m)
export const ROD_MASS = 0.02;   // uniform arm (kg), centre of mass at ARM/2
export const BOB_MASS = 0.10;   // sliding weight (kg)
export const S_MIN = 0.05;      // weight range along the arm, measured from the pivot (m)
export const S_MAX = 0.28;
export const KICK = 0.05;       // escapement push per tick (rad/s)
export const DAMP = 0.0005;     // viscous damping (kg m^2 / s); holds a swing near 25° peak

// Moment of inertia about the pivot, and the restoring coefficient K so that torque = -K sin θ.
export const inertia = (s) => (ROD_MASS * ARM * ARM) / 3 + BOB_MASS * s * s;
export const restoring = (s) => ROD_MASS * G * (ARM / 2) + BOB_MASS * G * s;

// Small-angle period (s) for a weight at s.
export const smallPeriod = (s) => 2 * Math.PI * Math.sqrt(inertia(s) / restoring(s));

// Arithmetic-geometric mean, used for the exact large-amplitude period.
export function agm(a, b) {
  for (let i = 0; i < 40; i++) {
    const na = (a + b) / 2;
    const nb = Math.sqrt(a * b);
    if (Math.abs(na - nb) < 1e-12) return na;
    a = na;
    b = nb;
  }
  return a;
}

// Exact period of a pendulum released at amplitude `amplitude` (rad): T = T0 / AGM(1, cos(θ0/2)).
export function period(s, amplitude) {
  return smallPeriod(s) / agm(1, Math.cos(amplitude / 2));
}

// Beats per minute. One full swing (left and right) makes two ticks, so BPM = 120 / period.
export const bpm = (s, amplitude) => 120 / period(s, amplitude);

// Weight position whose exact period at `amplitude` equals `periodTarget`. Period rises with s.
export function positionFor(periodTarget, amplitude = 0) {
  let lo = S_MIN;
  let hi = S_MAX;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (period(mid, amplitude) < periodTarget) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Equation of motion: I θ'' = -K sin θ - damp θ'. RK4 step; a tick is a zero crossing of θ,
// where the escapement gives the arm a small push along its direction of motion.
function derivative(theta, omega, s, damp) {
  return [omega, (-restoring(s) * Math.sin(theta) - damp * omega) / inertia(s)];
}

export function step(state, s, dt, { kick = KICK, damp = DAMP } = {}) {
  const { theta, omega } = state;
  const k1 = derivative(theta, omega, s, damp);
  const k2 = derivative(theta + (dt / 2) * k1[0], omega + (dt / 2) * k1[1], s, damp);
  const k3 = derivative(theta + (dt / 2) * k2[0], omega + (dt / 2) * k2[1], s, damp);
  const k4 = derivative(theta + dt * k3[0], omega + dt * k3[1], s, damp);
  const thetaNext = theta + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  const omegaNext = omega + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  const crossed = theta !== 0 && Math.sign(theta) !== Math.sign(thetaNext);
  return {
    theta: thetaNext,
    omega: crossed ? omegaNext + kick * Math.sign(omegaNext) : omegaNext,
    tick: crossed,
  };
}
