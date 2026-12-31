// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Chick still living in its egg: something startles it, the shell snaps shut, and two eyes check if the coast is clear.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#F5C542", line: "#CC9440", frames: 372, size: 0.95 });
  const m = k.m;
  const down = k.coat("#FFE680", 0.95), deep = k.coat("#FFD257", 1), shell = "#FFFBF2", shellShade = "#F3E3CF", shellLine = "#BC9A78", orange = "#FFA94D", orangeLine = "#CF7A33";
  // Both halves share this crack, so the closed egg fits together.
  const crack: Array<[number, number]> = [[-58, -11], [-42, 6], [-24, -9], [-5, 8], [14, -10], [32, 6], [50, -9], [64, 4]];
  const tooth = ([x, y]: [number, number]): Pt => ({ x, y, radius: 3 });

  const hide = m.pose([[116, 0], [126, 0.12], [138, -1], [212, -1], [234, -0.8], [288, -0.8], [298, -0.98], [312, 0.2, "out"], [328, 0]]);
  const lid = m.pose([[116, 0], [127, -9], [141, 73, "in"], [147, 67, "out"], [153, 73], [210, 73], [232, 33], [286, 33], [298, 60], [314, -13, "out"], [330, 3, "in"], [337, -3, "out"], [344, 0]]);
  const pop = m.hop(300, 9, 20);
  const shiver = m.gate(m.wave(62, 1), m.window(156, 206, 12));
  const thud = m.pose([[137, 0], [146, -0.06, "out"], [158, 0.025], [170, 0]]);

  k.shadow(130, pop.y);
  k.animate("jump", "y", pop.y);
  k.squash("rig", m.sum(pop.squash, thud));
  k.animate("rig", "rotation", m.sum(m.scale(shiver, 1.6), m.wave(2, 1.6), m.pose([[226, 0], [246, -5], [262, -5], [276, 5], [288, 5], [300, 0]])));
  k.mark("shellInside", "rig", bun(148, 30), "#DDC4A8", { y: -62, edge: shellLine });

  const chick = k.group("chick", "rig", 0, -8);
  k.animate(chick, "scaleY", m.sum(m.scale(hide, 0.25), m.wave(4, 0.012)));
  k.animate(chick, "scaleX", m.scale(hide, 0.06));
  const cheep = m.sum(m.pose([[34, 0], [39, 1, "out"], [46, 0], [52, 0], [57, 1, "out"], [66, 0]]), m.pose([[304, 0], [312, 1, "out"], [340, 1], [348, 0]]));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const w = k.group(`wing${side}`, chick, s * 55, -62);
    k.part(`wingShape${side}`, w, petal(34, 46, { belly: 0.58, tip: 0.7, base: 0.9 }), k.soft(down, deep, 46), { rotation: s * 78, edge: true });
    k.animate(w, "rotation", m.sum(m.gate(m.wave(37, s * 17), m.sum(m.window(30, 70, 8), m.window(302, 350, 8))), m.wave(4, s * 4), m.pose([[116, 0], [124, s * -34], [134, s * -74, "in"], [298, s * -74], [310, s * -34, "out"], [352, 0]])));
    k.animate(w, "scaleY", m.scale(m.pose([[124, 0], [136, 1], [298, 1], [308, 0]]), -0.35));
    k.animate(w, "scaleX", m.scale(m.pose([[124, 0], [136, 1], [298, 1], [308, 0]]), -0.7));
  }
  k.part("body", chick, bun(138, 152, { low: 0.12, top: 0.8, bottom: 0.62, side: 0.6 }), k.soft(down, deep, 152, 0.5), { y: -72 });
  const face = k.group("face", chick, 0, -90);
  k.animate(face, "x", m.pose([[0, 0], [70, 0], [82, -6], [96, -6], [110, 6], [120, 0], [232, 0], [246, -11], [262, -11], [274, 11], [288, 11], [298, 0]]));
  k.animate(face, "y", m.sum(m.wave(4, 1, -0.15), m.pose([[226, 0], [240, -3], [288, -3], [300, 0]])));
  k.eyes(face, { dx: 33, y: 0, w: 19.5, h: 24, blinks: [20, 88, 254, 270, 356], sleep: [[132, 222]], happy: [[308, 346]], quick: true });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 48, 15, 27, 18, "#FF8F86", 0.65);
  const beak = k.group("beak", face, 0, 10);
  k.mark("beakLow", beak, bun(13, 11), "#E9785A", { y: 2.5, edge: orangeLine });
  k.mark("beakTop", beak, bun(20, 12, { low: 0.3, top: 0.5 }), orange, { edge: orangeLine });
  k.animate("beakLow", "y", m.scale(cheep, 5.5));
  k.animate("beakTop", "y", m.scale(cheep, -1.5));

  const cap = k.group("cap", "rig", 0, -135);
  k.animate(cap, "y", m.sum(lid, m.wave(4, -1.2, -0.05), m.scale(cheep, -3)));
  k.animate(cap, "rotation", m.sum(m.pose([[0, 5], [116, 5], [140, 0], [210, 0], [234, -4], [262, -4], [274, 5], [288, 5], [298, 0], [312, -9], [332, 8], [346, 3], [358, 5]]), m.gate(m.wave(3, 1.5), m.pose([[0, 1], [110, 1], [124, 0], [340, 0], [360, 1]]))));
  k.part("capShape", cap, [
    { x: -76, y: 3, cubic: { rotation: -90, inDistance: 0, outDistance: 38 } }, { x: 0, y: -66, cubic: { rotation: 0, distance: 42 } },
    { x: 76, y: 3, cubic: { rotation: 90, inDistance: 38, outDistance: 0 } }, ...[...crack].reverse().map(tooth),
  ], k.soft(shell, shellShade, 90, 0.5), { edge: shellLine, outlineColor: shellLine });
  for (const [i, x, y, r] of [[0, -34, -28, 13], [1, 28, -42, 10], [2, 45, -18, 7]]) k.mark(`capDot${i}`, cap, bun(r, r), "#BFE3EC", { x, y });
  k.part("cupShape", "rig", [
    { x: -76, y: -59, cubic: { rotation: -90, inDistance: 40, outDistance: 0 } }, ...crack.map(([x, y]) => tooth([x, y - 62])),
    { x: 76, y: -59, cubic: { rotation: 90, inDistance: 0, outDistance: 40 } }, { x: 0, y: 0, cubic: { rotation: 180, distance: 50 } },
  ], k.soft(shell, shellShade, 90, 0.4), { edge: shellLine, outlineColor: shellLine });
  for (const [i, x, y, r] of [[0, -46, -34, 11], [1, -14, -20, 14], [2, 40, -30, 12], [3, 14, -40, 7]]) k.mark(`cupDot${i}`, "rig", bun(r, r), "#BFE3EC", { x, y });
  k.finish();
}
