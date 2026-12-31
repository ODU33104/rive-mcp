// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, soft, alpha } from "./kit.js";
import { hexToOklch, oklch } from "../designTokens.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// The sweep is a rigid body turning at constant speed; each blip flashes at the instant the beam crosses it.
const T = 2.7;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const win = (t: number, start: number, up: number, down: number) => sm((t - start) / up) * (1 - sm((t - start - up) / down));
const wrap = (t: number) => ((t % T) + T) % T;

// Beam points up at rotation 0 and turns clockwise (degrees), so a point's crossing angle is atan2(x, -y).
const BLIPS: Array<[number, number]> = [[-32, -23], [39, -15], [18, 47]];
const cross = ([x, y]: [number, number]) => (T * (((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360)) / 360;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  // The scope is a dark instrument in both themes so the beam and blips glow.
  const { h } = hexToOklch(palette.primary);
  const deep = oklch(0.24, 0.04, h), face = oklch(0.33, 0.06, h), grid = alpha(k.hi, 0.35);
  const g = scene.groups!, sh = scene.shapes!;
  const pt = (x: number, y: number) => ({ x, y });
  g.push({ id: "stage", parent: "root", x: 0, y: -3, scaleX: 1.34, scaleY: 1.34 });
  sh.push(
    shadow({ id: "dial-shadow", parent: "stage", color: theme === "dark" ? "#000000" : k.lo, width: 156, height: 156, y: 9, blur: 20 }),
    { id: "dial", type: "ellipse", parent: "stage", x: 0, y: 0, width: 164, height: 164, fill: vgrad(face, deep, 164), stroke: { color: k.main, thickness: 7 } },
  );
  for (const size of [48, 92, 136]) sh.push({ id: "range" + size, type: "ellipse", parent: "stage", x: 0, y: 0, width: size, height: size, stroke: { color: grid, thickness: 1.5 } });
  const ln = (id: string, parent: string, pts: Array<{ x: number; y: number }>, color: string, thickness: number) =>
    sh.push({ id, type: "polygon", parent, x: 0, y: 0, points: pts, closed: false, stroke: { color, thickness, cap: "round", join: "round" } });
  ln("vertical", "stage", [pt(0, -69), pt(0, 69)], grid, 1.2);
  ln("horizontal", "stage", [pt(-69, 0), pt(69, 0)], grid, 1.2);
  g.push({ id: "sweep", parent: "stage", x: 0, y: 0 });
  sh.push({
    id: "sector", type: "polygon", parent: "sweep", x: 0, y: 0, fill: { color: k.hi }, opacity: 0.38,
    points: [pt(0, 0), ...Array.from({ length: 13 }, (_, i) => { const a = ((-132 + i * 3.5) * Math.PI) / 180; return pt(Math.cos(a) * 73, Math.sin(a) * 73); })],
  });
  ln("beam", "sweep", [pt(0, 0), pt(0, -73)], k.hi, 3.5);

  const o = { fps: 60, speed };
  const hz = 240, N = Math.round(T * hz);
  const spin: Curve = { hz, values: Array.from({ length: N + 1 }, (_, i) => (360 * i) / N), velocities: new Array(N + 1).fill(360 / T) };
  const curves: Curve[] = [spin];
  const tracks = [bakeTrack("sweep", "rotation", spin, o)];

  BLIPS.forEach((b, i) => {
    const t0 = cross(b), id = "blip" + i, ring = "ping" + i;
    const u = (ph: number) => wrap(ph * T - t0);
    sh.push(
      { id: ring, type: "ellipse", parent: "stage", x: b[0], y: b[1], width: 18, height: 18, stroke: { color: k.gold, thickness: 2 }, opacity: 0 },
      { id: id, type: "ellipse", parent: "stage", x: b[0], y: b[1], width: 13, height: 13, fill: { color: k.gold }, opacity: 0 },
    );
    const scale = periodic(T, (ph) => { const t = u(ph); return 0.6 + 0.4 * (sm(t / 0.12) - sm((t - 0.9) / 0.38)) + 0.25 * win(t, 0, 0.1, 0.18); });
    const op = periodic(T, (ph) => { const t = u(ph); return sm(t / 0.05) * Math.max(0, 1 - sm((t - 0.05) / 1.0)) ** 1.8; });
    const rs = periodic(T, (ph) => { const t = u(ph); return 1 + 1.2 * sm(t / 0.6) * (1 - sm((t - 0.6) / 0.3)); });
    const ro = periodic(T, (ph) => { const t = u(ph); return 0.6 * sm(t / 0.04) * Math.max(0, 1 - sm((t - 0.04) / 0.56)); });
    curves.push(scale, op, rs, ro);
    tracks.push(
      bakeTrack(id, "scaleX", scale, o), bakeTrack(id, "scaleY", scale, o), bakeTrack(id, "opacity", op, o),
      bakeTrack(ring, "scaleX", rs, o), bakeTrack(ring, "scaleY", rs, o), bakeTrack(ring, "opacity", ro, o),
    );
  });

  // Hub pulses once per revolution, when the beam passes straight up.
  sh.push({ id: "hub-glow", type: "ellipse", parent: "stage", x: 0, y: 0, width: 36, height: 36, fill: soft(k.hi, 0.6, 18) });
  sh.push({ id: "hub", type: "ellipse", parent: "stage", x: 0, y: 0, width: 13, height: 13, fill: { color: "#ffffff" } });
  const hub = periodic(T, (ph) => 1 + 0.15 * win(ph * T, 0, 0.15, 0.15));
  curves.push(hub);
  tracks.push(bakeTrack("hub", "scaleX", hub, o), bakeTrack("hub", "scaleY", hub, o));
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
