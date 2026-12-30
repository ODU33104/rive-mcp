// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// Each bar = integer-cycle sines (closes the loop exactly) + a sharp-attack/slow-decay beat envelope.
// Low (left) bars react hard to the beat; high (right) bars flicker faster and smaller.
const T = 2.4, BEATS = 8, BEAT = T / BEATS, N_BARS = 9;
const RISE = 0.09, FALL = 0.22;
const LO = 0.14, HI = 0.98;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const BEAT_W = [1, 0.55, 0.85, 0.5, 1, 0.6, 0.9, 0.65];

interface Bar { base: number; sines: Array<{ a: number; n: number; ph: number }>; beat: number }
const bars: Bar[] = Array.from({ length: N_BARS }, (_, i) => {
  const r = rng(1000 + i * 77), f = i / (N_BARS - 1);
  const ns = f < 0.4 ? [3, 5, 8] : f < 0.7 ? [5, 8, 11] : [8, 11, 14];
  return {
    base: 0.45 + 0.1 * r(),
    sines: ns.slice(0, 2 + (i % 2)).map((n) => ({ a: (0.14 - 0.06 * f) * (0.7 + 0.6 * r()), n, ph: Math.PI * Math.floor(2 * r()) + 0.04 * (r() - 0.5) })),
    beat: 0.42 * (1 - 0.7 * f) * (0.85 + 0.3 * r()),
  };
});

const envelope = (t: number) => {
  const k = Math.floor(t / BEAT), u = t - k * BEAT;
  return BEAT_W[k % BEATS] * sm(u / RISE) * Math.max(0, 1 - sm((u - RISE) / FALL)) ** 1.6;
};
const raw = (b: Bar, t: number) => b.base + b.sines.reduce((s, q) => s + q.a * Math.sin((2 * Math.PI * q.n * t) / T + q.ph), 0) + b.beat * envelope(t);

let lo = Infinity, hi = -Infinity;
for (const b of bars) for (let i = 0; i < 2400; i++) { const v = raw(b, (i / 2400) * T); lo = Math.min(lo, v); hi = Math.max(hi, v); }
const fit = (v: number) => LO + ((v - lo) / (hi - lo)) * (HI - LO);

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const { primary, primaryStrong, primarySoft, accent, outline, bg } = palette;
  const g = scene.groups!, sh = scene.shapes!;
  sh.push({ id: "panel", type: "rect", parent: "root", x: 0, y: 0, width: 176, height: 112, cornerRadius: 21, fill: { color: bg }, stroke: { color: outline, thickness: 2 } });
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks = [];
  for (let i = 0; i < N_BARS; i++) {
    const key = "band" + i, b = bars[i];
    g.push({ id: key, parent: "root", x: -64 + i * 16, y: 0 });
    sh.push({ id: key + "rail", type: "rect", parent: key, x: 0, y: 0, width: 10, height: 76, cornerRadius: 5, fill: { color: outline }, opacity: 0.42 });
    // Bottom-anchored so bars grow upward from the baseline.
    g.push({ id: key + "signal", parent: key, x: 0, y: 38 });
    sh.push({
      id: key + "bar", type: "rect", parent: key + "signal", x: 0, y: -38, width: 10, height: 76, cornerRadius: 5,
      fill: { gradient: { type: "linear", start: { x: -5, y: -38 }, end: { x: 5, y: 38 }, stops: [{ color: primarySoft, position: 0 }, { color: primaryStrong, position: 1 }] } },
    });
    void primary; void accent;
    const c = periodic(T, (ph) => fit(raw(b, ph * T)));
    curves.push(c);
    tracks.push(bakeTrack(key + "signal", "scaleY", c, o));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
