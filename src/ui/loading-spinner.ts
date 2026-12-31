// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, alpha } from "./kit.js";
import { SPRING, type Curve, periodic, followLoop, map, bakeTrack, durationFrames } from "../motion.js";

// Comet spinner: the head speeds up and slows down while the tail trails on a spring,
// so the arc stretches when the head accelerates and shrinks when it brakes.
const T = 1.4;
const HEAD_AMP = 0.25; // must stay < 0.318 or the head's angular speed goes negative (runs backwards)
const TAIL_GAP = 0.2;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const D = 164, W = 20;
  const head = periodic(T, (ph) => 0.62 + HEAD_AMP * Math.sin(2 * Math.PI * ph));
  const tail = map(followLoop(head, SPRING.soft), (x) => x - TAIL_GAP);
  // Rotation is not periodic (720 != 0), so build the ramp by hand; 720 deg == 0 deg closes the loop.
  const hz = head.hz, N = head.values.length - 1;
  const spin: Curve = { hz, values: Array.from({ length: N + 1 }, (_, i) => (720 * i) / N), velocities: new Array(N + 1).fill(720 / T) };

  // A bright dot rides the arc head: its angle is the trim end expressed in degrees.
  const lead = map(head, (x) => 360 * x);
  // The core breathes once per turn.
  const breathe = periodic(T, (ph) => 1 + 0.12 * Math.sin(2 * Math.PI * ph));
  scene.groups!.push({ id: "rotor", parent: "root", x: 0, y: 0 }, { id: "lead", parent: "rotor", x: 0, y: 0 }, { id: "core", parent: "root", x: 0, y: 0 });
  const trim = { start: tail.values[0], end: head.values[0] };
  const grad = { type: "linear" as const, start: { x: -D / 2, y: D / 2 }, end: { x: D / 2, y: -D / 2 }, stops: [{ color: k.hue(40), position: 0 }, { color: k.main, position: 1 }] };
  scene.shapes!.push(
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.tint2, thickness: W } },
    { id: "glow", parent: "rotor", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: alpha(k.main, 0.18), thickness: W + 12, cap: "round", trim } },
    { id: "arc", parent: "rotor", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.main, gradient: grad, thickness: W, cap: "round", trim } },
    { id: "lead-dot", parent: "lead", type: "ellipse", x: 0, y: -D / 2, width: 9, height: 9, fill: { color: "#ffffff" } },
    { id: "core-halo", parent: "core", type: "ellipse", x: 0, y: 0, width: 64, height: 64, fill: { color: k.tint } },
    { id: "core-dot", parent: "core", type: "ellipse", x: 0, y: 0, width: 30, height: 30, fill: { color: k.main } },
  );
  const o = { fps: 60, speed };
  scene.animations!.push({
    name: "spin", fps: 60, duration: durationFrames([head, tail, spin, lead, breathe], o), loop: "loop",
    tracks: [bakeTrack("arc", "trimStart", tail, o), bakeTrack("arc", "trimEnd", head, o), bakeTrack("rotor", "rotation", spin, o),
      bakeTrack("glow", "trimStart", tail, o), bakeTrack("glow", "trimEnd", head, o), bakeTrack("lead", "rotation", lead, o),
      bakeTrack("core", "scaleX", breathe, o), bakeTrack("core", "scaleY", breathe, o)],
  });
};
