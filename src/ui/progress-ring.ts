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
  const { primary, accent, outline } = palette;
  scene.shapes!.push(
    { id: "ring", parent: "root", type: "ellipse", x: 0, y: 0, width: 104, height: 104, stroke: { color: outline, thickness: 10 } },
    { id: "progress", parent: "root", type: "ellipse", x: 0, y: 0, width: 104, height: 104, rotation: -90, stroke: { color: primary, thickness: 10, cap: "round", trim: { start: 0, end: 0 } } },
  );
  scene.groups!.push({ id: "marker", parent: "root", x: -52, y: 0 });
  scene.shapes!.push(
    { id: "marker-rail", parent: "root", type: "rect", x: 0, y: 72, width: 104, height: 3, cornerRadius: 1.5, fill: { color: outline } },
    { id: "marker-dot", parent: "marker", type: "ellipse", x: 0, y: 72, width: 10, height: 10, fill: { color: accent } },
  );

  const pose = (name: string, r: number) => {
    const tracks: TrackSpec[] = [
      { target: "progress", property: "trimEnd", keyframes: [{ frame: 0, value: r }] },
      { target: "marker", property: "x", keyframes: [{ frame: 0, value: -52 + 104 * r }] },
    ];
    scene.animations!.push({ name, fps: 60, duration: 1, loop: "oneShot", tracks });
  };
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
