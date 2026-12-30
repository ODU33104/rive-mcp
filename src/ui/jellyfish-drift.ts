// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import type { ShapeSpec } from "../rivWriter.js";
import { type Curve, SPRING, periodic, followLoop, bakeTrack, durationFrames } from "../motion.js";

// Two pulses per loop. The bell snaps shut and eases open (warped cosine, no corners); the body lags the squeeze,
// and each tentacle trails the body through a spring so the wave seems to travel down the animal.
const T = 4;
const TAU = Math.PI * 2;
type Pt = NonNullable<ShapeSpec["points"]>[number];
const cv = (x: number, y: number, rotation: number, distance: number): Pt => ({ x, y, cubic: { rotation, distance } });
const pt = (x: number, y: number, radius = 0): Pt => ({ x, y, ...(radius ? { radius } : {}) });
const grad = (a: string, b: string, w: number, h: number): ShapeSpec["fill"] => ({ gradient: { type: "linear", start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });

// Phase warp that speeds up early in the beat; applied twice it makes the squeeze quick and the release slow.
const warp1 = (w: number) => w + 0.15 * (1 - Math.cos(TAU * w));
const warp = (u: number) => warp1(warp1(((u % 1) + 1) % 1));
// Bump 0..1 inside one beat (u = beat phase).
const sq = (u: number) => { const w = warp(u); return 0.5 - 0.5 * Math.cos(TAU * w); };
const late = (u: number) => Math.pow(0.5 + 0.5 * Math.cos(TAU * (u - 0.8)), 2);

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const { primary, primaryStrong: strong, primarySoft: soft, accent, outline } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  const ink = "#243149", cream = "#FFF1D7";
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks: ReturnType<typeof bakeTrack>[] = [];
  const add = (target: string, prop: Parameters<typeof bakeTrack>[1], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };
  const u = (ph: number) => 2 * ph;

  g.push({ id: "jelly", parent: "root", x: 0, y: 0 });
  g.push({ id: "bell", parent: "jelly", x: 0, y: -24 });
  for (let i = 0; i < 7; i++) {
    const key = "tentacle" + i, x = -43 + i * 14;
    g.push({ id: key, parent: "jelly", x, y: 1 });
    sh.push({ id: key + "curve", type: "polygon", parent: key, x: 0, y: 0, closed: false,
      points: [cv(0, 0, 90, 7), cv(i % 2 ? 9 : -9, 20, 90, 8), cv(i % 2 ? -6 : 6, 42, 90, 8), cv(0, 61 + (i % 3) * 8, 90, 8)],
      stroke: { color: i % 2 ? accent : soft, thickness: 4 + (i % 3), cap: "round", join: "round" } });
  }
  const bp = (id: string, points: Pt[], extra: Partial<ShapeSpec>) => sh.push({ id, type: "polygon", parent: "bell", x: 0, y: 0, points, ...extra });
  bp("bell-edge", [cv(-64, 22, -90, 12), cv(-41, -28, -35, 24), cv(0, -43, 0, 27), cv(41, -28, 35, 24), cv(64, 22, 90, 12), cv(31, 30, 180, 16), cv(0, 27, 180, 14), cv(-31, 30, 180, 16)],
    { fill: grad(soft, strong, 128, 78), stroke: { color: outline, thickness: 2 } });
  bp("inner-bell", [cv(-48, 20, -90, 8), cv(-27, -16, -30, 15), cv(0, -27, 0, 18), cv(27, -16, 30, 15), cv(48, 20, 90, 8), cv(0, 24, 180, 20)],
    { fill: { color: primary }, opacity: 0.58 });
  sh.push({ id: "highlight", type: "ellipse", parent: "bell", x: -23, y: -18, width: 43, height: 13, rotation: -25, fill: { color: "#FFFFFF" }, opacity: 0.42 });
  for (let i = 0; i < 5; i++) sh.push({ id: "rim-dot" + i, type: "ellipse", parent: "bell", x: -36 + i * 18, y: 21, width: 5, height: 5, fill: { color: cream }, opacity: 0.7 });
  for (const x of [-15, 15]) sh.push({ id: "eye" + x, type: "ellipse", parent: "bell", x, y: 4, width: 5, height: 8, fill: { color: ink } });
  sh.push({ id: "smile", type: "polygon", parent: "bell", x: 0, y: 13, points: [pt(-4, 0), pt(0, 3, 2), pt(4, 0)], closed: false, stroke: { color: ink, thickness: 2, cap: "round", join: "round" } });

  const LAG = 0.06; // body trails the squeeze by ~0.12 s
  add("bell", "scaleX", periodic(T, (ph) => 1 - 0.1 * sq(u(ph)) + 0.05 * late(u(ph))));
  add("bell", "scaleY", periodic(T, (ph) => 1 + 0.1 * sq(u(ph)) - 0.04 * late(u(ph))));
  add("jelly", "y", periodic(T, (ph) => -12 * sq(u(ph) - LAG)));
  // Quarter-phase sway: the two beats per loop would otherwise make the half-loop pose identical to frame 0.
  add("jelly", "x", periodic(T, (ph) => 2 * Math.sin(TAU * (ph + 0.25))));

  for (let i = 0; i < 7; i++) {
    const dir = (i - 3) / 3, side = Math.abs(dir);
    const d = 0.1 + 0.03 * Math.abs(i - 3) + 0.01 * (i % 2); // outer tentacles trail more
    const amp = 4 + 5 * side;
    const lead = periodic(T, (ph) => dir * amp * (2 * sq(u(ph) - LAG - d) - 1) * 0.9 + (1 - side) * 4 * Math.sin(TAU * (u(ph) - LAG - d)));
    add("tentacle" + i, "rotation", followLoop(lead, SPRING.soft));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
