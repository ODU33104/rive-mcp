// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// Shared pieces for the scenery templates: a framed window, palette-following colour, and seamless loop curves.
import type { UiCtx } from "./types.js";
import type { ShapeSpec, TrackSpec } from "../rivWriter.js";
import { hexToOklch, oklch } from "../designTokens.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";
import { alpha, shadow } from "./kit.js";

export const TAU = Math.PI * 2;
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
export const wrap1 = (x: number) => ((x % 1) + 1) % 1;
/** Stable pseudo-random number in [0,1). */
export const rnd = (i: number, k = 0) => { const s = Math.sin(i * 12.9898 + k * 78.233 + 4.1) * 43758.5453; return s - Math.floor(s); };

export type Pt = NonNullable<ShapeSpec["points"]>[number];
export const pt = (x: number, y: number, radius = 0): Pt => ({ x, y, ...(radius ? { radius } : {}) });
export const cv = (x: number, y: number, rotation: number, distance: number): Pt => ({ x, y, cubic: { rotation, distance } });
export const pts = (list: Array<[number, number]>, radius = 0): Pt[] => list.map(([x, y]) => pt(x, y, radius));

/** Linear gradient from (0,y0) to (0,y1) with evenly spaced or explicit stops. */
export const lin = (y0: number, y1: number, ...stops: Array<string | [string, number]>): ShapeSpec["fill"] => ({
  gradient: { type: "linear", start: { x: 0, y: y0 }, end: { x: 0, y: y1 }, stops: stops.map((s, i) => typeof s === "string" ? { color: s, position: i / (stops.length - 1) } : { color: s[0], position: s[1] }) },
});

/** A repeating water/ridge edge: moving it by exactly one `length` returns it to the same picture. */
export function swell(y: number, height: number, length: number, bottom: number, sharp = 0.6): Pt[] {
  const half = length / 2, first = -Math.ceil((112 + length) / length) * length, last = -first;
  const out: Pt[] = [];
  for (let x = first; x <= last; x += length) {
    out.push(cv(x, y + height, 0, half * 0.55));
    if (x < last) out.push(cv(x + half, y - height, 0, half * 0.55 * sharp));
  }
  out.push(pt(last, bottom), pt(first, bottom));
  return out;
}

/** Halo with a long falloff; kit's `soft` keeps a solid core that reads as a flat disc at this size. Use on circles. */
export const haloFill = (color: string, a: number, r: number) => ({
  gradient: { type: "radial" as const, start: { x: 0, y: 0 }, end: { x: r, y: 0 }, stops: [[1, 0], [0.62, 0.3], [0.28, 0.55], [0.08, 0.78], [0, 1]].map(([k, position]) => ({ color: alpha(color, a * k), position })) },
});

export function stage(ctx: UiCtx, period: number) {
  const { scene, palette, speed, theme } = ctx;
  const { c, h } = hexToOklch(palette.primary);
  const sat = Math.min(1.25, c / 0.1); // a grey seed stays grey
  /** Colour at lightness/chroma, hue offset from the seed; optional alpha. */
  const col = (L: number, C: number, dh = 0, a = 1) => { const x = oklch(L, C * sat, (h + dh + 360) % 360); return a < 1 ? alpha(x, a) : x; };
  /** Colour at an absolute hue, pulled a little toward the seed so warm accents still belong to the palette. */
  const warm = (L: number, C: number, hue: number) => { const d = ((h - hue + 540) % 360) - 180; return oklch(L, C * Math.max(0.35, Math.min(1, sat)), (hue + d * 0.12 + 360) % 360); };
  const g = scene.groups!, sh = scene.shapes!;
  const o = { fps: 60, speed };
  const curves: Curve[] = [], tracks: TrackSpec[] = [];
  const add = (target: string, prop: TrackSpec["property"] | TrackSpec["property"][], curve: Curve, tolerance?: number) => {
    curves.push(curve);
    // coarser than the default: scenery moves slowly and every key counts against the 40KB budget
    const range = Math.max(...curve.values) - Math.min(...curve.values);
    for (const p of Array.isArray(prop) ? prop : [prop]) tracks.push(bakeTrack(target, p, curve, { ...o, tolerance: tolerance ?? Math.max(range * (p === "opacity" ? 0.025 : 0.01), 1e-4) }));
  };
  /** Loop curve from a function of the phase 0..1; fn(0) must equal fn(1). */
  const loop = (target: string, prop: TrackSpec["property"] | TrackSpec["property"][], fn: (ph: number) => number, tolerance?: number) => add(target, prop, periodic(period, fn), tolerance);
  /** Constant-speed travel; seamless only when `distance` maps the picture onto itself. */
  const ramp = (target: string, prop: TrackSpec["property"], from: number, distance: number) => {
    const n = Math.round(period * 240);
    add(target, prop, { hz: 240, values: Array.from({ length: n + 1 }, (_, i) => from + (distance * i) / n), velocities: new Array(n + 1).fill(distance / period) }, 0.02);
  };

  // --- window: soft shadow, clipped contents, thin rim drawn last by finish() ---
  const S = 216, R = 34;
  sh.push(shadow({ id: "window-shadow", parent: "root", color: theme === "dark" ? "#000000" : col(0.35, 0.09), width: S, height: S, y: 3, cornerRadius: R, blur: 14, opacity: theme === "dark" ? 1 : 0.8 }));
  sh.push({ id: "window-mask", type: "rect", parent: "root", x: 0, y: 0, width: S, height: S, cornerRadius: R });
  g.push({ id: "window", parent: "root", x: 0, y: 0, clipBy: "window-mask" });
  const finish = () => {
    sh.push({ id: "window-rim", type: "rect", parent: "root", x: 0, y: 0, width: S - 2, height: S - 2, cornerRadius: R - 1, stroke: { color: alpha("#ffffff", 0.16), thickness: 2 } });
    scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
  };

  /** A streak that crosses the sky once per loop, starting at phase `at`. */
  const shootingStar = (id: string, x0: number, y0: number, dx: number, dy: number, at: number, seconds: number) => {
    const span = seconds / period, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    g.push({ id, parent: "window", x: x0, y: y0, opacity: 0 });
    sh.push(
      { id: id + "-tail", type: "polygon", parent: id, x: 0, y: 0, fill: { gradient: { type: "linear", start: { x: -34 * ux, y: -34 * uy }, end: { x: 0, y: 0 }, stops: [{ color: alpha("#ffffff", 0), position: 0 }, { color: "#ffffff", position: 1 }] } },
        points: pts([[-36 * ux, -36 * uy], [1.6 * uy, -1.6 * ux], [-1.6 * uy, 1.6 * ux]]) },
      { id: id + "-head", type: "ellipse", parent: id, x: 0, y: 0, width: 4, height: 4, fill: { color: "#ffffff" } },
    );
    const u = (ph: number) => wrap1(ph - at);
    // travel while visible, then return to the start unseen
    const travel = (ph: number) => { const v = u(ph); return v < span ? v / span : 1 - sm((v - span - 0.1) / 0.3); };
    loop(id, "x", (ph) => x0 + dx * travel(ph));
    loop(id, "y", (ph) => y0 + dy * travel(ph));
    loop(id, "opacity", (ph) => { const v = u(ph) / span; return v < 1 ? sm(v / 0.2) * (1 - sm((v - 0.55) / 0.45)) : 0; });
  };

  return { g, sh, col, warm, add, loop, ramp, finish, shootingStar };
}
