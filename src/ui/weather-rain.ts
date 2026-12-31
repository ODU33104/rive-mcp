// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { hexToOklch, oklch } from "../designTokens.js";
import { look, soft, alpha } from "./kit.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// Each drop cycles appear -> accelerate down (y grows with t^3 so acceleration starts at 0) -> vanish. The rewind to the
// cloud happens while the drop is transparent, on a quintic Hermite that matches the fall's position, velocity and
// acceleration, so y has no corner anywhere. Drops are phase-spread by the golden ratio so they never rain in step.
const T = 3;                 // loop length; the cloud bobs once, drops fall twice
const CYC = 2;
const TAU = Math.PI * 2;
const Y0 = 14, DROP = 48;    // start y (cloud underside) and fall distance
const A = 0.62;              // fraction of a drop cycle spent falling
const GOLD = 0.6180339887;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };

// Quintic Hermite from (p0,v0,a0) to (p1,v1,a1) over unit time, evaluated at s in [0,1].
const hermite5 = (s: number, p0: number, v0: number, a0: number, p1: number, v1: number, a1: number) => {
  const s2 = s * s, s3 = s2 * s, s4 = s3 * s, s5 = s4 * s;
  return (1 - 10 * s3 + 15 * s4 - 6 * s5) * p0 + (s - 6 * s3 + 8 * s4 - 3 * s5) * v0 + (0.5 * s2 - 1.5 * s3 + 1.5 * s4 - 0.5 * s5) * a0
    + (10 * s3 - 15 * s4 + 6 * s5) * p1 + (-4 * s3 + 7 * s4 - 3 * s5) * v1 + (0.5 * s3 - s4 + 0.5 * s5) * a1;
};

// Position along one drop cycle, u in [0,1): returns y offset from Y0.
const fallY = (u: number) => {
  if (u < A) return DROP * (u / A) ** 3;
  const k = DROP / A, pe = DROP, ve = 3 * k, ae = 6 * k / A;   // derivatives w.r.t. u at the end of the fall
  const w = 1 - A;
  return hermite5((u - A) / w, pe, ve * w, ae * w * w, 0, 0, 0);
};
const wrap1 = (x: number) => ((x % 1) + 1) % 1;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const { h } = hexToOklch(palette.primary);
  const hi = oklch(0.88, 0.05, h), lo = oklch(0.62, 0.13, h);
  const o = { fps: 60, speed };
  const g = scene.groups!, sh = scene.shapes!;
  // One gradient in cloud coordinates, shared by all four parts so no seams show between them.
  const skin = (y: number) => ({ gradient: { type: "linear" as const, start: { x: 0, y: -50 - y }, end: { x: 0, y: 28 - y }, stops: [{ color: hi, position: 0 }, { color: lo, position: 1 }] } });

  g.push({ id: "stage", parent: "root", x: 0, y: 2, scaleX: 1.25, scaleY: 1.25 }, { id: "cloud", parent: "stage", x: 0, y: -24 });
  sh.push({ id: "cloud-glow", parent: "stage", type: "ellipse", x: 0, y: -26, width: 164, height: 116, fill: soft(k.hi, 0.28, 80) });
  // the ground the rain lands on: a shallow puddle the ripples spread across
  const GY = Y0 + DROP + 9;
  sh.push(
    { id: "puddle-shade", parent: "stage", type: "ellipse", x: -3, y: GY, width: 148, height: 24, fill: { color: alpha(k.main, 0.13) } },
    { id: "puddle", parent: "stage", type: "ellipse", x: -3, y: GY, width: 116, height: 15, fill: { color: alpha(k.sky, 0.22) } },
    { id: "puddle-shine", parent: "stage", type: "rect", x: 30, y: GY + 4, width: 26, height: 2.5, cornerRadius: 1.25, fill: { color: alpha("#ffffff", 0.7) } },
  );
  sh.push(
    { id: "cloud-left", parent: "cloud", type: "ellipse", x: -37, y: 0, width: 56, height: 47, fill: skin(0) },
    { id: "cloud-crown", parent: "cloud", type: "ellipse", x: -9, y: -17, width: 70, height: 70, fill: skin(-17) },
    { id: "cloud-right", parent: "cloud", type: "ellipse", x: 34, y: -3, width: 65, height: 52, fill: skin(-3) },
    { id: "cloud-base", parent: "cloud", type: "rect", x: 0, y: 12, width: 128, height: 28, cornerRadius: 14, fill: skin(12) },
    { id: "cloud-shine", parent: "cloud", type: "ellipse", x: -22, y: -35, width: 26, height: 14, rotation: -32, opacity: 0.55, fill: { color: "#FFFFFF" } },
  );
  const curves: Curve[] = [];
  const tracks = [] as ReturnType<typeof bakeTrack>[];
  const add = (c: Curve, target: string, prop: Parameters<typeof bakeTrack>[1]) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  const cloudY = periodic(T, (ph) => -24 + 2.5 * Math.sin(TAU * ph));
  const cloudSx = periodic(T, (ph) => 1 - 0.01 * Math.sin(TAU * ph) + 0.01);
  add(cloudY, "cloud", "y");
  add(cloudSx, "cloud", "scaleX");
  // each blob bobs a little later than the last, so the cloud flexes instead of sliding as one block
  const blobs: Array<[string, number]> = [["cloud-left", 0], ["cloud-crown", -17], ["cloud-right", -3], ["cloud-base", 12]];
  for (const [i, [id, y]] of blobs.entries()) add(periodic(T, (ph) => y + 1.2 * Math.sin(TAU * (ph - 0.04 * (i + 1)))), id, "y");

  for (let i = 0; i < 5; i++) {
    const id = "drop" + i, x = -48 + i * 24;
    sh.push({ id, parent: "stage", type: "polygon", x, y: Y0, rotation: 18, opacity: 0, fill: { color: i % 2 ? k.sky : k.main }, points: [{ x: 0, y: -13, radius: 0 }, { x: 5.5, y: 3, radius: 5 }, { x: 0, y: 10, radius: 6 }, { x: -5.5, y: 3, radius: 5 }] });
    const sy = Y0 + DROP + 9 + (i % 2 ? 2.5 : -2.5); // staggered so neighbouring rings do not merge into a line
    sh.push({ id: "splash" + i, parent: "stage", type: "ellipse", x: x - 3, y: sy, width: 34, height: 10, opacity: 0, stroke: { color: k.main, thickness: 2.2 } });
    sh.push({ id: "echo" + i, parent: "stage", type: "ellipse", x: x - 3, y: sy, width: 18, height: 5.5, opacity: 0, stroke: { color: k.main, thickness: 1.6 } });
    const phi = wrap1(i * GOLD);
    const u = (ph: number) => wrap1(CYC * ph - phi);
    add(periodic(T, (ph) => Y0 + fallY(u(ph))), id, "y");
    // visible only while falling: fade in at the cloud, fade out before the rewind starts
    add(periodic(T, (ph) => { const v = u(ph); return v >= A ? 0 : 0.9 * sm(v / 0.1) * (1 - sm((v - (A - 0.12)) / 0.12)); }), id, "opacity");
    // rings spread where the drop lands, a second one following; each is invisible again before its scale rewinds
    for (const [ring, start, len] of [["splash", A - 0.06, 0.45], ["echo", A + 0.08, 0.36]] as const) {
      const after = (ph: number) => Math.min(1, Math.max(0, wrap1(u(ph) - start) / len));
      add(periodic(T, (ph) => 0.95 * sm(after(ph) / 0.15) * (1 - sm((after(ph) - 0.3) / 0.7))), ring + i, "opacity");
      add(periodic(T, (ph) => 0.35 + 0.85 * sm(after(ph))), ring + i, "scaleX");
      add(periodic(T, (ph) => 0.35 + 0.85 * sm(after(ph))), ring + i, "scaleY");
    }
    // stretches with speed; the bump peaks at touchdown and relaxes during the invisible rewind
    add(periodic(T, (ph) => {
      const v = u(ph);
      const b = v < A ? Math.sin((Math.PI / 2) * (v / A)) ** 2 : Math.cos((Math.PI / 2) * ((v - A) / (1 - A))) ** 2;
      return 1 + 0.25 * b;
    }), id, "scaleY");
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
