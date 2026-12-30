// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import type { TrackSpec } from "../rivWriter.js";

// Continuous number input. A base layer re-applies the 0% pose every frame and a direct blend applies the 100% pose
// with mix = progress / 100 on top, so the value is empty + (full - empty) * progress / 100: linear at every input,
// clamped outside 0..100, and independent of the previous frame. (A blend1d between poses is not linear between its
// points: the runtime mixes A then B onto the previous value and settles on A + (B-A) * t / (1 - t + t^2).)

export const build: UiBuilder = (ctx) => {
  const { scene, palette } = ctx;
  const S = scene.shapes!;
  const pt = (x: number, y: number, radius: number) => ({ x, y, radius });

  S.push({ id: "dial", parent: "root", type: "ellipse", x: 0, y: 0, width: 156, height: 156, fill: { color: palette.bg }, stroke: { color: palette.outline, thickness: 3 } });
  for (let i = 0; i <= 10; i++) {
    const a = ((-135 + i * 27) * Math.PI) / 180;
    S.push({ id: "tick" + i, parent: "root", type: "rect", x: Math.sin(a) * 63, y: -Math.cos(a) * 63, width: 3, height: i % 5 === 0 ? 13 : 7, cornerRadius: 1.5, fill: { color: i >= 8 ? palette.accent : palette.outline }, rotation: -135 + i * 27 });
  }
  scene.groups!.push({ id: "needle", parent: "root", x: 0, y: 0 });
  S.push({ id: "needle-body", parent: "needle", type: "polygon", x: 0, y: 0, points: [pt(-4, 9, 2), pt(0, -52, 2), pt(4, 9, 2)], fill: { gradient: { type: "linear", start: { x: -4, y: -30.5 }, end: { x: 4, y: 30.5 }, stops: [{ color: palette.primary, position: 0 }, { color: palette.primaryStrong, position: 1 }] } } });
  S.push({ id: "hub", parent: "root", type: "ellipse", x: 0, y: 0, width: 17, height: 17, fill: { color: palette.primary }, stroke: { color: palette.bg, thickness: 3 } });
  S.push({ id: "caption", parent: "root", type: "rect", x: 0, y: 36, width: 35, height: 5, cornerRadius: 2.5, fill: { color: palette.outline } });

  for (const [name, r] of [["empty", 0], ["full", 1]] as const) {
    const tracks: TrackSpec[] = [{ target: "needle", property: "rotation", keyframes: [{ frame: 0, value: -135 + 270 * r }] }];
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
