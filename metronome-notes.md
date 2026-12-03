# Metronome first draft: notes

File to open: `figure/metronome.html` (standalone, light theme, no network).

Rebuild: `node figure/build.mjs`. Re-measure: `node figure/measure.mjs` (headless Chrome, writes `figure/shots/`).
Measurement output from the last run: `figure/shots/measure-output.json`.

## Model (figure/model.mjs, SI units)
- Arm 0.30 m from pivot, rod 0.02 kg, sliding weight 0.10 kg, weight range 0.05 to 0.28 m.
- Restoring torque K sin θ, inertia I = m·L²/3 + M·s². Weight starts at 0.2484 m, calibrated so the exact period at the starting amplitude (23.8°) is 1.000 s, i.e. 120 BPM.
- BPM = 120 / exact period, where exact period = small-angle period / AGM(1, cos(θ0/2)) and θ0 is the current amplitude.
- One tick per zero crossing, so two ticks per full swing.
- Escapement is a fixed push of 0.05 rad/s per tick, with damping 0.0005. This is a stand-in for a real escapement.

## Measured in headless Chrome (10 s windows, rising zero crossings of the arm angle sampled each animation frame)

| Step | Readout at the time | Measured over 10 s | Position |
|---|---|---|---|
| Start | 120.0 BPM, ±23.8° | 119.97 BPM (9 cycles, period 1.0002 s) | 0.2484 m |
| Drag to 0.15 m | 148.7 BPM right after the drag, 149.7 BPM at the end (±14.7°) | 149.48 BPM (12 cycles) | 0.1500 m |
| Drag to 0.27 m | 116.0 BPM right after the drag, 115.6 BPM at the end (±19.9°) | 115.68 BPM (9 cycles) | 0.271 m (target 0.27) |

Other checks: no console or page errors. The angle, position and readout were read from data attributes on the stage element.

## What did not match
- **Amplitude drifts after each move.** The fixed escapement push does not hold the swing at 24°. After the first drag the swing fell from 24° toward 15°, and after the second it moved back toward 20°. The readout follows this; it is the true current amplitude, not a fixed one.
- **10-second averages lag the live readout.** The averages are 0.1 to 0.5% off the readout at the end of the window, because the amplitude changes inside the window. The readout is the instantaneous value.
- **Drag lands about 1 mm off.** The release position was 0.2685 m in one run and 0.271 m in another, against a target of 0.27 m. Pointer latency between the last move and the release is the likely cause; not investigated further.
- **Wood does not look like wood.** The plinth is drawn in the kit's paper tones, with four faint grain lines. That is a polish item.
- **No audio.** The tick is a visual flash of the beat lamp only.

## Not done (first draft, smallest scope)
- No 4× close-ups, no `scripts/lines.mjs` line-end check, no phone (390 px) capture.
- No dark theme.
