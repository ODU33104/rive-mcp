// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// Each leaf falls once per loop from above the panel to below it, then is carried back up while fully transparent.
// Sway, flutter and tilt are integer-cycle sines of the same phase, so the seam is exact; the fall speed is faded in/out
// at both ends so the invisible rewind joins it with matching velocity.
const T = 6;
const TAU = Math.PI * 2;
const K = 0.3;                              // flutter depth: speed varies +-30% around the mean fall speed
const BACK = 0.17;                         // share of the loop spent on the hidden rewind
const YTOP = -135, YBOT = 135;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const frac = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };

// Normalised fall position: constant speed in the middle, speed ramped to 0 at both ends.
const RAMP = 0.12, NF = 20000;
const FALL: number[] = [0];
for (let k = 1; k <= NF; k++) { const w = (k - 0.5) / NF; FALL.push(FALL[k - 1] + sm(w / RAMP) * sm((1 - w) / RAMP)); }
for (let k = 0; k <= NF; k++) FALL[k] /= FALL[NF];
const fallPos = (w: number) => { const f = clamp01(w) * NF, k = Math.min(NF - 1, Math.floor(f)); return FALL[k] + (FALL[k + 1] - FALL[k]) * (f - k); };

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const { primaryStrong: strong, primarySoft: soft } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  const cream = "#FFF1D7";
  const grad = (a: string, b: string, w: number, h: number) => ({ gradient: { type: "linear" as const, start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });
  const cv = (x: number, y: number, rotation: number, distance: number) => ({ x, y, cubic: { rotation, distance } });
  const pt = (x: number, y: number) => ({ x, y });
  const line = (id: string, parent: string, points: Array<{ x: number; y: number }>, thickness: number) =>
    sh.push({ id, type: "polygon", parent, x: 0, y: 0, points, closed: false, stroke: { color: cream, thickness, cap: "round", join: "round" } });

  sh.push({ id: "backdrop", type: "rect", parent: "root", x: 0, y: 0, width: 224, height: 224, cornerRadius: 21, fill: grad("#293B45", "#576B60", 224, 224) });
  // invisible clip source: leaves never show outside the panel's rounded corners
  sh.push({ id: "backdrop-mask", type: "rect", parent: "root", x: 0, y: 0, width: 224, height: 224, cornerRadius: 21 });

  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks = [] as ReturnType<typeof bakeTrack>[];
  const add = (target: string, prop: "x" | "y" | "rotation" | "scaleX" | "opacity", c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  for (let i = 0; i < 5; i++) {
    const size = 38 + i * 4, x = -77 + i * 38, y = -54 + (i * 23) % 87;
    sh.push({ id: "blur" + i, type: "ellipse", parent: "root", x, y, width: size, height: size, fill: { color: soft }, opacity: 0.12 });
    const p = frac(i, 9) * TAU;
    add("blur" + i, "x", periodic(T, (ph) => x + 4 * Math.sin(TAU * ph + p)));
  }

  g.push({ id: "fall", parent: "root", x: 0, y: 0, clipBy: "backdrop-mask" });
  for (let i = 0; i < 9; i++) {
    const key = "leaf" + i, x0 = -76 + i * 19;
    g.push({ id: key, parent: "fall", x: x0, y: YTOP });
    sh.push({ id: key + "blade", type: "polygon", parent: key, x: 0, y: 0, closed: true,
      points: [cv(0, -17, 45, 8), cv(13, -1, 90, 9), cv(0, 17, 225, 8), cv(-11, 0, -90, 9)],
      fill: grad(soft, strong, 26, 34), stroke: { color: strong, thickness: 1 } });
    line(key + "vein", key, [pt(0, -12), pt(0, 16)], 1);
    line(key + "veinL", key, [pt(-6, -4), pt(0, 2), pt(7, -3)], 0.8);

    // scattered (golden-ratio) start phases, one fall per loop
    const phi = (i * 0.6180339 + 0.05 * Math.sin(i * 7)) % 1;
    const n = i % 2 ? 2 : 3;                 // sway cycles per loop
    const A = 12 + 6 * frac(i, 1);
    const pS = frac(i, 2) * TAU, pF = frac(i, 3) * TAU;
    const th = (ph: number) => TAU * n * ph + pS;
    const u = (ph: number) => (ph + phi) % 1;
    add(key, "x", periodic(T, (ph) => x0 + A * Math.sin(th(ph))));
    // base fall + flutter whose speed peaks at the sway extremes (where x velocity is 0)
    add(key, "y", periodic(T, (ph) => {
      const uu = u(ph), base = uu < 1 - BACK ? YTOP + (YBOT - YTOP) * fallPos(uu / (1 - BACK)) : YBOT - (YBOT - YTOP) * sm((uu - (1 - BACK)) / BACK);
      return base - (K * (YBOT - YTOP) / (4 * Math.PI * n)) * Math.sin(2 * th(ph));
    }));
    const R = 25 + 10 * frac(i, 4), a0 = (i * 37) % 120 - 60;
    add(key, "rotation", periodic(T, (ph) => a0 + R * Math.cos(th(ph))));
    const m = 1 + (i % 2), pQ = frac(i, 5) * TAU;
    add(key, "scaleX", periodic(T, (ph) => 0.775 + 0.225 * Math.sin(TAU * m * ph + pQ)));
    add(key, "opacity", periodic(T, (ph) => { const uu = u(ph); return uu >= 1 - BACK ? 0 : sm(uu / 0.05) * (1 - sm((uu - (1 - BACK - 0.05)) / 0.05)); }));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
