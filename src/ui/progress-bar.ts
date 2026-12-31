// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, shadow, vgrad, soft } from "./kit.js";
import type { TrackSpec } from "../rivWriter.js";

// Continuous number input. A base layer re-applies the 0% pose every frame and a direct blend applies the 100% pose
// with mix = progress / 100 on top, so the value is empty + (full - empty) * progress / 100: linear at every input,
// clamped outside 0..100, and independent of the previous frame. (A blend1d between poses is not linear between its
// points: the runtime mixes A then B onto the previous value and settles on A + (B-A) * t / (1 - t + t^2).)

export const build: UiBuilder = (ctx) => {
  const { scene, palette, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const S = scene.shapes!;

  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.18, scaleY: 1.18 });
  S.push(
    shadow({ id: "bar-shadow", parent: "stage", color: theme === "dark" ? "#000000" : k.lo, width: 188, height: 52, y: 8, cornerRadius: 26, blur: 16 }),
    { id: "bar-bg", parent: "stage", type: "rect", x: 0, y: 0, width: 188, height: 52, cornerRadius: 26, fill: vgrad(sf.top, sf.bottom, 52), stroke: { color: sf.edge, thickness: 1.5 } },
    { id: "track", parent: "stage", type: "rect", x: 0, y: 0, width: 164, height: 28, cornerRadius: 14, fill: { color: k.tint2 } },
  );
  scene.groups!.push({ id: "fill", parent: "stage", x: -80, y: 0 });
  S.push({ id: "fill-body", parent: "fill", type: "rect", x: 80, y: 0, width: 160, height: 28, cornerRadius: 14, fill: vgrad(k.hi, k.lo, 28) });
  S.push({ id: "fill-glint", parent: "fill", type: "rect", x: 80, y: -7, width: 140, height: 4, cornerRadius: 2, fill: { color: "#FFFFFF" }, opacity: 0.35 });
  scene.groups!.push({ id: "cap", parent: "stage", x: -80, y: 0 });
  S.push(
    { id: "handle-glow", parent: "cap", type: "ellipse", x: 0, y: 3, width: 54, height: 54, fill: soft(k.lo, 0.55, 27) },
    { id: "handle", parent: "cap", type: "ellipse", x: 0, y: 0, width: 34, height: 34, fill: { color: "#ffffff" }, stroke: { color: k.main, thickness: 8 } },
  );
  for (let i = 0; i < 5; i++) S.push({ id: "tick" + i, parent: "stage", type: "ellipse", x: -80 + i * 40, y: 42, width: 7, height: 7, fill: { color: sf.line } });

  // First in the list so galleries show a bar in progress; the state machine never uses it.
  scene.animations!.push({ name: "preview", fps: 60, duration: 1, loop: "oneShot", tracks: [
    { target: "fill", property: "scaleX", keyframes: [{ frame: 0, value: 0.65 }] },
    { target: "cap", property: "x", keyframes: [{ frame: 0, value: -80 + 160 * 0.65 }] },
  ] });
  for (const [name, r] of [["empty", 0], ["full", 1]] as const) {
    const tracks: TrackSpec[] = [
      { target: "fill", property: "scaleX", keyframes: [{ frame: 0, value: Math.max(0.001, r) }] },
      { target: "cap", property: "x", keyframes: [{ frame: 0, value: -80 + 160 * r }] },
    ];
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
    target: "fill", property: "scaleX",
    steps: [{ input: "progress", value: 50, advance: 0.5 }, { input: "progress", value: 100, advance: 0.5 }, { input: "progress", value: 0, advance: 0.5 }],
    expected: [0.5005, 1, 0.001], tolerance: 0.01,
  };
};
