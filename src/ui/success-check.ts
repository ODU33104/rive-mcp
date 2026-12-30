// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { SPRING, springFor, simulate, follow, map, bakeTrack, durationFrames } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type reference: a one-shot that stops on its final pose (no return pop), restarts through a twin state.
const BADGE_REST = 0.7; // idle pose, same as the old template
const CROSSFADE_MS = 70; // reads as the wind-up when the final pose blends back into the start pose
const FAST = springFor({ settle: 0.28 }); // short fades without overshoot; stiffer springs make the step onset read as a kink
const SPARKS = 6, SPARK_STAGGER = 0.012;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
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
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: 124, height: 124, opacity: 0, scaleX: 0.85, scaleY: 0.85, stroke: { color: palette.primaryStrong, thickness: 4 } },
    { id: "halo", parent: "badge", type: "ellipse", x: 0, y: 0, width: 124, height: 124, fill: { color: palette.primarySoft } },
    { id: "disc", parent: "badge", type: "ellipse", x: 0, y: 0, width: 96, height: 96, fill: { color: palette.primaryStrong } },
    { id: "check", parent: "badge", type: "polygon", x: 0, y: 0, closed: false, points: [{ x: -23, y: 0 }, { x: -7, y: 17 }, { x: 24, y: -19 }],
      stroke: { color: "#FFFFFF", thickness: 9, cap: "round", join: "round", trim: { start: 0, end: 1 } } },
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
  add("ring", both, simulate({ from: 0.85, steps: [{ at: 0.07, to: 1.45 }], spring: SPRING.calm }));
  add("ring", ["opacity"], simulate({ from: 0, steps: [{ at: 0.07, to: 1.5 }, { at: 0.12, to: 0 }], spring: FAST }));

  // Sparkles: each one is a group (position + opacity + scale) with a dot inside; distance baked into x / y.
  for (let i = 0; i < SPARKS; i++) {
    const a = (i * 2 * Math.PI) / SPARKS, t0 = 0.1 + i * SPARK_STAGGER;
    scene.groups!.push({ id: `sp${i}`, parent: "root", x: 30 * Math.cos(a), y: 30 * Math.sin(a), opacity: 0, scaleX: 0.4, scaleY: 0.4 });
    const d = 7 + (i % 2) * 2;
    scene.shapes!.push({ id: `dot${i}`, parent: `sp${i}`, type: "ellipse", x: 0, y: 0, width: d, height: d, fill: { color: i % 2 ? palette.primaryStrong : palette.accent } });
    const dist = simulate({ from: 30, steps: [{ at: t0, to: 74 }], spring: SPRING.calm });
    add(`sp${i}`, ["x"], map(dist, (r) => r * Math.cos(a)));
    add(`sp${i}`, ["y"], map(dist, (r) => r * Math.sin(a)));
    add(`sp${i}`, ["opacity"], simulate({ from: 0, steps: [{ at: t0, to: 1 }, { at: t0 + 0.12, to: 0 }], spring: FAST }));
    add(`sp${i}`, both, simulate({ from: 0.4, steps: [{ at: t0, to: 1 }, { at: t0 + 0.12, to: 0.6 }], spring: FAST }));
  }

  // --- idle: one-frame rest pose (check shown, effects hidden); every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    ...both.map((p) => hold("badge", p, BADGE_REST)), hold("badge", "rotation", 0),
    ...both.map((p) => hold("halo", p, haloScale.values[0])),
    hold("check", "trimEnd", 1), ...both.map((p) => hold("check", p, 1)),
    ...both.map((p) => hold("ring", p, 0.85)), hold("ring", "opacity", 0),
  ];
  for (let i = 0; i < SPARKS; i++) {
    const a = (i * 2 * Math.PI) / SPARKS;
    idle.push(hold(`sp${i}`, "x", 30 * Math.cos(a)), hold(`sp${i}`, "y", 30 * Math.sin(a)), hold(`sp${i}`, "opacity", 0), ...both.map((p) => hold(`sp${i}`, p, 0.4)));
  }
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
