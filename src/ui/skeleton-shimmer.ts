// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { type Curve, periodic, map, bakeTrack, durationFrames } from "../motion.js";

// A slanted light band sweeps across the card (clipped to the card), pauses, and repeats. The band's x is a quintic
// ease so it is fastest in the middle; the return trip happens while the band is fully transparent.
const T = 1.6;
const SWEEP = 0.9, HOLD = 0.04, BACK = 0.5;
const X0 = -150, X1 = 150;                 // band starts/ends well outside the 172-wide card (tilt included)
const sm = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10); };
const bandX = (t: number) => {
  if (t < SWEEP) return X0 + (X1 - X0) * sm(t / SWEEP);
  if (t < SWEEP + HOLD) return X1;
  if (t < SWEEP + HOLD + BACK) return X1 - (X1 - X0) * sm((t - SWEEP - HOLD) / BACK);
  return X0;
};
// time at which the band's centre reaches x (bisection on the monotonic sweep)
const crossAt = (x: number) => { let lo = 0, hi = SWEEP; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bandX(m) < x) lo = m; else hi = m; } return lo; };
const bump = (t: number, c: number, w: number) => { const u = (t - (c - w / 2)) / w; return u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2; };

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const o = { fps: 60, speed };
  const { primary, primarySoft: soft, outline, bg } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  sh.push(
    { id: "card", parent: "root", type: "rect", x: 0, y: 0, width: 172, height: 126, cornerRadius: 18, fill: { color: bg }, stroke: { color: outline, thickness: 2 } },
    // invisible clip source: keeps the band inside the card outline
    { id: "card-mask", parent: "root", type: "rect", x: 0, y: 0, width: 172, height: 126, cornerRadius: 18 },
  );
  const slots: Array<[string, number, number, number, number, number]> = [
    ["avatar", -57, -29, 32, 32, 16], ["heading", 19, -39, 88, 12, 6], ["sub", 7, -18, 63, 9, 4], ["line1", 0, 12, 133, 10, 5], ["line2", -16, 33, 101, 10, 5],
  ];
  const curves: Curve[] = [];
  const tracks = [] as ReturnType<typeof bakeTrack>[];
  for (const [i, [name, x, y, w, h, r]] of slots.entries()) {
    sh.push({ id: name, parent: "root", type: "rect", x, y, width: w, height: h, cornerRadius: r, fill: { color: outline } });
    sh.push({ id: name + "Glow", parent: "root", type: "rect", x, y, width: w, height: h, cornerRadius: r, opacity: 0,
      fill: { gradient: { type: "linear", start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: soft, position: 0 }, { color: primary, position: 1 }] } } });
    // row brightens as the band passes its centre, each row 0.05s later than the last
    const c = crossAt(x) + 0.05 * i;
    const op = periodic(T, (ph) => 0.5 * bump(ph * T, c, 0.4));
    curves.push(op);
    tracks.push(bakeTrack(name + "Glow", "opacity", op, o));
  }
  g.push({ id: "shimmer", parent: "root", x: 0, y: 0, clipBy: "card-mask" }, { id: "band", parent: "shimmer", x: X0, y: 0 }, { id: "band-tilt", parent: "band", x: 0, y: 0, rotation: 18 });
  sh.push(
    // One soft band: transparent -> faint white -> transparent, so no edge is visible while it travels.
    { id: "band-core", parent: "band-tilt", type: "rect", x: 0, y: 0, width: 72, height: 220, opacity: 0,
      fill: { gradient: { type: "linear", start: { x: -36, y: 0 }, end: { x: 36, y: 0 }, stops: [
        { color: "#00FFFFFF", position: 0 }, { color: "#30FFFFFF", position: 0.5 }, { color: "#00FFFFFF", position: 1 }] } } },
  );
  const x = periodic(T, (ph) => bandX(ph * T));
  const vis = periodic(T, (ph) => { const t = ph * T; return t < SWEEP ? sm(t / 0.06) * (1 - sm((t - (SWEEP - 0.06)) / 0.06)) : 0; });
  curves.push(x, vis);
  tracks.push(bakeTrack("band", "x", x, o));
  tracks.push(bakeTrack("band-core", "opacity", vis, o));
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
