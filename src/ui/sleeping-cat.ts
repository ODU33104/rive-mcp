// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import type { ShapeSpec } from "../rivWriter.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// One asymmetric breath per loop (slow inhale, short pause, slower exhale, rest). Each follower reads the same breath
// shifted by a lag, so motion travels torso -> head. The tail runs at twice the breath rate so it never syncs with it.
// The Z marks rise and fade out, then rewind on a quintic while invisible so no value has a corner.
const T = 5;
const TAU = Math.PI * 2;
type Pt = NonNullable<ShapeSpec["points"]>[number];
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const wrap1 = (x: number) => ((x % 1) + 1) % 1;
const hermite5 = (s: number, p0: number, v0: number, a0: number, p1: number, v1: number, a1: number) => {
  const s2 = s * s, s3 = s2 * s, s4 = s3 * s, s5 = s4 * s;
  return (1 - 10 * s3 + 15 * s4 - 6 * s5) * p0 + (s - 6 * s3 + 8 * s4 - 3 * s5) * v0 + (0.5 * s2 - 1.5 * s3 + 1.5 * s4 - 0.5 * s5) * a0
    + (10 * s3 - 15 * s4 + 6 * s5) * p1 + (-4 * s3 + 7 * s4 - 3 * s5) * v1 + (0.5 * s3 - s4 + 0.5 * s5) * a1;
};
// Breath 0..1: inhale 0-40%, pause 40-48%, exhale 48-93%, rest 93-100%.
const breath = (ph: number) => {
  const u = wrap1(ph);
  if (u < 0.4) return sm(u / 0.4);
  if (u < 0.48) return 1;
  if (u < 0.93) return 1 - sm((u - 0.48) / 0.45);
  return 0;
};
const pt = (x: number, y: number, radius = 0): Pt => ({ x, y, ...(radius ? { radius } : {}) });
const cv = (x: number, y: number, rotation: number, distance: number): Pt => ({ x, y, cubic: { rotation, distance } });
const grad = (a: string, b: string, w: number, h: number): ShapeSpec["fill"] => ({ gradient: { type: "linear", start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const { primary, primaryStrong: strong, primarySoft: soft, accent, outline } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks: ReturnType<typeof bakeTrack>[] = [];
  const add = (target: string, prop: Parameters<typeof bakeTrack>[1], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };
  const ink = "#243149", cream = "#FFF1D7";
  const grp = (id: string, x = 0, y = 0, parent = "root") => g.push({ id, parent, x, y });
  const ell = (id: string, x: number, y: number, width: number, height: number, color: string, extra: Partial<ShapeSpec> = {}) => sh.push({ id, type: "ellipse", parent: "root", x, y, width, height, fill: { color }, ...extra });
  const path = (id: string, parent: string, x: number, y: number, points: Pt[], color: string, extra: Partial<ShapeSpec> = {}) => sh.push({ id, type: "polygon", parent, x, y, points, fill: { color }, ...extra });
  const line = (id: string, parent: string, x: number, y: number, points: Pt[], color: string, thickness: number) => sh.push({ id, type: "polygon", parent, x, y, points, closed: false, stroke: { color, thickness, cap: "round", join: "round" } });

  ell("ground", 0, 66, 166, 19, outline, { opacity: 0.26 });
  grp("cat", 0, 15); grp("torso", 16, 15, "cat"); grp("head", -43, -14, "cat"); grp("tail", 48, 22, "cat");
  path("tail-outer", "tail", 0, 0, [cv(-11, -9, 0, 13), cv(32, -13, 65, 17), cv(39, 13, 130, 16), cv(17, 28, 180, 16), cv(-9, 21, -110, 12)], strong, { stroke: { color: ink, thickness: 2 } });
  path("tail-tip", "tail", 0, 0, [cv(18, -12, 0, 8), cv(32, -8, 65, 12), cv(37, 7, 100, 9), cv(25, 10, 180, 7)], soft);
  ell("body", 0, 0, 111, 73, primary, { parent: "torso", fill: grad(soft, strong, 111, 73), stroke: { color: ink, thickness: 2 } });
  ell("belly", -8, 16, 69, 36, cream, { parent: "torso", opacity: 0.84 });
  for (let i = 0; i < 3; i++) line("stripe" + i, "torso", 18 + i * 14, -24, [cv(-4, -5, 65, 4), cv(2, 8, 75, 4)], strong, 4);
  for (const x of [-18, 18]) {
    path("ear" + x, "head", x, -20, [pt(-19, 7, 3), pt(-11, -29, 5), pt(18, 5, 5)], strong, { stroke: { color: ink, thickness: 2 } });
    path("ear-inner" + x, "head", x, -20, [pt(-12, 4, 3), pt(-9, -17, 3), pt(10, 4, 3)], "#E8A5AB");
  }
  ell("head-shell", 0, 0, 78, 66, primary, { parent: "head", fill: grad(soft, strong, 78, 66), stroke: { color: ink, thickness: 2 } });
  ell("muzzle", 0, 15, 46, 25, cream, { parent: "head" });
  for (const x of [-19, 19]) line("closed-eye" + x, "head", x, 2, [cv(-8, 0, 30, 4), cv(0, 4, 0, 4), cv(8, 0, -30, 4)], ink, 3);
  path("nose", "head", 0, 12, [pt(-5, -2, 2), pt(5, -2, 2), pt(0, 4, 2)], ink);
  for (const side of [-1, 1]) for (let i = 0; i < 2; i++) line("whisker" + side + "-" + i, "head", side * 28, 12 + i * 6, [pt(0, 0), pt(side * 10, i ? 3 : -3)], ink, 1.2);
  ell("paw", -24, 40, 43, 19, soft, { parent: "cat", stroke: { color: ink, thickness: 2 } });
  for (let i = 0; i < 3; i++) {
    const key = "dream" + i;
    grp(key, 37 + i * 13, -43 - i * 10);
    line(key + "z", key, 0, 0, [pt(-4, -4), pt(4, -4), pt(-4, 4), pt(4, 4)], accent, 2.7);
  }

  const lag = (s: number) => s / T;
  const b = (l = 0) => (ph: number) => breath(ph - lag(l));
  add("torso", "scaleY", periodic(T, (ph) => 1 + 0.075 * b()(ph)));
  add("torso", "scaleX", periodic(T, (ph) => 1 - 0.015 * b()(ph)));
  add("ground", "scaleX", periodic(T, (ph) => 1 + 0.02 * b()(ph)));
  add("head", "y", periodic(T, (ph) => -14 - 3 * b(0.2)(ph)));
  add("head", "rotation", periodic(T, (ph) => -0.8 + 1.6 * b(0.25)(ph)));
  // 2x rate plus a faster harmonic that gives the tip an occasional flick
  add("tail", "rotation", periodic(T, (ph) => 3 + 2.4 * Math.sin(TAU * 2 * ph + 0.6) + 0.6 * Math.sin(TAU * 4 * ph + 1.4)));

  // Z marks: rise 14-18 units while growing and fading, rewind unseen. Offset by a third of the loop each.
  const A = 0.8;
  for (let i = 0; i < 3; i++) {
    const key = "dream" + i, y0 = -43 - i * 10, rise = 14 + i * 2, x0 = 37 + i * 13;
    const u = (ph: number) => wrap1(ph - i / 3);
    const prog = (ph: number) => {
      const v = u(ph);
      if (v < A) return sm(v / A);
      const w = 1 - A;
      return hermite5((v - A) / w, 1, 0, 0, 0, 0, 0);
    };
    add(key, "y", periodic(T, (ph) => y0 - rise * prog(ph)));
    add(key, "scaleX", periodic(T, (ph) => 0.7 + 0.4 * prog(ph)));
    add(key, "scaleY", periodic(T, (ph) => 0.7 + 0.4 * prog(ph)));
    add(key, "x", periodic(T, (ph) => x0 + 2 * Math.sin(TAU * (ph + i * 0.27))));
    add(key, "opacity", periodic(T, (ph) => { const v = u(ph); return v < A ? 0.8 * Math.sin(Math.PI * v / A) ** 2 : 0; }));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
