// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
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
  const { scene, palette, speed } = ctx;
  const { primary, primaryStrong, accent, outline, bg } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  const pt = (x: number, y: number) => ({ x, y });
  sh.push({ id: "dial", type: "ellipse", parent: "root", x: 0, y: 0, width: 164, height: 164, fill: { color: bg }, stroke: { color: outline, thickness: 2 } });
  for (const size of [48, 92, 136]) sh.push({ id: "range" + size, type: "ellipse", parent: "root", x: 0, y: 0, width: size, height: size, stroke: { color: outline, thickness: 1.5 } });
  const ln = (id: string, parent: string, pts: Array<{ x: number; y: number }>, color: string, thickness: number) =>
    sh.push({ id, type: "polygon", parent, x: 0, y: 0, points: pts, closed: false, stroke: { color, thickness, cap: "round", join: "round" } });
  ln("vertical", "root", [pt(0, -69), pt(0, 69)], outline, 1.2);
  ln("horizontal", "root", [pt(-69, 0), pt(69, 0)], outline, 1.2);
  g.push({ id: "sweep", parent: "root", x: 0, y: 0 });
  sh.push({
    id: "sector", type: "polygon", parent: "sweep", x: 0, y: 0, fill: { color: primary }, opacity: 0.24,
    points: [pt(0, 0), ...Array.from({ length: 13 }, (_, i) => { const a = ((-132 + i * 3.5) * Math.PI) / 180; return pt(Math.cos(a) * 67, Math.sin(a) * 67); })],
  });
  ln("beam", "sweep", [pt(0, 0), pt(0, -67)], primary, 2.5);

  const o = { fps: 60, speed };
  const hz = 240, N = Math.round(T * hz);
  const spin: Curve = { hz, values: Array.from({ length: N + 1 }, (_, i) => (360 * i) / N), velocities: new Array(N + 1).fill(360 / T) };
  const curves: Curve[] = [spin];
  const tracks = [bakeTrack("sweep", "rotation", spin, o)];

  BLIPS.forEach((b, i) => {
    const t0 = cross(b), id = "blip" + i, ring = "ping" + i;
    const u = (ph: number) => wrap(ph * T - t0);
    sh.push(
      { id: ring, type: "ellipse", parent: "root", x: b[0], y: b[1], width: 12, height: 12, stroke: { color: accent, thickness: 1.5 }, opacity: 0 },
      { id: id, type: "ellipse", parent: "root", x: b[0], y: b[1], width: 8, height: 8, fill: { color: accent }, opacity: 0 },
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
  sh.push({ id: "hub", type: "ellipse", parent: "root", x: 0, y: 0, width: 8, height: 8, fill: { color: primaryStrong } });
  const hub = periodic(T, (ph) => 1 + 0.15 * win(ph * T, 0, 0.15, 0.15));
  curves.push(hub);
  tracks.push(bakeTrack("hub", "scaleX", hub, o), bakeTrack("hub", "scaleY", hub, o));
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
