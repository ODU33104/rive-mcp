// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, alpha, soft, vgrad, hold } from "./kit.js";
import { swell } from "./scene.js";
import type { TrackSpec } from "../rivWriter.js";

// Continuous number input. A base layer re-applies the 0% pose every frame and a direct blend applies the 100% pose
// with mix = progress / 100 on top, so the value is empty + (full - empty) * progress / 100: linear at every input,
// clamped outside 0..100, and independent of the previous frame. (A blend1d between poses is not linear between its
// points: the runtime mixes A then B onto the previous value and settles on A + (B-A) * t / (1 - t + t^2).)
export const build: UiBuilder = (ctx) => {
  const { scene, palette, theme } = ctx;
  const k = look(palette, theme);
  const D = 176, W = 22;
  // The centre fills like a glass as the ring advances, and turns into a check at 100: nothing there looks draggable.
  const R = 64, WAVE = 64; // liquid radius, wavelength
  // "marker" carries no picture; it is the linear read-out of the input that hosts and the probe can sample.
  scene.groups!.push(
    { id: "meter", parent: "root", x: 0, y: 0, clipBy: "liquid-mask" }, { id: "bar", parent: "meter", x: 0, y: R, scaleY: 0 },
    { id: "wave-back", parent: "bar", x: 0, y: 0 }, { id: "wave", parent: "bar", x: 0, y: 0 }, { id: "marker", parent: "meter", x: -52, y: 0 },
    { id: "done", parent: "root", x: 0, y: 0, opacity: 0, scaleX: 0.6, scaleY: 0.6 }, { id: "head", parent: "root", x: 0, y: 0 },
  );
  const grad = { type: "linear" as const, start: { x: 0, y: -D / 2 }, end: { x: 0, y: D / 2 }, stops: [{ color: k.hi, position: 0 }, { color: k.lo, position: 1 }] };
  const top = -2 * R - 6;
  scene.shapes!.push(
    { id: "face", parent: "root", type: "ellipse", x: 0, y: 0, width: D - W - 18, height: D - W - 18, fill: { color: k.tint } },
    { id: "liquid-mask", parent: "root", type: "ellipse", x: 0, y: 0, width: R * 2, height: R * 2 },
    { id: "liquid-back", parent: "wave-back", type: "polygon", x: WAVE / 2, y: 0, points: swell(top - 2, 6, WAVE, 4), fill: { color: alpha(k.hi, 0.45) } },
    { id: "liquid", parent: "wave", type: "polygon", x: 0, y: 0, points: swell(top + 2, 5, WAVE, 4), fill: vgrad(alpha(k.hi, 0.9), k.lo, 2 * R, -R) },
    { id: "done-disc", parent: "done", type: "ellipse", x: 0, y: 0, width: R * 2, height: R * 2, fill: vgrad(k.hi, k.lo, R * 2) },
    { id: "done-check", parent: "done", type: "polygon", x: 0, y: 0, closed: false, points: [{ x: -27, y: 2 }, { x: -8, y: 21 }, { x: 29, y: -17 }], stroke: { color: k.on, thickness: 13, cap: "round", join: "round" } },
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.tint2, thickness: W } },
    { id: "progress", parent: "root", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.main, gradient: grad, thickness: W, cap: "round", trim: { start: 0, end: 0 } } },
    { id: "head-glow", parent: "head", type: "ellipse", x: 0, y: -D / 2, width: 38, height: 38, fill: soft(k.lo, 0.6, 19) },
    { id: "head-dot", parent: "head", type: "ellipse", x: 0, y: -D / 2, width: 14, height: 14, fill: { color: "#ffffff" } },
  );

  const pose = (name: string, r: number) => {
    const tracks: TrackSpec[] = [
      { target: "progress", property: "trimEnd", keyframes: [{ frame: 0, value: r }] },
      { target: "marker", property: "x", keyframes: [{ frame: 0, value: -52 + 104 * r }] },
      { target: "bar", property: "scaleY", keyframes: [{ frame: 0, value: r }] },
      { target: "head", property: "rotation", keyframes: [{ frame: 0, value: 360 * r }] },
    ];
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks });
  };
  // First in the list so galleries show a ring in progress rather than an empty one; the state machine never uses it.
  pose("preview", 0.68);
  pose("empty", 0);
  pose("full", 1);
  const done = (name: string, on: boolean) => scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks: [hold("done", "opacity", on ? 1 : 0), hold("done", "scaleX", on ? 1 : 0.6), hold("done", "scaleY", on ? 1 : 0.6)] });
  done("done_off", false);
  done("done_on", true);
  const flow = (target: string, to: number) => ({ target, property: "x" as const, keyframes: [{ frame: 0, value: 0 }, { frame: 150, value: to }] });
  scene.animations!.push({ name: "wave", fps: 60, duration: 150, loop: "loop", tracks: [flow("wave", -WAVE), flow("wave-back", WAVE)] });
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "progress", type: "number", initial: 0 }],
    layers: [
      { name: "Base", states: [{ name: "empty", animation: "empty" }], transitions: [{ from: "entry", to: "empty" }] },
      { name: "Fill", states: [{ name: "progress", blendDirect: { animations: [{ animation: "full", input: "progress" }] } }], transitions: [{ from: "entry", to: "progress" }] },
      { name: "Wave", states: [{ name: "wave", animation: "wave" }], transitions: [{ from: "entry", to: "wave" }] },
      { name: "Done", states: [{ name: "pending", animation: "done_off" }, { name: "done", animation: "done_on" }], transitions: [
        { from: "entry", to: "pending" },
        { from: "pending", to: "done", durationMs: 320, easing: [0.3, 1.6, 0.5, 1], condition: { input: "progress", op: ">=", value: 100 } },
        { from: "done", to: "pending", durationMs: 160, easing: "ease-out", condition: { input: "progress", op: "<", value: 100 } },
      ] },
    ],
  };
  const steps = [50, 100, 0, 4, 5, 150, -10].map((value) => ({ input: "progress", value, advance: 0.5 }));
  return { target: "marker", property: "x", steps, expected: [0, 52, -52, -47.84, -46.8, 52, -52], tolerance: 0.05 };
};
