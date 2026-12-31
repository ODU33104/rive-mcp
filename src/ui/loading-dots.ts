// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, vgrad, alpha } from "./kit.js";
import { type Curve, periodic, map, bakeTrack, durationFrames } from "../motion.js";

// Three rubber balls hop in turn. Each ball's hop is a parabola whose ends are joined to the floor
// by short cubic ramps (so velocity is continuous and never jumps to 0 at takeoff/landing).
const T = 1.2;
const HOP = 0.45 * T;      // seconds in the air + ramps
const LAG = 0.14;          // phase offset between balls (fraction of T)
const H = 24;              // hop height
const R = 0.08;            // ramp length (s); shorter ramps push per-sample acceleration over the kink gate
const E = 0.03;            // parabola extends this far below the floor so the ramps start above it
const CROUCH = 0.16;       // wind-up before takeoff (s)
const LAND = 0.16;         // landing squash length (s)

const para = (tau: number) => { const c = HOP / 2, w = HOP / 2 + E; return H * (1 - ((tau - c) / w) ** 2); };
const dpara = (tau: number) => { const c = HOP / 2, w = HOP / 2 + E; return (-2 * H * (tau - c)) / (w * w); };
// Quintic Hermite ramp from (0, v=0, a=0) to (R, p1, v1, a1): value, velocity and acceleration all match the parabola.
const ramp = (s: number, p1: number, v1: number, a1: number) => {
  const t = s / R, t2 = t * t, t3 = t2 * t, t4 = t3 * t, t5 = t4 * t;
  const h0 = 10 * t3 - 15 * t4 + 6 * t5; // value at end
  const h1 = -4 * t3 + 7 * t4 - 3 * t5;  // velocity at end
  const h2 = 0.5 * t3 - t4 + 0.5 * t5;   // acceleration at end
  return h0 * p1 + h1 * R * v1 + h2 * R * R * a1;
};
const ddpara = () => { const w = HOP / 2 + E; return (-2 * H) / (w * w); };
// Height above floor at time tau within the cycle (0 outside the hop).
const height = (tau: number) => {
  if (tau <= 0 || tau >= HOP) return 0;
  if (tau < R) return ramp(tau, para(R), dpara(R), ddpara());
  if (tau > HOP - R) return ramp(HOP - tau, para(HOP - R), -dpara(HOP - R), ddpara());
  return para(tau);
};
const bump = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.sin(Math.PI * x) ** 2);

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 14, scaleX: 1.9, scaleY: 1.9 });
  const o = { fps: 60, speed };
  const curves: Curve[] = [];
  const tracks = [] as ReturnType<typeof bakeTrack>[];
  const BALL = 28;
  for (let i = 0; i < 3; i++) {
    const id = "dot" + i;
    // dot group sits at the ball's bottom so squash keeps the ball planted on the floor
    const tone = k.hue([-28, 12, 52][i]);
    scene.shapes!.push({ id: id + "-floor", parent: "stage", type: "ellipse", x: (i - 1) * 38, y: BALL / 2 + 4, width: BALL, height: 5, fill: { color: alpha(tone, 0.28) } });
    scene.groups!.push({ id, parent: "stage", x: (i - 1) * 38, y: BALL / 2 });
    scene.shapes!.push({ id: id + "-ball", parent: id, type: "ellipse", x: 0, y: -BALL / 2, width: BALL, height: BALL, fill: vgrad(tone, tone, BALL) });
    scene.shapes!.push({ id: id + "-glint", parent: id, type: "ellipse", x: -5, y: -BALL + 8, width: 9, height: 6.5, fill: { color: alpha("#ffffff", 0.75) } });
    const at = (ph: number) => ((((ph - i * LAG) % 1) + 1) % 1) * T; // seconds since this ball's takeoff
    const y = periodic(T, (ph) => -height(at(ph)));
    const sy = periodic(T, (ph) => {
      const tau = at(ph);
      // Stretch peaks where the ball is fastest (quarter and three-quarter of the hop), zero at apex and ends.
      const stretch = tau > 0 && tau < HOP ? 0.1 * Math.sin((2 * Math.PI * tau) / HOP) ** 2 : 0;
      const pre = bump((tau - (T - CROUCH)) / CROUCH);
      const land = bump((tau - (HOP - R * 0.5)) / LAND);
      return 1 + stretch - 0.17 * Math.max(pre, land);
    });
    const sx = map(sy, (s) => 2 - s); // linear mirror of scaleY: close to volume-keeping, and no extra curvature from 1/s
    const lift = map(y, (v) => 1 - 0.45 * Math.min(1, -v / H));
    curves.push(lift);
    tracks.push(bakeTrack(id + "-floor", "scaleX", lift, o), bakeTrack(id + "-floor", "opacity", lift, o));
    curves.push(y, sy, sx);
    tracks.push(bakeTrack(id, "y", map(y, (v) => v + BALL / 2 + 0 * v), o), bakeTrack(id, "scaleY", sy, o), bakeTrack(id, "scaleX", sx, o));
  }
  scene.animations!.push({ name: "bounce", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
