// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Goldfish that blows a bubble big enough to swim inside, until it pops.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#F08A5D", line: "#D07553", frames: 336, size: 0.96 });
  const m = k.m;
  const skin = k.coat("#FFB27A", 0.9), shade = k.coat("#FF8F6B", 1), pale = k.coat("#FFF4E2", 0.3), fin = k.coat("#FFD7A8", 0.75), finDeep = k.coat("#FFA77C", 0.95);
  const water = "#6FB6E0";
  const inside = m.pose([[150, 0], [186, 1], [252, 1], [258, 0, "out"]]);
  const bob = m.sum(m.wave(3, 4), m.pose([[186, 0], [220, -5], [250, -3], [262, 4, "out"], [280, 0]]));
  const swim = m.wave(7, 1);

  k.shadow(96, bob);
  const swimmer = k.group("swimmer", "rig", -2, -96);
  k.animate(swimmer, "y", bob);
  k.animate(swimmer, "x", m.wave(1, 4));
  k.animate(swimmer, "rotation", m.sum(m.wave(1, 4, 0.3), m.gate(m.wave(7, 5), m.window(190, 250))));
  for (const p of ["scaleX", "scaleY"] as const) k.animate(swimmer, p, m.sum(m.scale(inside, -0.16), m.pose([[118, 0], [140, 0.05], [152, 0], [256, 0], [264, p === "scaleX" ? 0.08 : -0.08, "out"], [278, 0]])));

  const tail = k.group("tail", swimmer, 60, 4);
  k.part("tailUp", tail, petal(44, 62, { belly: 0.62, tip: 0.9, base: 0.8 }), k.soft(finDeep, fin, 62), { rotation: 50, y: -2 });
  k.part("tailDown", tail, petal(40, 56, { belly: 0.62, tip: 0.9, base: 0.8 }), k.soft(finDeep, fin, 56), { rotation: 118, y: 4 });
  k.animate(tail, "scaleX", m.scale(swim, 0.13));
  k.animate(tail, "rotation", m.sum(m.wave(7, 7, 0.2), m.wave(1, 4)));
  const dorsal = k.group("dorsal", swimmer, 14, -61);
  k.part("dorsalShape", dorsal, [[-34, 8], [-20, -18], [4, -30], [30, -24], [42, 0], [34, 20], [0, 18]], k.soft(fin, finDeep, 50, 0.2), { smooth: true });
  k.animate(dorsal, "rotation", m.wave(7, 2.4, 0.35));
  k.part("body", swimmer, bun(170, 144, { low: 0.1 }), k.soft(skin, shade, 144, 0.35), { x: -14 });
  k.mark("belly", swimmer, bun(122, 66, { low: -0.1, bottom: 0.66 }), pale, { x: -24, y: 36 });
  for (const [i, x, y] of [[0, 34, -18], [1, 45, 2], [2, 24, 1], [3, 35, 20]]) k.stroke(`scale${i}`, swimmer, [[x + 2, y - 8], [x + 8, y], [x + 2, y + 8]], k.coat("#F27C5C", 1), 2.6);
  const wing = k.group("sideFin", swimmer, 14, 26);
  k.part("sideFinShape", wing, petal(30, 38, { belly: 0.62, tip: 0.9, base: 0.8 }), k.soft(fin, finDeep, 38, 0.2), { rotation: 112, outline: false, edge: true });
  k.animate(wing, "rotation", m.sum(m.wave(14, 15), m.scale(inside, -14)));

  const face = k.group("face", swimmer, -32, -6);
  k.animate(face, "x", m.pose([[0, 0], [20, 0], [34, -4], [72, -4], [88, 3], [108, 3], [120, 0]]));
  k.eyes(face, { dx: 34, y: 0, w: 20.5, h: 26, blinks: [26, 80, 266, 306], happy: [[190, 252]] });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 50, 17, 27, 18, "#FF7F8E", 0.62);
  const lips = k.group("lips", face, 0, 16);
  k.mark("lipRing", lips, bun(17, 14), k.coat("#FF9E86", 1), { edge: "#C0655C" });
  k.mark("lipHole", lips, bun(7.5, 5), "#A34A50");
  k.squash(lips, m.sum(m.wave(12, 0.08), m.pose([[122, 0], [136, 0.22], [172, 0.22], [184, 0]])));

  // The bubble leaves the lips, then closes around the whole fish.
  const orb = k.group("orb", "rig", 0, -96);
  const grow = m.pose([[122, -0.97], [150, -0.72], [156, -0.74], [194, 0, "back"], [250, 0], [255, 0.05, "out"]]);
  const wobble = m.gate(m.wave(8, 0.022), m.window(190, 254));
  k.animate(orb, "scaleX", m.sum(grow, wobble)); k.animate(orb, "scaleY", m.sum(grow, m.scale(wobble, -1)));
  k.animate(orb, "x", m.pose([[122, -38], [150, -58], [186, 0], [255, 0]]));
  k.animate(orb, "y", m.pose([[122, 13], [150, 18], [186, 0], [255, 0]]));
  k.mark("orbSkin", orb, bun(200, 200, { bottom: 0.56 }), "#38BDE6FF", { edge: water });
  k.stroke("orbShine", orb, [[-80, -30], [-66, -56], [-42, -74]], "#FFFFFF", 7, { opacity: 0.9 });
  k.mark("orbDot", orb, bun(9, 9), "#FFFFFF", { x: -84, y: -10, opacity: 0.9 });
  k.toggle(orb, 0, [[122, 255]]);
  const splash = k.group("splash", "rig", 0, -96);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) * Math.PI) / 4; k.mark(`drop${i}`, splash, petal(8, 15, { belly: 0.36, tip: 0.3 }), water, { x: Math.cos(a) * 92, y: Math.sin(a) * 92, rotation: i * 45 + 112 }); }
  for (const p of ["scaleX", "scaleY"] as const) k.animate(splash, p, m.pose([[255, -0.05], [272, 0.1, "out"]]));
  k.animate(splash, "opacity", m.pose([[254, 0], [255, 1], [262, 1], [274, 0]]));
  for (const [i, x, y] of [[0, -96, -150], [1, 98, -168]]) {
    k.mark(`fizz${i}`, "rig", bun(12 - i * 3, 12 - i * 3), "#70D8F1FF", { x, y, edge: water });
    k.animate(`fizz${i}`, "y", m.wave(2, 7, i * 0.4));
  }
  k.finish();
}
