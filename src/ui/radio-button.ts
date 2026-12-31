// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, sparks, alpha } from "./kit.js";
import { SPRING, simulate, bakeTrack, durationFrames } from "../motion.js";
import { pose, toggleSM } from "./sm.js";

// y1 >= 0: the dot never dips below 0 on its way up; y2 > 1 gives the 10-14% overshoot. Starts slowly so the ripple leads it.
const DOT_EASE: [number, number, number, number] = [0.4, 0, 0.3, 1.6];
const DOT_MS = 240;
const RING_EASE: [number, number, number, number] = [0.25, 0.1, 0.3, 1];
const RING_MS = 200;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);
  const input = "selected";

  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.6, scaleY: 1.6 },
    { id: "radio-press", parent: "stage", x: 0, y: 0 },
    { id: "mark", parent: "radio-press", x: 0, y: 0 },
  );
  scene.shapes!.push(
    shadow({ id: "control-shadow", parent: "radio-press", color: k.lo, width: 82, height: 82, y: 9, opacity: 0.45, blur: 14 }),
    { id: "control", parent: "radio-press", type: "ellipse", x: 0, y: 0, width: 92, height: 92, fill: { color: k.card }, stroke: { color: k.neutral, thickness: 6 } },
    // Selected-colour ring laid over the outer ring; fades in/out instead of recolouring the stroke.
    { id: "ring-on", parent: "radio-press", type: "ellipse", x: 0, y: 0, width: 92, height: 92, stroke: { color: k.main, gradient: { type: "linear", start: { x: 0, y: -46 }, end: { x: 0, y: 46 }, stops: [{ color: k.hi, position: 0 }, { color: k.lo, position: 1 }] }, thickness: 10 } },
    { id: "selected-disc", parent: "mark", type: "ellipse", x: 0, y: 0, width: 54, height: 54, fill: vgrad(k.hi, k.lo, 54) },
    { id: "dot-glint", parent: "mark", type: "ellipse", x: -8, y: -11, width: 14, height: 9, fill: { color: alpha("#ffffff", 0.45) } },
    // Ripple lives outside the press group: it grows past the ring while the ring itself only dips.
    { id: "selection-ripple", parent: "stage", type: "ellipse", x: 0, y: 0, width: 92, height: 92, stroke: { color: k.main, thickness: 4 }, opacity: 0 },
  );
  const fx = sparks(scene, { prefix: "sp", parent: "stage", n: 6, from: 40, to: 70, size: 7, colors: [k.gold, k.main], at: 0.1, speed });

  pose(scene, "dot_on", [["mark", "scaleX", 1], ["mark", "scaleY", 1]]);
  pose(scene, "ring_on", [["ring-on", "opacity", 1]]);
  pose(scene, "dot_off", [["mark", "scaleX", 0], ["mark", "scaleY", 0]]);
  pose(scene, "ring_off", [["ring-on", "opacity", 0]]);

  // Flourish: ripple (calm, no overshoot) and a small press dip. offPop holds rest values so deselecting shows nothing extra.
  const o = { fps: 60, speed };
  // Scale returns to 1 while the ripple is already transparent, so the pop ends exactly at rest.
  const rScale = simulate({ from: 1, steps: [{ at: 0.05, to: 1.5 }, { at: 0.2, to: 1 }], spring: SPRING.calm, hold: 0.05 });
  const rAlpha = simulate({ from: 0, steps: [{ at: 0.05, to: 0.5 }, { at: 0.12, to: 0 }], spring: SPRING.calm, hold: 0.05 });
  const press = simulate({ from: 1, steps: [{ at: 0, to: 0.94 }, { at: 0.07, to: 1 }], spring: SPRING.soft, hold: 0.05 });
  const dur = durationFrames([rScale, rAlpha, press, ...fx.curves], o);
  const kf = (target: string, property: "scaleX" | "scaleY" | "opacity", v: number) => ({ target, property, keyframes: [{ frame: 0, value: v }] });
  const rest = () => [
    kf("selection-ripple", "scaleX", 1), kf("selection-ripple", "scaleY", 1), kf("selection-ripple", "opacity", 0),
    kf("radio-press", "scaleX", 1), kf("radio-press", "scaleY", 1),
    ...fx.rest,
  ];
  scene.animations!.push(
    { name: "pop_rest", fps: 60, duration: 1, loop: "oneShot", tracks: rest() },
    {
      name: "pop_on", fps: 60, duration: dur, loop: "oneShot",
      tracks: [
        bakeTrack("selection-ripple", "scaleX", rScale, o), bakeTrack("selection-ripple", "scaleY", rScale, o),
        bakeTrack("selection-ripple", "opacity", rAlpha, o),
        bakeTrack("radio-press", "scaleX", press, o), bakeTrack("radio-press", "scaleY", press, o),
        ...fx.tracks,
      ],
    },
    { name: "pop_off", fps: 60, duration: 2, loop: "oneShot", tracks: rest() },
  );

  scene.stateMachine = toggleSM({
    input,
    layers: [
      { name: "Dot", off: "dot_off", on: "dot_on", ms: ms(DOT_MS), easing: DOT_EASE, msOff: ms(170), easingOff: [0.4, 0, 0.6, 1] },
      { name: "Ring", off: "ring_off", on: "ring_on", ms: ms(RING_MS), easing: RING_EASE },
    ],
    decor: { name: "Pop", rest: "pop_rest", onPop: "pop_on", offPop: "pop_off", popMs: Math.round((dur * 1000) / 60) },
    listeners: [{ target: "control", type: "click", actions: [{ input, value: true }] }],
  });
  const advance = 0.6 / speed;
  return {
    target: "mark", property: "scaleX",
    steps: [{ input, value: true, advance }, { input, value: false, advance }, { input, value: true, advance }],
    expected: [1, 0, 1],
  };
};
