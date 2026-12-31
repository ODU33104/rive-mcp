// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, orb, sparks } from "./kit.js";
import { SPRING, springFor, simulate, follow, map, bakeTrack, durationFrames } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type reference: a one-shot that stops on its final pose (no return pop), restarts through a twin state.
const BADGE_REST = 0.9; // idle pose
const CROSSFADE_MS = 70; // reads as the wind-up when the final pose blends back into the start pose
const FAST = springFor({ settle: 0.28 }); // short fades without overshoot; stiffer springs make the step onset read as a kink
const SPARKS = 8;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves = [] as ReturnType<typeof simulate>[];
  const add = (target: string, props: TrackSpec["property"][], c: ReturnType<typeof simulate>) => {
    curves.push(c);
    for (const p of props) tracks.push(bakeTrack(target, p, c, o));
  };
  const both: TrackSpec["property"][] = ["scaleX", "scaleY"];

  // --- shapes (figures kept from the old template) ---
  scene.groups!.push({ id: "badge", parent: "root", x: 0, y: 0, scaleX: BADGE_REST, scaleY: BADGE_REST });
  scene.shapes!.push(
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: 176, height: 176, opacity: 0, scaleX: 0.85, scaleY: 0.85, stroke: { color: k.main, thickness: 5 } },
    { id: "halo", parent: "badge", type: "ellipse", x: 0, y: 0, width: 176, height: 176, fill: { color: k.tint } },
  );
  orb(scene, { id: "disc", parent: "badge", d: 138, look: k });
  scene.shapes!.push(
    { id: "check", parent: "badge", type: "polygon", x: 0, y: 0, closed: false, points: [{ x: -33, y: 1 }, { x: -10, y: 24 }, { x: 34, y: -24 }],
      stroke: { color: k.on, thickness: 15, cap: "round", join: "round", trim: { start: 0, end: 1 } } },
  );

  // --- success: wind-up (0.62), pop past 1, settle. Rotation and halo ride the same timeline. ---
  const scale = simulate({ from: BADGE_REST, steps: [{ at: 0, to: 0.62 }, { at: 0.07, to: 1 }], spring: SPRING.pop });
  add("badge", both, scale);
  add("badge", ["rotation"], simulate({ from: 0, steps: [{ at: 0, to: -10 }, { at: 0.07, to: 0 }], spring: SPRING.soft }));
  // Halo = same pulse as a relative multiplier (1 at rest), lagging so it overlaps the badge instead of moving with it.
  const haloScale = follow(map(scale, (x) => 1 + (x - 1) * 0.8), SPRING.soft, { delay: 0.05 });
  add("halo", both, haloScale);
  const trim = simulate({ from: 0, steps: [{ at: 0.14, to: 1 }], spring: SPRING.calm });
  add("check", ["trimEnd"], trim);
  add("check", both, simulate({ from: 0.8, steps: [{ at: 0.16, to: 1 }], spring: SPRING.pop }));
  add("ring", both, simulate({ from: 0.85, steps: [{ at: 0.07, to: 1.34 }], spring: SPRING.calm }));
  add("ring", ["opacity"], simulate({ from: 0, steps: [{ at: 0.07, to: 1.5 }, { at: 0.12, to: 0 }], spring: FAST }));

  const fx = sparks(scene, { prefix: "sp", parent: "root", n: SPARKS, from: 56, to: 108, size: 13, colors: [k.gold, k.main], at: 0.11, speed });
  tracks.push(...fx.tracks); curves.push(...fx.curves);

  // --- idle: one-frame rest pose (check shown, effects hidden); every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    ...both.map((p) => hold("badge", p, BADGE_REST)), hold("badge", "rotation", 0),
    ...both.map((p) => hold("halo", p, haloScale.values[0])),
    hold("check", "trimEnd", 1), ...both.map((p) => hold("check", p, 1)),
    ...both.map((p) => hold("ring", p, 0.85)), hold("ring", "opacity", 0),
  ];
  idle.push(...fx.rest);
  scene.animations!.push(
    { name: "success", fps: 60, duration: durationFrames(curves, o), loop: "oneShot", tracks },
    { name: "success2", fps: 60, duration: durationFrames(curves, o), loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "success", animation: "success" }, { name: "success2", animation: "success2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "success", durationMs: mix, easing: "ease-out", condition: play },
      { from: "success", to: "success2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "success2", to: "success", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "badge", property: "scaleX", steps: [{ input: "play", advance: 1.2 / speed }], expected: [1], tolerance: 0.02 };
};
