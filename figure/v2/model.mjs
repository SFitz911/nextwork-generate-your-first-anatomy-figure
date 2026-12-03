// Pure model of the metronome, v2. Everything the figure shows comes from here.
// Units: metres, kilograms, seconds, radians, newton-metres.
//
// The arm is a uniform rod with a sliding weight, pivoted at its foot (an inverted pendulum,
// as in a real wind-up metronome). A spring pushes it back toward upright. Gravity pulls it
// further from upright, so the weight's position sets how stiff the system is.
//   I(s) θ'' = -SPRING θ + GRAV(s) sin θ - DAMP θ'
// The tempo is NOT a formula: the page integrates this equation, and the readout counts the
// ticks in that integration. The closed-form numbers below are only cross-checks.

export const G = 9.81;
export const ARM = 0.30;        // pivot to tip (m)
export const ROD_MASS = 0.02;   // uniform arm (kg), centre of mass at ARM/2
export const BOB_MASS = 0.10;   // sliding weight (kg)
export const S_MIN = 0.13;      // weight range along the arm, from the pivot (m): about 190 to 67 BPM
export const S_MAX = 0.28;
export const SPRING = 0.402324; // spring torque per radian (N m / rad); gives exactly 120 BPM at 0.20 m
export const DAMP = 0.0002;     // viscous damping (N m s / rad): small, so the held swing stays near HOLD_AMP
export const HOLD_AMP = (24 * Math.PI) / 180; // amplitude the escapement holds (rad)
export const TICK_ESCAPE_GAIN = 1; // escapement sets the arm's energy at each tick (1 = full reset)

// Moment of inertia about the pivot: rod (m L²/3) plus a point mass at s.
export const inertia = (s) => (ROD_MASS * ARM * ARM) / 3 + BOB_MASS * s * s;
// Gravity's destabilising torque per unit sin θ: the rod's weight at L/2 plus the sliding weight at s.
export const gravity = (s) => G * (ROD_MASS * (ARM / 2) + BOB_MASS * s);
// Potential energy relative to upright: spring energy minus the gravity term.
export const potential = (theta, s) => (SPRING * theta * theta) / 2 + gravity(s) * (Math.cos(theta) - 1);

// Small-amplitude period (s): T0 = 2π sqrt(I / (SPRING - GRAV)).
export const smallPeriod = (s) => 2 * Math.PI * Math.sqrt(inertia(s) / (SPRING - gravity(s)));

// Exact period of the conservative system at amplitude A (rad), by quadrature.
// T = 4 ∫0^A dθ / sqrt(2 (V(A) - V(θ)) / I). The substitution θ = A sin φ removes the endpoint singularity.
export function exactPeriod(s, amplitude, n = 400) {
  const I = inertia(s);
  const VA = potential(amplitude, s);
  // dV/dθ at the turning point; at φ = π/2 the integrand has the finite limit sqrt(A I / V'(A)).
  const slope = SPRING * amplitude - gravity(s) * Math.sin(amplitude);
  const endValue = Math.sqrt((amplitude * I) / slope);
  const f = (phi) => {
    if (phi >= Math.PI / 2 - 1e-12) return endValue;
    const th = amplitude * Math.sin(phi);
    const d = 2 * (VA - potential(th, s)) / I;
    return (amplitude * Math.cos(phi)) / Math.sqrt(d);
  };
  // Simpson over φ in [0, π/2]
  const h = (Math.PI / 2) / n;
  let sum = f(0) + f(Math.PI / 2);
  for (let i = 1; i < n; i++) sum += f(i * h) * (i % 2 ? 4 : 2);
  return 4 * (sum * h / 3);
}

// Weight position whose exact period at HOLD_AMP equals `periodTarget`. Period rises with s.
export function positionFor(periodTarget, amplitude = HOLD_AMP) {
  let lo = S_MIN;
  let hi = S_MAX;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (exactPeriod(mid, amplitude) < periodTarget) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// Energy at a tick: θ = 0, so the total energy is the arm's kinetic energy alone.
// The escapement sets that energy to what a swing of HOLD_AMP needs (see the notes).
export function escapementSpeed(s, omega) {
  const target = potential(HOLD_AMP, s);
  const current = (inertia(s) * omega * omega) / 2;
  const next = current + TICK_ESCAPE_GAIN * (target - current);
  return Math.sign(omega) * Math.sqrt((2 * Math.max(next, 0)) / inertia(s));
}

// Equation of motion: I θ'' = -SPRING θ + GRAV sin θ - DAMP θ'. RK4 step. A tick is a zero crossing of θ.
function derivative(theta, omega, s) {
  return [omega, (-SPRING * theta + gravity(s) * Math.sin(theta) - DAMP * omega) / inertia(s)];
}

export function step(state, s, dt) {
  const { theta, omega } = state;
  const k1 = derivative(theta, omega, s);
  const k2 = derivative(theta + (dt / 2) * k1[0], omega + (dt / 2) * k1[1], s);
  const k3 = derivative(theta + (dt / 2) * k2[0], omega + (dt / 2) * k2[1], s);
  const k4 = derivative(theta + dt * k3[0], omega + dt * k3[1], s);
  const thetaNext = theta + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
  const omegaNext = omega + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
  const crossed = theta !== 0 && Math.sign(theta) !== Math.sign(thetaNext);
  return {
    theta: thetaNext,
    omega: crossed ? escapementSpeed(s, omegaNext) : omegaNext,
    tick: crossed,
  };
}
