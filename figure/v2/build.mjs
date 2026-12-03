// Builds figure/v2/metronome.html: a standalone, light-theme isometric metronome, v2.
// Geometry is in millimetres (1 unit = 1 mm), z up. The swing comes from model.mjs; live.js
// integrates it in the page, counts the ticks for the readout, and draws the arm, the weight and
// the escape wheel from the same numbers. Press E (or the button) to explode the assembly.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../.claude/skills/anatomy/kit/iso-kit.mjs";
import { kitScript } from "../../.claude/skills/anatomy/scripts/inline-kit.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const WIDTH = 560;
const HEIGHT = 440;

// Base (plinth), as in v1.
const PLATE = { x: -95, y: -50, w: 190, d: 100, r: 10 };
const FOOT_H = 5;
const PLINTH_H = 12;
const PLINTH_TOP = FOOT_H + PLINTH_H; // 17

// Case: four walls and a top plate. The front (+y, toward the viewer) and right (+x) walls and the
// top plate come off in the exploded view. The case is open at the bottom only where it sits on the base.
const WALL_TOP = 147;
const PANEL_T = 6;
const WALLS = {
  left: { x: -50, y: -40, w: PANEL_T, d: 80, r: 0 },
  back: { x: -44, y: -40, w: 88, d: PANEL_T, r: 0 },
  right: { x: 50 - PANEL_T, y: -40, w: PANEL_T, d: 80, r: 0 },
  front: { x: -44, y: 40 - PANEL_T, w: 88, d: PANEL_T, r: 0 },
};
const TOP_PLATE = { x: -50, y: -40, w: 100, d: 80, r: 0 };

// Pivot: a bearing block on the top plate. The arm pivots on a pin across the block, and rises.
const BEARING = { x: -9, y: -7, w: 18, d: 14, r: 2 };
const PIV_Z = 170;
const ARM_Y = 0;
const ARM_MM = M.ARM * 1000;
const S_MIN_MM = M.S_MIN * 1000;
const S_MAX_MM = M.S_MAX * 1000;

// Spring housing (barrel) inside the case, back-left.
const DRUM = { x: -24, y: -14, r: 16, z: PLINTH_TOP, h: 44 };
// Escape wheel inside the case, near the front. Its axis runs along y, like the arm's pivot.
const WHEEL = { x: -4, y: 14, z: 110, r: 18, rOut: 26, teeth: 15 };

// Exploded offsets (mm, world). The view is isometric: +x is right-down, +y left-down, +z up.
// The spring barrel rises straight out of the open case, so it is not hidden behind the walls.
const OFFSETS = {
  front: [0, 70, 0],
  right: [70, 0, 0],
  top: [0, 0, 55],
  spring: [0, 0, 75],
  escapement: [0, 120, 0],
  pendulum: [0, 0, 95],
};

// Starting amplitude: the escapement holds this swing. Start the weight where the model gives 120 BPM.
const AMP0 = M.HOLD_AMP;
const S0_MM = M.positionFor(1.0) * 1000;

// Projection: fit the assembled and the exploded extents, so the figure does not jump when exploded.
const sweep = [30, -30].map((deg) => {
  const r = (deg * Math.PI) / 180;
  return [ARM_MM * Math.sin(r), ARM_Y, PIV_Z + ARM_MM * Math.cos(r)];
});
const topShift = OFFSETS.pendulum[2];
const fitPoints = [
  ...k.boxCorners(PLATE, 0, PLINTH_TOP),
  ...k.boxCorners({ x: -50, y: -40, w: 200, d: 150, r: 0 }, PLINTH_TOP, WALL_TOP + PANEL_T),
  ...sweep.map(([x, y, z]) => [x, y, z + topShift]),
  [0, ARM_Y, PIV_Z + topShift],
];
const P = k.fitProjection(fitPoints, WIDTH, HEIGHT, { pad: 26, azimuth: 40 });

const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const at = (point) => k.iso(point, P);

function plinth() {
  const out = [`<path class="iso-halo" d="${k.haloOf(PLATE, 0, PLINTH_TOP, P)}"/>`];
  for (const [x, y] of k.corners(PLATE, 14)) {
    out.push(S(k.cylinder(x, y, 6, 0, FOOT_H, P, 24, 1), { tone: "lo" }));
  }
  out.push(S(k.slabOf(PLATE, FOOT_H, PLINTH_H, P, 10, 2.2), { tone: "mid" }));
  // Wood grain across the flat top.
  const grain = [-30, -12, 6, 24].map((y) => k.lineOnTop([PLATE.x, y], [PLATE.x + PLATE.w, y], PLINTH_TOP, P));
  out.push(L(grain.join(""), { tone: "faint" }));
  // Four screws at the corners.
  const screws = k.corners(PLATE, 12);
  out.push(L(screws.map(([x, y]) => k.ring(x, y, 2.4, PLINTH_TOP, P, 16)).join(""), { tone: "lo" }));
  out.push(D(screws.map(([x, y]) => at([x, y, PLINTH_TOP])), { size: 0.5 }));
  // Beat lamp on the front-right of the top, lit on every tick by live.js.
  const lamp = at([70, 30, PLINTH_TOP]);
  out.push(`<circle class="iso-lamp-ring" cx="${lamp[0]}" cy="${lamp[1]}" r="3.4"/>`);
  out.push(`<circle data-part="lamp" cx="${lamp[0]}" cy="${lamp[1]}" r="2.2" fill="#d6d3cb" stroke="#1a1a1a" stroke-width="0.4"/>`);
  return out.join("");
}

const wall = (plan, tone) => S(k.slabOf(plan, PLINTH_TOP, WALL_TOP - PLINTH_TOP, P, 8, 0.8), { tone });

function spring() {
  const body = S(k.cylinder(DRUM.x, DRUM.y, DRUM.r, DRUM.z, DRUM.h, P, 32, 1), { tone: "mid" });
  const lid = S(k.cylinder(DRUM.x, DRUM.y, DRUM.r * 0.5, DRUM.z + DRUM.h, 4, P, 24, 0.6), { tone: "hi" });
  return `<g data-part="spring">${body}${lid}</g>`;
}

// Escape wheel shell (static). live.js draws the teeth and turns them one tooth per tick.
const escapement = () => `<g data-part="escapement"><g data-part="wheel"><path class="iso-fill" d=""/><path class="iso-line" data-tone="mid" d=""/></g></g>`;

const top = () => {
  const slab = S(k.slabOf(TOP_PLATE, WALL_TOP, PANEL_T, P, 8, 1.2), { tone: "hi", crease: "lo" });
  const block = S(k.slabOf(BEARING, WALL_TOP + PANEL_T, PIV_Z - (WALL_TOP + PANEL_T), P, 6, 1.2), { tone: "hi", crease: "lo" });
  return `<g data-part="top">${slab}${block}</g>`;
};

// The pendulum: pivot pin, rod and sliding weight. The arm's drawn paths come from live.js.
const pendulum = () => {
  const pin = L(k.segment([0, -10, PIV_Z], [0, 10, PIV_Z], P), { tone: "mid" });
  return `<g data-part="pendulum">${pin}<g data-part="arm"><path class="iso-fill" d=""/><path class="iso-line" data-tone="mid" d=""/></g><g data-part="weight" class="iso-grab"><path class="iso-fill" d=""/><path class="iso-line" data-tone="hi" d=""/></g></g>`;
};

const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "An exploded-view capable mechanical metronome on a wooden base. A rod with a sliding weight rises from a pivot on top of a case. Inside the case, a spring barrel drives an escape wheel that turns one tooth per tick. Sliding the weight up the rod slows the tempo; sliding it down quickens it.",
  body: [
    plinth(),
    wall(WALLS.left, "mid"),
    wall(WALLS.back, "mid"),
    spring(),
    escapement(),
    `<g data-part="right">${wall(WALLS.right, "mid")}</g>`,
    `<g data-part="front">${wall(WALLS.front, "mid")}</g>`,
    top(),
    pendulum(),
  ],
});

const config = {
  P,
  PIV: [0, ARM_Y, PIV_Z],
  ARM_MM,
  S_MIN_MM,
  S_MAX_MM,
  S0_MM,
  AMP0,
  WHEEL,
  OFFSETS,
};
const modelSrc = readFileSync(join(HERE, "model.mjs"), "utf8").replace(/^export /gm, "");
const live = readFileSync(join(HERE, "live.js"), "utf8")
  .replace("__CONFIG__", () => JSON.stringify(config))
  .replace("__MODEL_SRC__", () => modelSrc);

const tools = `<div class="v2-tools"><button type="button" class="v2-explode" data-explode-toggle aria-pressed="false">Explode</button><span class="v2-hint">or press E</span></div><style>.v2-tools{display:flex;gap:12px;align-items:center;margin:14px 0 0;font:12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--anatomy-muted)}.v2-explode{font:inherit;font-size:13px;padding:7px 14px;border:1px solid var(--anatomy-faint);border-radius:999px;background:transparent;color:var(--anatomy-text);cursor:pointer}.v2-explode:focus-visible{outline:2px solid var(--anatomy-text);outline-offset:2px}</style>`;

const body = k.plateHtml({
  fig: "Fig 2",
  title: "Metronome, v2",
  hint: "Drag the weight along the rod",
  readout: "120.0 BPM",
  keys: [
    { mark: "lit", label: "Sliding weight: drag to change the tempo" },
    { mark: "raised", label: "Case panels and base" },
    { mark: "flat", label: "Spring barrel and escape wheel, inside the case" },
  ],
  caption:
    "A mechanical metronome: a rod with a sliding weight, pivoted at its foot and pushed back by a spring. Gravity pulls it over, so a weight higher on the rod makes it slower. The readout counts the ticks of the simulated swing; each full swing makes two ticks.",
  body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Metronome weight position along the rod" aria-valuemin="${Math.round(S_MIN_MM)}" aria-valuemax="${Math.round(S_MAX_MM)}" aria-valuenow="${Math.round(S0_MM)}">${svg}</div>${tools}`,
});

const out = join(HERE, "metronome.html");
writeFileSync(out, k.pageHtml({ title: "Metronome, v2", theme: "light", body, script: kitScript() + "\n" + live }));
console.log("wrote", out, { S0_MM: S0_MM.toFixed(2), P: { scale: P.scale.toFixed(4) } });
