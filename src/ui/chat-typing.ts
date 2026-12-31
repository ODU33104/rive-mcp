// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad } from "./kit.js";
import { type Curve, springFor, periodic, followLoop, map, bakeTrack, durationFrames } from "../motion.js";

// "Someone is typing": the first dot hops (fast up, slow back, then rests) and the others trail it on soft springs,
// so the wave rounds off as it travels. The bubble itself breathes a hair, out of phase with the dots.
const T = 1.3;
const ACTIVE = 0.35;   // fraction of the cycle the lead dot is moving
const PEAK = 8.5;      // lead hop height
const SHIFT = 0.07;    // extra phase delay (s) per follower on top of the spring lag
const FOLLOW = springFor({ overshoot: 0.05, settle: 0.22 });
const bell = (ph: number) => {
  if (ph >= ACTIVE) return 0;
  const x = 1 - (1 - ph / ACTIVE) ** 1.5; // peak at ~37% of the window: quick rise, slower return
  return Math.sin(Math.PI * x) ** 2;
};

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const c = look(palette, theme);
  const o = { fps: 60, speed };
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: -4, scaleX: 1.35, scaleY: 1.35 }, { id: "body", parent: "stage", x: 0, y: 0 });
  scene.shapes!.push(
    shadow({ id: "bubble-shadow", parent: "body", color: c.lo, width: 154, height: 83, y: 9, cornerRadius: 34, blur: 18 }),
    { id: "tail", parent: "body", type: "polygon", x: -45, y: 30, points: [{ x: -16, y: 0, radius: 3 }, { x: -23, y: 22, radius: 4 }, { x: 15, y: 8, radius: 7 }], fill: { color: c.lo } },
    { id: "bubble", parent: "body", type: "rect", x: 0, y: 0, width: 154, height: 83, cornerRadius: 34, fill: vgrad(c.hi, c.lo, 83) },
  );

  const lead = periodic(T, (ph) => -PEAK * bell(ph));
  const shifted = (n: number) => periodic(T, (ph) => -PEAK * bell((((ph - (n * SHIFT) / T) % 1) + 1) % 1));
  const ys: Curve[] = [
    lead,
    followLoop(shifted(1), FOLLOW, { gain: 0.92 }),
    followLoop(shifted(2), FOLLOW, { gain: 0.84 }),
  ];
  const curves: Curve[] = [];
  const tracks = [] as ReturnType<typeof bakeTrack>[];
  ys.forEach((y, i) => {
    const id = "dot" + i;
    scene.shapes!.push({ id, parent: "body", type: "ellipse", x: -36 + i * 36, y: 0, width: 19, height: 19, fill: { color: "#FFFFFF" }, opacity: 0.55 });
    const amp = PEAK * (1 - 0.08 * i);
    const k = (v: number) => Math.min(1, Math.max(0, -v / amp));
    const s = map(y, (v) => 1 + 0.15 * k(v));
    const op = map(y, (v) => 0.55 + 0.45 * k(v));
    curves.push(y, s, op);
    tracks.push(bakeTrack(id, "y", y, o), bakeTrack(id, "scaleX", s, o), bakeTrack(id, "scaleY", s, o), bakeTrack(id, "opacity", op, o));
  });
  const breathe = periodic(T, (ph) => 1 + 0.012 * Math.sin(2 * Math.PI * (ph - 0.3)));
  curves.push(breathe);
  tracks.push(bakeTrack("body", "scaleX", breathe, o), bakeTrack("body", "scaleY", breathe, o));
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
