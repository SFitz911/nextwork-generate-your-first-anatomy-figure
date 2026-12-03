// Builds figure/metronome.html: a standalone, light-theme isometric mechanical metronome.
// Geometry is in millimetres (1 unit = 1 mm). The swing comes from model.mjs; live.js
// integrates it in the page and draws the arm and weight from the same numbers.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../.claude/skills/anatomy/kit/iso-kit.mjs";
import { kitScript } from "../../.claude/skills/anatomy/scripts/inline-kit.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WIDTH = 560;
const HEIGHT = 440;

// Plinth and column (mm). The pivot sits on top of the column, in front of it.
const PLATE = { x: -95, y: -50, w: 190, d: 100, r: 10 };
const FOOT_H = 5;
const PLINTH_H = 12;
const PLINTH_TOP = FOOT_H + PLINTH_H;
const PIV_Z = 330;
const POST = { x: 0, y: -22, r: 8 };
const CAP = { x: -12, y: -34, w: 24, d: 14, r: 4 };
const ARM_Y = -12;
const ARM_MM = M.ARM * 1000;
const S_MIN_MM = M.S_MIN * 1000;
const S_MAX_MM = M.S_MAX * 1000;

// Starting amplitude (the steady swing this model settles to, measured in node: 23.8°)
// and the weight position that gives exactly 120 BPM at that amplitude.
const AMP0 = (23.8 * Math.PI) / 180;
const S0_MM = M.positionFor(1.0, AMP0) * 1000;

const PTS_SWEEP = [30, -30].map((deg) => {
  const r = (deg * Math.PI) / 180;
  return [ARM_MM * Math.sin(r), ARM_Y, PIV_Z - ARM_MM * Math.cos(r)];
});
const P = k.fitProjection(
  [...k.boxCorners(PLATE, 0, PIV_Z + 8), ...PTS_SWEEP, [POST.x, POST.y, PIV_Z + 8]],
  WIDTH,
  HEIGHT,
  { pad: 26, azimuth: 40 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));

function plinth() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, 0, PLINTH_TOP, P)}"/>`];
  for (const [x, y] of byDepth(k.corners(PLATE, 14))) {
    out.push(S(k.cylinder(x, y, 6, 0, FOOT_H, P, 24, 1), { tone: "lo" }));
  }
  out.push(S(k.slabOf(PLATE, FOOT_H, PLINTH_H, P, 10, 2.2), { tone: "mid" }));
  // Wood grain: straight lines that run edge to edge across the flat top.
  const grain = [-30, -12, 6, 24].map((y) => k.lineOnTop([PLATE.x, y], [PLATE.x + PLATE.w, y], PLINTH_TOP, P));
  out.push(L(grain.join(""), { tone: "faint" }));
  // Four screws at the corners, each a ring and a dot.
  const screws = k.corners(PLATE, 12);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.4, PLINTH_TOP, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, PLINTH_TOP])), { size: 0.5 }));
  // Beat lamp on the front-right of the top, lit on every tick by live.js.
  const lamp = at([64, -30, PLINTH_TOP]);
  out.push(`<circle class="iso-lamp-ring" cx="${lamp[0]}" cy="${lamp[1]}" r="3.4"/>`);
  out.push(`<circle data-part="lamp" cx="${lamp[0]}" cy="${lamp[1]}" r="2.2" fill="#d6d3cb" stroke="#1a1a1a" stroke-width="0.4"/>`);
  return out.join("");
}

function column() {
  const out = [];
  out.push(S(k.cylinder(POST.x, POST.y, POST.r, PLINTH_TOP, PIV_Z - PLINTH_TOP, P, 32, 0.8), { tone: "mid" }));
  out.push(S(k.slabOf(CAP, PIV_Z - 8, 16, P, 8, 1.5), { tone: "hi", crease: "lo" }));
  // Axle: a short bar from the cap to the arm, with a dot at each end.
  out.push(L(k.segment([0, CAP.y + CAP.d, PIV_Z], [0, ARM_Y - 3, PIV_Z], P), { tone: "mid" }));
  out.push(D([at([0, CAP.y + CAP.d, PIV_Z]), at([0, ARM_Y - 3, PIV_Z])], { size: 0.6 }));
  return out.join("");
}

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "A mechanical metronome on a wooden plinth. A pendulum arm pivots on top of a column; a weight slides along the arm. Sliding the weight up the arm lengthens the swing and slows the tempo; sliding it down quickens it.",
  body: [
    plinth(),
    column(),
    `<g data-part="arm"><path class="iso-fill" d=""/><path class="iso-line" data-tone="mid" d=""/></g>`,
    `<g data-part="weight" class="iso-grab"><path class="iso-fill" d=""/><path class="iso-line" data-tone="hi" d=""/></g>`,
  ],
});

// Depth check: the arm must be drawn over the column for the live order to be right.
const armDepth = k.depthOf([0, ARM_Y, PIV_Z - ARM_MM / 2], P);
const postDepth = k.depthOf([POST.x, POST.y, PIV_Z - ARM_MM / 2], P);
console.log("arm nearer than column:", armDepth > postDepth, { armDepth: armDepth.toFixed(1), postDepth: postDepth.toFixed(1) });

const config = {
  P,
  PIV: [0, ARM_Y, PIV_Z],
  ARM_MM,
  S_MIN_MM,
  S_MAX_MM,
  S0_MM,
  AMP0,
};
const modelSrc = readFileSync(join(HERE, "model.mjs"), "utf8").replace(/^export /gm, "");
const live = readFileSync(join(HERE, "live.js"), "utf8")
  .replace("__CONFIG__", () => JSON.stringify(config))
  .replace("__MODEL_SRC__", () => modelSrc);

const body = k.plateHtml({
  fig: "Fig 1",
  title: "Metronome",
  hint: "Drag the weight along the arm",
  readout: "120.0 BPM",
  keys: [
    { mark: "lit", label: "Sliding weight: drag to change the swing" },
    { mark: "raised", label: "Wooden plinth and column" },
  ],
  caption:
    "A mechanical metronome. Each full swing makes two ticks. A weight higher on the arm slows the swing and lowers the tempo; the readout is the exact period at the swing's current amplitude.",
  body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Metronome weight position along the arm" aria-valuemin="${Math.round(S_MIN_MM)}" aria-valuemax="${Math.round(S_MAX_MM)}" aria-valuenow="${Math.round(S0_MM)}">${svg}</div>`,
});

const out = join(HERE, "metronome.html");
writeFileSync(out, k.pageHtml({ title: "Metronome", theme: "light", body, script: kitScript() + "\n" + live }));
console.log("wrote", out);
