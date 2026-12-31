// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, shadow, vgrad } from "./kit.js";
import type { TrackSpec } from "../rivWriter.js";

// Continuous number input. A base layer re-applies the 0% pose every frame and a direct blend applies the 100% pose
// with mix = progress / 100 on top, so the value is empty + (full - empty) * progress / 100: linear at every input,
// clamped outside 0..100, and independent of the previous frame. (A blend1d between poses is not linear between its
// points: the runtime mixes A then B onto the previous value and settles on A + (B-A) * t / (1 - t + t^2).)

export const build: UiBuilder = (ctx) => {
  const { scene, palette, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const S = scene.shapes!;
  const pt = (x: number, y: number, radius: number) => ({ x, y, radius });

  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.34, scaleY: 1.34 });
  // Ellipse paths start at the top, so turning them -135 degrees puts a 3/4 trim over the needle's sweep.
  const arc = { type: "ellipse" as const, parent: "stage", x: 0, y: 0, width: 138, height: 138, rotation: -135 };
  S.push(
    shadow({ id: "dial-shadow", parent: "stage", color: theme === "dark" ? "#000000" : k.lo, width: 164, height: 164, y: 7, blur: 18 }),
    { id: "dial", parent: "stage", type: "ellipse", x: 0, y: 0, width: 174, height: 174, fill: vgrad(sf.top, sf.bottom, 174), stroke: { color: sf.edge, thickness: 1.5 } },
    { ...arc, id: "arc-track", stroke: { color: k.tint2, thickness: 17, cap: "round", trim: { start: 0, end: 0.75 } } },
    { ...arc, id: "arc-value", stroke: { color: k.main, thickness: 17, cap: "round", trim: { start: 0, end: 0 } } },
  );
  for (let i = 0; i <= 10; i++) {
    const a = ((-135 + i * 27) * Math.PI) / 180;
    S.push({ id: "tick" + i, parent: "stage", type: "rect", x: Math.sin(a) * 50, y: -Math.cos(a) * 50, width: 3.5, height: i % 5 === 0 ? 11 : 6, cornerRadius: 1.75, fill: { color: i >= 8 ? k.pink : sf.line }, rotation: -135 + i * 27 });
  }
  scene.groups!.push({ id: "needle", parent: "stage", x: 0, y: 0 });
  S.push({ id: "needle-body", parent: "needle", type: "polygon", x: 0, y: 0, points: [pt(-7, 10, 3), pt(0, -52, 2), pt(7, 10, 3)], fill: { color: k.pink } });
  S.push({ id: "hub", parent: "stage", type: "ellipse", x: 0, y: 0, width: 26, height: 26, fill: { color: sf.ink }, stroke: { color: sf.top, thickness: 4 } });
  S.push({ id: "caption", parent: "stage", type: "rect", x: 0, y: 46, width: 44, height: 12, cornerRadius: 6, fill: { color: sf.ink } });

  // First in the list so galleries show a reading; the state machine never uses it.
  scene.animations!.push({ name: "preview", fps: 60, duration: 1, loop: "oneShot", tracks: [
    { target: "needle", property: "rotation", keyframes: [{ frame: 0, value: -135 + 270 * 0.68 }] },
    { target: "arc-value", property: "trimEnd", keyframes: [{ frame: 0, value: 0.75 * 0.68 }] },
  ] });
  for (const [name, r] of [["empty", 0], ["full", 1]] as const) {
    const tracks: TrackSpec[] = [{ target: "needle", property: "rotation", keyframes: [{ frame: 0, value: -135 + 270 * r }] }, { target: "arc-value", property: "trimEnd", keyframes: [{ frame: 0, value: 0.75 * r }] }];
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks });
  }
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "progress", type: "number", initial: 0 }],
    layers: [
      { name: "Base", states: [{ name: "empty", animation: "empty" }], transitions: [{ from: "entry", to: "empty" }] },
      { name: "Fill", states: [{ name: "progress", blendDirect: { animations: [{ animation: "full", input: "progress" }] } }], transitions: [{ from: "entry", to: "progress" }] },
    ],
  };
  return {
    target: "needle", property: "rotation",
    steps: [{ input: "progress", value: 50, advance: 0.5 }, { input: "progress", value: 100, advance: 0.5 }, { input: "progress", value: 0, advance: 0.5 }],
    expected: [0, (135 * Math.PI) / 180, (-135 * Math.PI) / 180], tolerance: 0.01,
  };
};
