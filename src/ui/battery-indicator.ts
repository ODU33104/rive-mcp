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
// The five cells each fill over their own 20% band, which a single direct blend cannot express, so they stay on a
// blend1d layer with a pose every 10% (exact on the poses; the bulge between them is at most 0.08 of opacity).
const STEP = 10;
const POINTS = 100 / STEP + 1;
const SLOTS = 5;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const S = scene.shapes!;
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: -4, scaleX: 1.25, scaleY: 1.25 });
  S.push(
    shadow({ id: "case-shadow", parent: "stage", color: theme === "dark" ? "#000000" : k.lo, width: 148, height: 80, y: 8, cornerRadius: 20, blur: 16 }),
    { id: "terminal", parent: "stage", type: "rect", x: 80, y: 0, width: 14, height: 30, cornerRadius: 6, fill: { color: k.lo } },
    { id: "case", parent: "stage", type: "rect", x: 0, y: 0, width: 148, height: 80, cornerRadius: 20, fill: vgrad(s.top, s.bottom, 80), stroke: { color: k.main, thickness: 7 } },
  );
  for (let i = 0; i < SLOTS; i++) {
    S.push(
      { id: "slot" + i, parent: "stage", type: "rect", x: -52 + i * 26, y: 0, width: 22, height: 58, cornerRadius: 7, fill: { color: s.line }, opacity: 0.55 },
      { id: "charge" + i, parent: "stage", type: "rect", x: -52 + i * 26, y: 0, width: 22, height: 58, cornerRadius: 7, fill: vgrad(k.hi, k.lo, 58), opacity: 0 },
    );
  }
  scene.groups!.push({ id: "meter", parent: "stage", x: -48, y: 62 });
  S.push(
    { id: "meter-track", parent: "stage", type: "rect", x: 0, y: 62, width: 104, height: 7, cornerRadius: 3.5, fill: { color: k.tint2 } },
    { id: "meter-point", parent: "meter", type: "ellipse", x: 0, y: 0, width: 12, height: 12, fill: { color: "#ffffff" }, stroke: { color: k.main, thickness: 4 } },
  );

  // First in the list so galleries show a charged battery; the state machine never uses it.
  scene.animations!.push({ name: "preview", fps: 60, duration: 1, loop: "oneShot", tracks: [
    { target: "meter", property: "x", keyframes: [{ frame: 0, value: -48 + 96 * 0.7 }] },
    ...[1, 1, 1, 0.5, 0].map((value, i): TrackSpec => ({ target: "charge" + i, property: "opacity", keyframes: [{ frame: 0, value }] })),
  ] });
  for (const [name, x] of [["empty", -48], ["full", 48]] as const) {
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks: [{ target: "meter", property: "x", keyframes: [{ frame: 0, value: x }] }] });
  }
  const blend: Array<{ animation: string; value: number }> = [];
  for (let k = 0; k < POINTS; k++) {
    const v = k * STEP, name = "cells" + v;
    const tracks: TrackSpec[] = [];
    for (let i = 0; i < SLOTS; i++) tracks.push({ target: "charge" + i, property: "opacity", keyframes: [{ frame: 0, value: Math.min(1, Math.max(0, (v - 20 * i) / 20)) }] });
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks });
    blend.push({ animation: name, value: v });
  }
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "progress", type: "number", initial: 0 }],
    layers: [
      { name: "Base", states: [{ name: "empty", animation: "empty" }], transitions: [{ from: "entry", to: "empty" }] },
      { name: "Fill", states: [{ name: "progress", blendDirect: { animations: [{ animation: "full", input: "progress" }] } }], transitions: [{ from: "entry", to: "progress" }] },
      { name: "Cells", states: [{ name: "cells", blend1d: { input: "progress", animations: blend } }], transitions: [{ from: "entry", to: "cells" }] },
    ],
  };
  const steps = [50, 100, 0].map((value) => ({ input: "progress", value, advance: 0.5 }));
  return { target: "meter", property: "x", steps, expected: [0, 48, -48], tolerance: 0.01 };
};
