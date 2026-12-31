// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad } from "./kit.js";
import { type Curve, periodic, map, bakeTrack, durationFrames } from "../motion.js";

// Heartbeat: a strong beat, a short gap, a weak beat, then a long rest. Rings expand from each beat and fade out.
// Every window is a smootherstep (quintic) so velocity and acceleration are zero at both ends of each move.
const T = 1.4;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const sm = (x: number) => { const t = clamp01(x); return t * t * t * (t * (6 * t - 15) + 10); };
const win = (t: number, start: number, up: number, down: number) => sm((t - start) / up) * (1 - sm((t - start - up) / down));
const wrap = (t: number) => ((t % T) + T) % T;

const S0 = 0, S_UP = 0.09, S_DN = 0.16;                 // strong beat
const W0 = S0 + S_UP + S_DN + 0.1, W_UP = 0.08, W_DN = 0.14; // weak beat
const FOLLOW = 0.02;                                    // "!" trails the triangle
const RING1 = 0.55, RING2 = 0.45;
const WIGGLE = 5; // degrees of the shake that rides the strong beat

// Ring: scale grows with a front-loaded quintic, opacity fades; scale returns to 1 while invisible.
const ring = (t: number, peakAt: number, dur: number, grow: number, back: number) => {
  const u = (t - peakAt) / dur;
  if (u < 0) return { s: 1, a: 0 };
  if (u <= 1) { const e = 1 - (1 - sm(u)) ** 2; return { s: 1 + grow * e, a: 1 - e }; }
  const r = sm((t - peakAt - dur) / back);
  return { s: 1 + grow * (1 - r), a: 0 };
};

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const o = { fps: 60, speed };
  const g = scene.groups!, sh = scene.shapes!;
  g.push({ id: "pulse", parent: "root", x: 0, y: 0 }, { id: "pulse2", parent: "root", x: 0, y: 0 });
  sh.push(
    { id: "plate", parent: "root", type: "ellipse", x: 0, y: 0, width: 192, height: 192, fill: { color: k.tint } },
    { id: "halo", parent: "pulse", type: "ellipse", x: 0, y: 0, width: 176, height: 176, stroke: { color: k.main, thickness: 8 }, opacity: 0 },
    { id: "halo2", parent: "pulse2", type: "ellipse", x: 0, y: 0, width: 176, height: 176, stroke: { color: k.hi, thickness: 5 }, opacity: 0 },
  );
  const tri = [{ x: 0, y: -69, radius: 18 }, { x: 78, y: 63, radius: 18 }, { x: -78, y: 63, radius: 18 }];
  g.push({ id: "mark", parent: "root", x: 0, y: 0 }, { id: "bang-g", parent: "mark", x: 0, y: 16 });
  sh.push(
    shadow({ id: "sign-shadow", parent: "mark", color: k.lo, width: 0, height: 0, y: 9, points: tri }),
    { id: "sign", parent: "mark", type: "polygon", x: 0, y: 0, points: tri, fill: vgrad(k.hi, k.lo, 132, -3) },
    { id: "bang", parent: "bang-g", type: "rect", x: 0, y: -18, width: 17, height: 50, cornerRadius: 8.5, fill: { color: k.on } },
    { id: "bang-dot", parent: "bang-g", type: "ellipse", x: 0, y: 25, width: 19, height: 19, fill: { color: k.on } },
  );

  const beat = (t: number) => 0.12 * win(t, S0, S_UP, S_DN) + 0.06 * win(t, W0, W_UP, W_DN);
  const markS = periodic(T, (ph) => 1 + beat(ph * T));
  const markY = periodic(T, (ph) => -5 * win(ph * T, S0, S_UP, S_DN));
  const markR = periodic(T, (ph) => WIGGLE * win(ph * T, S0, S_UP, 0.3) * Math.sin((2 * Math.PI * ph * T) / 0.18));
  const bangS = periodic(T, (ph) => 1 + 1.4 * beat(wrap(ph * T - FOLLOW)));
  const peak1 = S0 + S_UP, peak2 = W0 + W_UP;
  const r1 = (ph: number) => ring(ph * T, peak1, RING1, 0.34, 0.3);
  const r2 = (ph: number) => ring(ph * T, peak2, RING2, 0.2, 0.3);
  const h1s = periodic(T, (ph) => r1(ph).s);
  const h2s = periodic(T, (ph) => r2(ph).s);
  // opacity: quick fade-in just before the peak, then the ring's fade-out
  const h1o = periodic(T, (ph) => 0.75 * r1(ph).a * sm((ph * T - (peak1 - 0.05)) / 0.05));
  const h2o = periodic(T, (ph) => 0.6 * r2(ph).a * sm((ph * T - (peak2 - 0.05)) / 0.05));
  const curves: Curve[] = [markS, markY, markR, bangS, h1s, h2s, h1o, h2o];
  const sc = (id: string, c: Curve) => [bakeTrack(id, "scaleX", c, o), bakeTrack(id, "scaleY", c, o)];
  const tracks = [
    ...sc("mark", markS), bakeTrack("mark", "y", markY, o), bakeTrack("mark", "rotation", markR, o),
    ...sc("bang-g", map(bangS, (s) => s / 1)),
    ...sc("pulse", h1s), ...sc("pulse2", h2s),
    bakeTrack("halo", "opacity", h1o, o), bakeTrack("halo2", "opacity", h2o, o),
  ];
  scene.animations!.push({ name: "pulse", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
