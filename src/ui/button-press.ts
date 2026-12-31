// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, sparks } from "./kit.js";
import { springFor, simulate, follow, map, bakeTrack, durationFrames, type Curve } from "../motion.js";
import type { TrackSpec } from "../rivWriter.js";
import { pose, toggleSM } from "./sm.js";

// Press: sinks fast, and on release rebounds a little past rest. The face is rigid, so scale is uniform (no squash).
const PRESS_EASE: [number, number, number, number] = [0.2, 0.9, 0.3, 1.25];
const PRESS_MS = 220;
const DOWN = 0.95, DOWN_Y = 2;
const SHADOW_Y = 11, SHADOW_A = 0.9;
const R0 = 0.3, R1 = 1.05; // ripple scale; rest = R0

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);
  const o = { fps: 60, speed };
    const pt = (x: number, y: number) => ({ x, y });

  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.3, scaleY: 1.3 }, { id: "button", parent: "stage", x: 0, y: 0 });
  scene.shapes!.push(
    shadow({ id: "shadow", parent: "stage", color: k.lo, width: 132, height: 52, y: SHADOW_Y, cornerRadius: 26, opacity: SHADOW_A, blur: 16 }),
    { id: "face", type: "rect", parent: "button", x: 0, y: 0, width: 144, height: 62, cornerRadius: 31, fill: vgrad(k.hi, k.lo, 62) },
    { id: "ripple", type: "ellipse", parent: "button", x: 0, y: 0, width: 132, height: 54, fill: { color: "#FFFFFF" }, opacity: 0, scaleX: R0, scaleY: R0 },
    { id: "arrow", type: "polygon", parent: "button", x: 34, y: 0, closed: false, points: [pt(-6, -11), pt(5, 0), pt(-6, 11)], stroke: { color: k.on, thickness: 6.5, cap: "round", join: "round" } },
    { id: "label-long", type: "rect", parent: "button", x: -14, y: 0, width: 58, height: 12, cornerRadius: 6, fill: { color: k.on } },
  );
  const fx = sparks(scene, { prefix: "sp", parent: "stage", n: 6, from: 50, to: 90, size: 9, colors: [k.gold, k.main], at: 0.04, speed, phase: 0 });

  pose(scene, "press_off", [["button", "scaleX", 1], ["button", "scaleY", 1], ["button", "y", 0]]);
  pose(scene, "press_on", [["button", "scaleX", DOWN], ["button", "scaleY", DOWN], ["button", "y", DOWN_Y]]);
  // Shadow trails the face: it shrinks and fades a bit more slowly, as if the light gap closes.
  pose(scene, "shadow_off", [["shadow", "y", SHADOW_Y], ["shadow", "scaleX", 1], ["shadow", "scaleY", 1], ["shadow", "opacity", SHADOW_A]]);
  pose(scene, "shadow_on", [["shadow", "y", SHADOW_Y - 3], ["shadow", "scaleX", 0.95], ["shadow", "scaleY", 0.9], ["shadow", "opacity", 0.4]]);

  // Ripple: one burst on press only; no overshoot. Scale rests at R0 (invisible, opacity 0).
  const FAST = springFor({ settle: 0.28 });
  const alpha = simulate({ from: 0, steps: [{ at: 0, to: 0.3 }, { at: 0.08, to: 0 }], spring: FAST });
  // Returns to R0 after the opacity is 0 so the pop ends on the rest value without a visible jump.
  const grow = simulate({ from: R0, steps: [{ at: 0, to: R1 }, { at: 0.32, to: R0 }], spring: springFor({ settle: 0.36 }) });
  const rippleCurves: Curve[] = [alpha, grow, ...fx.curves];
  const rippleTracks: TrackSpec[] = [bakeTrack("ripple", "opacity", alpha, o), bakeTrack("ripple", "scaleX", grow, o), bakeTrack("ripple", "scaleY", grow, o), ...fx.tracks];
  const rippleDur = durationFrames(rippleCurves, o);
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value }] });
  const rippleRest: TrackSpec[] = [hold("ripple", "opacity", 0), hold("ripple", "scaleX", R0), hold("ripple", "scaleY", R0), ...fx.rest];
  scene.animations!.push(
    { name: "ripple_rest", fps: 60, duration: 1, loop: "oneShot", tracks: rippleRest },
    { name: "ripple_on", fps: 60, duration: rippleDur, loop: "oneShot", tracks: rippleTracks },
    { name: "ripple_off", fps: 60, duration: 1, loop: "oneShot", tracks: rippleRest },
  );
  void follow; void map;

  scene.stateMachine = toggleSM({
    input: "pressed",
    layers: [
      { name: "Press", off: "press_off", on: "press_on", ms: ms(PRESS_MS), easing: PRESS_EASE },
      { name: "Shadow", off: "shadow_off", on: "shadow_on", ms: ms(280), easing: [0.25, 0.8, 0.3, 1.1] },
    ],
    decor: { name: "Ripple", rest: "ripple_rest", onPop: "ripple_on", offPop: "ripple_off", popMs: Math.round((rippleDur * 1000) / 60) },
    listeners: [
      { target: "face", type: "down", actions: [{ input: "pressed", value: true }] },
      { target: "face", type: "up", actions: [{ input: "pressed", value: false }] },
      { target: "face", type: "exit", actions: [{ input: "pressed", value: false }] },
    ],
  });
  return {
    target: "button", property: "scaleX",
    steps: [{ input: "pressed", value: true, advance: 0.5 / speed }, { input: "pressed", value: false, advance: 0.5 / speed }, { input: "pressed", value: true, advance: 0.5 / speed }],
    expected: [DOWN, 1, DOWN], tolerance: 0.025,
  };
};
