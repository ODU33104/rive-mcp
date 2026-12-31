// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, alpha, soft, vgrad } from "./kit.js";
import type { TrackSpec } from "../rivWriter.js";

// Continuous number input. A base layer re-applies the 0% pose every frame and a direct blend applies the 100% pose
// with mix = progress / 100 on top, so the value is empty + (full - empty) * progress / 100: linear at every input,
// clamped outside 0..100, and independent of the previous frame. (A blend1d between poses is not linear between its
// points: the runtime mixes A then B onto the previous value and settles on A + (B-A) * t / (1 - t + t^2).)
export const build: UiBuilder = (ctx) => {
  const { scene, palette, theme } = ctx;
  const k = look(palette, theme);
  const D = 176, W = 22;
  // The centre meter repeats the ring's language (same track tint, gradient and white head dot) so the two read as one.
  const MS = 0.8;
  scene.groups!.push({ id: "head", parent: "root", x: 0, y: 0 }, { id: "meter", parent: "root", x: 0, y: 0, scaleX: MS }, { id: "bar", parent: "meter", x: -52, y: 0 }, { id: "marker", parent: "meter", x: -52, y: 0 });
  const grad = { type: "linear" as const, start: { x: 0, y: -D / 2 }, end: { x: 0, y: D / 2 }, stops: [{ color: k.hi, position: 0 }, { color: k.lo, position: 1 }] };
  scene.shapes!.push(
    { id: "face", parent: "root", type: "ellipse", x: 0, y: 0, width: D - W - 18, height: D - W - 18, fill: { color: k.tint } },
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.tint2, thickness: W } },
    { id: "progress", parent: "root", type: "ellipse", x: 0, y: 0, width: D, height: D, stroke: { color: k.main, gradient: grad, thickness: W, cap: "round", trim: { start: 0, end: 0 } } },
    { id: "head-glow", parent: "head", type: "ellipse", x: 0, y: -D / 2, width: 38, height: 38, fill: soft(k.lo, 0.6, 19) },
    { id: "head-dot", parent: "head", type: "ellipse", x: 0, y: -D / 2, width: 14, height: 14, fill: { color: "#ffffff" } },
    { id: "marker-rail", parent: "meter", type: "rect", x: 0, y: 0, width: 124, height: W, cornerRadius: W / 2, fill: { color: k.tint2 } },
    { id: "marker-fill", parent: "bar", type: "rect", x: 52, y: 0, width: 104, height: W, cornerRadius: W / 2, fill: vgrad(k.hi, k.lo, W) },
    { id: "marker-dot", parent: "marker", type: "ellipse", x: 0, y: 0, width: 14 / MS, height: 14, fill: { color: "#ffffff" }, stroke: { color: k.main, thickness: 4 } },
  );

  const pose = (name: string, r: number) => {
    const tracks: TrackSpec[] = [
      { target: "progress", property: "trimEnd", keyframes: [{ frame: 0, value: r }] },
      { target: "marker", property: "x", keyframes: [{ frame: 0, value: -52 + 104 * r }] },
      { target: "bar", property: "scaleX", keyframes: [{ frame: 0, value: r }] },
      { target: "head", property: "rotation", keyframes: [{ frame: 0, value: 360 * r }] },
    ];
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks });
  };
  // First in the list so galleries show a ring in progress rather than an empty one; the state machine never uses it.
  pose("preview", 0.68);
  pose("empty", 0);
  pose("full", 1);
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "progress", type: "number", initial: 0 }],
    layers: [
      { name: "Base", states: [{ name: "empty", animation: "empty" }], transitions: [{ from: "entry", to: "empty" }] },
      { name: "Fill", states: [{ name: "progress", blendDirect: { animations: [{ animation: "full", input: "progress" }] } }], transitions: [{ from: "entry", to: "progress" }] },
    ],
  };
  const steps = [50, 100, 0, 4, 5, 150, -10].map((value) => ({ input: "progress", value, advance: 0.5 }));
  return { target: "marker", property: "x", steps, expected: [0, 52, -52, -47.84, -46.8, 52, -52], tolerance: 0.05 };
};
