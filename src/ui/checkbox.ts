// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, sparks, ripple } from "./kit.js";
import { SPRING, simulate, bakeTrack, durationFrames } from "../motion.js";
import { pose, toggleSM } from "./sm.js";

// No y2 > 1 anywhere: trim and opacity must stay inside 0..1, so the "life" comes from the box-pop flourish instead.
const BOX_EASE: [number, number, number, number] = [0.25, 0.1, 0.3, 1];
const CHECK_EASE: [number, number, number, number] = [0.55, 0, 0.3, 1]; // slow start, fast middle, firm stop
const BOX_MS = 220;
const CHECK_MS = 260;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);
  const input = "checked";

  // box-pop wraps the whole control so the flourish moves box and tick together.
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.6, scaleY: 1.6 },
    { id: "box-pop", parent: "stage", x: 0, y: 0 },
    { id: "mark", parent: "box-pop", x: 0, y: 0 },
  );
  const burst = ripple(scene, { id: "selection-ripple", parent: "stage", d: 96, color: k.main, grow: 1.4, at: 0.05, speed, thickness: 4, cornerRadius: 26 });
  scene.shapes!.push(
    shadow({ id: "control-shadow", parent: "box-pop", color: k.lo, width: 80, height: 80, y: 9, cornerRadius: 24, opacity: 0.45, blur: 14 }),
    { id: "control", parent: "box-pop", type: "rect", x: 0, y: 0, width: 92, height: 92, cornerRadius: 26, fill: { color: k.card }, stroke: { color: k.neutral, thickness: 5 } },
    { id: "selected-disc", parent: "mark", type: "rect", x: 0, y: 0, width: 98, height: 98, cornerRadius: 28, fill: vgrad(k.hi, k.lo, 98) },
    { id: "selected-rim", parent: "mark", type: "rect", x: 0, y: 0, width: 91, height: 91, cornerRadius: 24, stroke: { color: "#47ffffff", thickness: 2 } },
    {
      id: "check", parent: "mark", type: "polygon", x: 0, y: 0, closed: false,
      points: [{ x: -23, y: 1 }, { x: -7, y: 17 }, { x: 24, y: -17 }],
      stroke: { color: k.on, thickness: 11, cap: "round", join: "round", trim: { start: 0, end: 1 } },
    },
  );
  const fx = sparks(scene, { prefix: "sp", parent: "stage", n: 6, from: 40, to: 70, size: 7, colors: [k.gold, k.main], at: 0.08, speed });

  pose(scene, "box_on", [["mark", "scaleX", 1], ["mark", "scaleY", 1], ["mark", "opacity", 1]]);
  pose(scene, "check_on", [["check", "trimEnd", 1], ["check", "opacity", 1]]);
  pose(scene, "box_off", [["mark", "scaleX", 0.05], ["mark", "scaleY", 0.05], ["mark", "opacity", 0]]);
  pose(scene, "check_off", [["check", "trimEnd", 0], ["check", "opacity", 0]]);

  // Flourish: starts at rest (1, v=0) and ends at rest. On = brief squeeze then a pop; off = a small sink.
  const o = { fps: 60, speed };
  const popOn = simulate({ from: 1, steps: [{ at: 0, to: 0.8 }, { at: 0.08, to: 1.13 }, { at: 0.22, to: 1 }], spring: SPRING.pop, hold: 0.05 });
  const popOff = simulate({ from: 1, steps: [{ at: 0, to: 0.95 }, { at: 0.08, to: 1 }], spring: SPRING.calm, hold: 0.05 });
  const dOn = durationFrames([popOn, ...burst.curves, ...fx.curves], o), dOff = durationFrames([popOff], o);
  const kf = (v: number) => [{ frame: 0, value: v }];
  scene.animations!.push(
    { name: "pop_rest", fps: 60, duration: 1, loop: "oneShot", tracks: [{ target: "box-pop", property: "scaleX", keyframes: kf(1) }, { target: "box-pop", property: "scaleY", keyframes: kf(1) }, ...burst.rest, ...fx.rest] },
    { name: "pop_on", fps: 60, duration: dOn, loop: "oneShot", tracks: [bakeTrack("box-pop", "scaleX", popOn, o), bakeTrack("box-pop", "scaleY", popOn, o), ...burst.tracks, ...fx.tracks] },
    { name: "pop_off", fps: 60, duration: dOff, loop: "oneShot", tracks: [bakeTrack("box-pop", "scaleX", popOff, o), bakeTrack("box-pop", "scaleY", popOff, o), ...burst.rest, ...fx.rest] },
  );

  scene.stateMachine = toggleSM({
    input,
    layers: [
      { name: "Box", off: "box_off", on: "box_on", ms: ms(BOX_MS), easing: BOX_EASE },
      { name: "Check", off: "check_off", on: "check_on", ms: ms(CHECK_MS), easing: CHECK_EASE, msOff: ms(170) },
    ],
    decor: { name: "Pop", rest: "pop_rest", onPop: "pop_on", offPop: "pop_off", popMs: Math.round((Math.max(dOn, dOff) * 1000) / 60) },
    listeners: [{ target: "control", type: "click", actions: [{ input, value: "toggle" }] }],
  });
  const advance = 0.6 / speed;
  return {
    target: "mark", property: "scaleX",
    steps: [{ input, value: true, advance }, { input, value: false, advance }, { input, value: true, advance }],
    expected: [1, 0.05, 1],
  };
};
