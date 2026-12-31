// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Sleepy-headed scholar whose whole head turns upside down when something puzzles it.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#9B7B5B", line: "#8A6550", frames: 336, size: 0.94 });
  const m = k.m;
  const fur = k.coat("#C49C7C", 0.8), shade = k.coat("#A97F62", 0.85), cream = k.coat("#FFF3E0", 0.3), deep = k.coat("#96705A", 0.8);
  const turn = m.pose([[112, 0], [134, -24], [158, -24], [186, 176], [232, 176], [260, 0, "back"]]);
  const pop = m.pose([[156, 0], [164, -0.05], [178, 0.05], [190, -0.03], [200, 0], [232, 0], [240, -0.04], [254, 0.05], [270, 0]]);

  k.shadow(128);
  k.squash("rig", pop);
  const body = k.group("torso", "rig");
  k.squash(body, m.wave(4, 0.014));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) for (const t of [-1, 0, 1]) k.part(`toe${side}${t}`, body, bun(14, 16), "#FFB45E", { x: s * 25 + t * 11, y: -4.5 + Math.abs(t), edge: "#C27C3B", outlineColor: "#C27C3B" });
  k.part("body", body, bun(140, 112, { low: 0.2, bottom: 0.72 }), k.soft(fur, shade, 112), { y: -62 });
  k.mark("belly", body, bun(96, 88, { low: 0.2, bottom: 0.7 }), cream, { y: -54 });
  for (const [i, x, y] of [[0, -20, -44], [1, 0, -44], [2, 20, -44], [3, -10, -30], [4, 10, -30]]) k.stroke(`feather${i}`, body, [[x - 6, y], [x, y + 5], [x + 6, y]], k.coat("#D9B292", 0.8), 2.6);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const w = k.group(`wing${side}`, body, s * 58, -92);
    k.part(`wingShape${side}`, w, petal(46, 78, { belly: 0.45, tip: 0.6, base: 1 }), k.soft(shade, fur, 78, 0.2), { rotation: 180 - s * 6, edge: true });
    k.animate(w, "rotation", m.sum(m.wave(4, 2, 0.1), s < 0 ? m.pose([[112, 0], [134, 34], [158, 34], [176, -8], [262, -8], [280, 0]]) : m.pose([[154, 0], [170, -16], [236, -16], [246, -52, "out"], [262, -40], [286, 0]])));
  }

  const head = k.group("head", "rig", 0, -124);
  k.animate(head, "rotation", m.sum(turn, m.pose([[0, 0], [20, 0], [32, 7], [66, 7], [80, -5], [104, -5], [112, 0], [284, 0], [296, 6], [318, 6], [332, 0]])));
  k.animate(head, "y", m.sum(m.wave(4, 1.4, -0.1), m.pose([[158, 0], [172, -5], [188, 0], [232, 0], [246, -6], [262, 0]])));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const t = k.group(`tuft${side}`, head, s * 50, -32, { rotation: s * 30 });
    k.part(`tuftShape${side}`, t, petal(38, 46, { belly: 0.4, tip: 0.3, base: 1 }), fur, { edge: true });
    k.animate(t, "rotation", m.sum(m.drag(turn, s * 0.06, 3, 0.2), m.drag(turn, 0.1, 2.6, 0.25), m.pose([[84, 0], [92, s * 12], [104, s * 12], [112, 0]])));
  }
  k.part("headShape", head, bun(160, 116, { low: 0.08 }), fur, { edge: true });
  k.mark("crown", head, petal(32, 34, { belly: 0.72, tip: 1.05, base: 0.1 }), deep, { y: -20 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`disc${side}`, head, bun(80, 82), cream, { x: s * 33, y: 8 });
  k.eyes(head, { dx: 32, y: 4, w: 25, h: 29, blinks: [24, 74, 198, 214, 300] });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, head, s * 53, 26, 28, 18, "#FF9A8E", 0.6);
  k.mark("beak", head, petal(17, 19, { belly: 0.6, tip: 0.35, base: 0.9 }), k.soft("#FFA63F", "#FFC46B", 19), { y: 11, rotation: 180, edge: "#C27C3B" });
  // A question pops up while the head is the wrong way round.
  const ask = k.group("ask", "rig", 78, -176);
  k.stroke("askHook", ask, [[-7, -9], [0, -16], [7, -9], [1, -1], [0, 5]], "#F2A65A", 4.4);
  k.mark("askDot", ask, bun(5.4, 5.4), "#F2A65A", { y: 13 });
  const show = m.pose([[180, -0.98], [194, 0, "back"], [230, 0], [240, -0.98]]);
  k.animate(ask, "scaleX", show); k.animate(ask, "scaleY", show);
  k.animate(ask, "rotation", m.gate(m.wave(10, 9), m.window(186, 236)));
  k.toggle(ask, 0, [[180, 240]]);
  k.finish();
}
