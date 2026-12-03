# Review notes: the metronome figure

Files: `figure/model.mjs` (the physics), `figure/live.js` (the live behaviour), `figure/metronome.html` (the built figure). Measurements come from the earlier run saved in `figure/shots/measure-output.json`. For this review I re-ran only the model functions in Node to check the numbers. I did not re-run the Chrome measurement.

## What is simplified, approximated, or left out

- **The escapement is replaced by a fixed push.** A real metronome's escapement is a small mechanism that catches the arm and gives it a short impulse each time it swings past the centre. Here it is one constant: each zero crossing adds 0.05 rad/s to the arm's speed (`figure/model.mjs:9`, `:68`). It has no teeth, no pallet, and no timing.
- **The spring is absent.** The restoring force is gravity alone (`model.mjs:14`, torque = −K sin θ). Many wind-up metronomes are inverted pendulums driven by a spring, with the pivot at the bottom. The figure is a hanging pendulum with the pivot at the top. Both make a heavier outer weight slow the beat, but the physics is different.
- **The masses and lengths are assumed, not measured.** The arm is 0.30 m, the rod 0.02 kg, the weight 0.10 kg, and the damping 0.0005 kg·m²/s (`model.mjs:4–10`). None of these was taken from a real instrument.
- **The rod is a uniform thin bar and the weight is a point mass.** The drawn weight is a box 14 mm long (`live.js:68`), and its size is not used in the physics.
- **Damping is one linear constant.** Real losses in bearings and air are not modelled separately.
- **Ticks are exact zero crossings.** The sound is not modelled. The beat lamp flashes for 120 ms (`live.js:92–95`).
- **Drag is approximate.** The pointer is projected onto the arm's screen axis (`live.js:136–143`), and the release landed about 1 mm from target in the earlier runs.
- **The drawing is isometric and flat.** The swing is drawn in a plane, and the depth ordering is hand-built.

## The single most important simplification

**The tempo is not counted from the mechanism. It is a free-pendulum formula, and the escapement is assumed never to change the period.**

Where it appears:

1. The inertia and restoring coefficient come from the weight position `s` (`model.mjs:13–14`).
2. The small-angle period is `T0 = 2π √(I/K)` (`model.mjs:17`).
3. The large-amplitude correction is `T = T0 / AGM(1, cos(θ0/2))` (`model.mjs:20–34`).
4. The readout is `BPM = 120 / T` (`model.mjs:37`), using the current amplitude θ0. The live code shows this in `live.js:83–85`.
5. The weight position for a target tempo is found by bisection (`model.mjs:40–49`). The start position 0.2484 m is chosen so that 120 BPM holds at 23.8° (`figure/build.mjs:30–31`).

The escapement only sets the amplitude (`live.js:105–109`, the peak of the last half swing). Because the kick is fixed, the amplitude drifts after each move: from 24° to 14.7° after the first drag and to 19.9° after the second (`measure-output.json`). The tempo only responds to that drift through the amplitude correction. Recomputed here:

| Position (m) | Amplitude | Exact period (s) | BPM |
|---|---|---|---|
| 0.2484 | 23.8° | 1.0000 | 120.00 |
| 0.2484 | 14.7° | 0.9934 | 120.80 |
| 0.15 | 24.1° | 0.8072 | 148.67 |
| 0.15 | 14.7° | 0.8015 | 149.71 |
| 0.271 | 19.9° | 1.0384 | 115.56 |

The amplitude drift moves the tempo by under 1%, about 0.8 BPM at 120. The bigger question is whether the escapement changes the period in a real instrument, and the figure assumes it does not.

**What the checks do and do not show.** The Chrome run measured the tick rate in the page: 119.97, 149.48, and 115.68 BPM against readouts of 120.0, 148.7–149.7, and 115.6–116.0. This shows the code matches its own formula. It does not show that the formula matches a real metronome. No real metronome was measured.

## Why watching the motion may teach more than a paragraph

This is a reasoned expectation, not something I tested with readers.

- **Cause and effect is visible.** Dragging the weight outward slows the arm, and the BPM number changes in the same frame. A paragraph has to say "a heavier outer weight lowers the rate". The figure shows the arm slowing as the weight moves, which is easier to remember.
- **The scale is concrete.** Moving the weight 0.12 m changes the beat from 120 to about 150 BPM. Seeing the arm sweep a different arc at each position makes the numbers feel physical.
- **It also teaches a wrong lesson.** The amplitude readout drops from 24° to 15° after a drag, so the figure suggests a metronome's swing changes when you move the weight. That is a consequence of the fixed kick. A real escapement keeps the amplitude steady, so a learner watching this could come away with a false picture. The drift should be fixed or labelled before the figure is used to teach.

## Open items

- Check the escapement against a real mechanism, or at least state clearly that the kick is a stand-in.
- Decide whether the figure should be a hanging pendulum or an inverted, spring-driven one.
- Label the masses and lengths as assumptions in the figure.
- Re-run `figure/measure.mjs` after any change to `model.mjs`.

## v2 changes

Files: v2 is `figure/v2/metronome.html` (standalone). Its sources are `model.mjs`, `live.js` and `build.mjs`; the checks are `check-model.mjs` (Node) and `measure.mjs` (headless Chrome). v1 is kept unchanged in `figure/v1/` (its `build.mjs` import paths now point to `../../.claude`, so it rebuilds from its new folder; I did not rebuild it). Screenshots are in `docs/`. The v1 numbers above still describe v1.

**What I corrected**

- **The tempo now comes from the mechanism.** The arm is a rod with a sliding weight, pivoted at its foot and pushed back by a spring, like a real wind-up metronome. The equation is I(s)θ'' = −kθ + G(s) sin θ − cθ', with I = mL²/3 + Ms² and G = g(mL/2 + Ms). The page integrates this equation. The readout counts the ticks: BPM = 60 / mean of the last two tick intervals. The page uses no closed-form tempo.
- **The readout and the drawn swing agree.** The table below compares them directly.
- **The amplitude no longer drifts.** At each tick the escapement sets the arm's energy to what a 24° swing needs. In v1 the fixed kick let the swing fall from 24° to 15° after a drag.
- **The weight range is 0.13 to 0.28 m**, which gives 67 to 199 BPM with 120 BPM at 0.20 m (`check-model.mjs`). v1 used 0.05 to 0.28 m with its own formula; I did not re-compute its tempo range.
- **The exploded view** is toggled with E or the button. It pulls apart the front and right panels, the top plate with the pivot block, the pendulum, the spring barrel and the escape wheel. The motion eases over 0.7 s and snaps when reduced motion is requested.

**Still simplified**

- **The escapement is a governor, not a mechanism.** It resets the arm's energy at every tick to a 24° swing. There are no pallets, no spring run-down and no gear train. The held amplitude is therefore a modelling choice, not a measured result. A real escapement holds the amplitude with a small fixed impulse, and its amplitude can depend on the weight. The steady amplitude here comes from the governor, so it says nothing about a real instrument.
- **The escape wheel turns one tooth per tick** but is not linked to the rod, and it is small at this scale.
- **The spring** has a linear torque with k = 0.402 N·m/rad. It is calibrated to 120 BPM at 0.20 m, not measured.
- **The masses and the length are still assumed:** rod 0.02 kg, weight 0.10 kg, arm 0.30 m. The weight is a point mass in the physics, and the rod is uniform.
- **Damping** is one viscous term, 0.0002 N·m·s/rad. It lowers the peak by about 0.1°.
- **Timing** is stamped at the 0.25 ms sub-step, so the readout can be off by about 0.02%. That is far below the 0.1 BPM display.
- **The readout changes only at ticks.** After a drag it takes 0.73 s (to 0.15 m) and 1.88 s (to 0.27 m) to get within 0.5% of the model's value.
- **Explode is a screen-space shift with a fixed draw order.** Parts can overlap in the wrong order while they move. I checked the assembled and exploded screenshots by eye; the reassembled one was saved but not inspected.
- **Not done:** no sound, no dark theme, no close-ups, no phone-size capture. Only one headless window size (700×1000) was tested.

**Measured numbers** (`figure/v2/measure-output.json`; headless Chrome, 10 s windows; "measured" is from the rising zero crossings of the drawn arm angle, sampled each animation frame; "theory" is the model's exact period at the measured amplitude)

| State | Weight (m) | Readout mean (BPM) | Measured (BPM) | Theory (BPM) | Cycles | Peak (°) |
|---|---|---|---|---|---|---|
| Start, assembled | 0.200 | 119.982 | 119.984 | 119.983 | 9 | 23.87 |
| Dragged to 0.15, assembled | 0.150 | 171.393 | 171.393 | 171.392 | 13 | 23.86 |
| Dragged to 0.27, assembled | 0.270 | 72.707 | 72.706 | 72.708 | 5 | 23.88 |
| Exploded, at 0.27 | 0.270 | 72.708 | 72.711 | 72.708 | 2 | 23.88 |
| Reassembled, at 0.27 | 0.270 | 72.707 | 72.705 | 72.708 | 3 | 23.88 |

Readout against measured agrees to about 0.01% in every window. Console and page errors: none. The exploded and reassembled rows show the same tempo as the assembled one, and every part returns to zero offset after reassembly.

Model check (`check-model.mjs`, Node): the quadrature agrees with the small-amplitude period as the amplitude goes to zero (1.01379 s at 0.20 m). The integrated readout agrees with the exact period at the measured peak to within 0.02%, at 0.13, 0.20 and 0.28 m.

Screenshots (`docs/`): `v2-assembled.png`, `v2-exploded.png`, `v2-reassembled.png`, `v2-drag-0.15m.png`, `v2-drag-0.27m.png`.

**Open items after v2**

- Check the escapement against a real mechanism. The governor is still a stand-in.
- The hanging-versus-inverted question is settled: v2 is inverted and spring-driven.
- Label the masses, the length and the spring constant as assumptions in the figure.
- Re-run `figure/v2/measure.mjs` and `figure/v2/check-model.mjs` after any change to `model.mjs`.
