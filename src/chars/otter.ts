// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Otter afloat on its back: knocks on the clam three times, the clam opens, and there is a pearl.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#A9795A", line: "#80573F", frames: 348, size: 1 });
  const m = k.m;
  const fur = k.coat("#BE8F6D", 0.9), deep = k.coat("#A97757", 1), pale = k.coat("#FBEAD7", 0.35), dark = k.coat("#8D6248", 1);
  const water = "#9ADAF2", waterDeep = "#6FBCE4", waterLine = "#5BA6D0", foam = "#EFFBFF";

  // Two rounds of knocks; each knock is a wind-up, a fast hit and a rebound.
  const hits = [44, 64, 84, 132, 152, 172];
  const knock = m.pose([[24, 0], ...hits.flatMap((f): Array<[number, number, ("in" | "out")?]> => [[f - 9, 1], [f, -0.12, "in"], [f + 4, 0.25, "out"]]), [190, 0]]);
  const jolt = m.spring(m.make((f) => (hits.some((h) => f >= h && f < h + 3) ? 1 : 0)), 5, 0.22);
  const open = m.spring(m.pose([[196, 0], [204, 1, "out"], [292, 1], [304, 0, "in"]]), 4, 0.35);

  const sea = k.group("sea", "rig", 0, -26);
  k.part("pool", sea, bun(236, 62, { bottom: 0.62, top: 0.62 }), k.soft(water, waterDeep, 62, 0.3), { y: -22, outlineColor: waterLine });
  const float = k.group("float", sea, 0, -30);
  const bob = m.sum(m.wave(3, 2.2), m.scale(jolt, 5));
  k.animate(float, "y", bob);
  k.animate(float, "rotation", m.sum(m.wave(3, 1.6, 0.2), m.pose([[190, 0], [206, -2.5], [280, -2.5], [300, 0]])));

  const tail = k.group("tail", float, 84, 0);
  k.part("tailShape", tail, petal(26, 40, { belly: 0.45, tip: 0.6, base: 1 }), deep, { rotation: 82 });
  k.animate(tail, "rotation", m.sum(m.wave(3, 9), m.gate(m.wave(12, 9), m.window(204, 286))));
  for (const [i, x, r] of [[0, 82, 34], [1, 66, 6]]) {
    const foot = k.group(`foot${i}`, float, x, -16, { rotation: r });
    k.part(`footShape${i}`, foot, petal(27, 36, { belly: 0.7, tip: 0.95, base: 0.8 }), k.soft(dark, deep, 36), { edge: true });
    k.animate(foot, "rotation", m.sum(m.wave(3, 6, 0.3 + i * 0.12), m.gate(m.wave(15, 13, i * 0.5), m.window(206, 284))));
  }
  k.part("body", float, bun(152, 74, { low: 0.1 }), k.soft(fur, deep, 74, 0.55), { x: 26, y: -8 });
  k.mark("belly", float, bun(108, 46, { low: 0.1 }), pale, { x: 34, y: -18 });

  const head = k.group("head", float, -48, -14);
  k.animate(head, "rotation", m.sum(m.pose([[0, -7], [24, -4], [178, -4], [200, 3], [286, 3], [310, -7]]), m.gate(m.wave(12, 2.5), m.window(210, 284))));
  k.animate(head, "y", m.wave(3, 1.4, -0.12));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 54, -56);
    k.part(`earShape${side}`, ear, bun(27, 26), fur, {});
    k.mark(`earInner${side}`, ear, bun(14, 13), "#E9A08F", {});
    k.animate(ear, "y", m.pose(s < 0 ? [[100, 0], [105, 3], [114, 0]] : [[194, 0], [202, -3], [226, 0]]));
  }
  k.part("headShape", head, bun(132, 104, { low: 0.2, top: 0.62, bottom: 0.64 }), k.soft(fur, deep, 104, 0.7), { y: -34 });
  k.mark("mask", head, bun(108, 62, { low: 0.15, top: 0.5, bottom: 0.66 }), pale, { y: -17 });
  const face = k.group("face", head, 0, -28);
  k.animate(face, "x", m.pose([[0, 0], [22, 5], [178, 5], [198, 6], [288, 6], [312, 0]]));
  k.eyes(face, { dx: 36, y: -3, w: 18.5, h: 23, blinks: [18, 108, 190, 326], happy: [[214, 286]], quick: true });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) for (const [i, y, t] of [[0, 9, 0]]) k.stroke(`whisker${side}${i}`, face, [[s * 40, y], [s * 47, y + t * 0.4], [s * 53, y + t]], deep, 1.6);
  k.muzzle(face, { y: 3, cheekDx: 50, cheekY: 15, w: 7, nose: "#5A3D38", noseW: 14, open: m.pose([[196, 0], [206, 1, "out"], [284, 1], [294, 0]]) });

  const clam = k.group("clam", float, 40, -45);
  k.animate(clam, "y", m.scale(jolt, 5));
  const top = k.group("clamTop", clam, 17, -2);
  const ribs = (id: string, g: string, x: number, s: number): void => { for (const t of [-1, 0, 1]) k.stroke(`${id}${t}`, g, [[x + t * 4, s * 3], [x + t * 9, s * 11]], "#F08FA2", 2); };
  k.mark("clamDark", clam, bun(34, 16), "#C9657C", { y: -2 });
  const pearl = k.group("pearl", clam, -3, -4);
  k.mark("pearlBall", pearl, bun(15, 15), k.soft("#FFFFFF", "#E3DCF5", 15), { edge: "#B7A9D6" });
  k.toggle(pearl, 0, [[199, 302]]);
  k.animate(pearl, "y", m.scale(open, -5));
  k.part("clamLid", top, [{ x: 4, y: 2, radius: 3 }, { x: -17, y: -20, cubic: { rotation: 180, distance: 13 } }, { x: -39, y: 2, radius: 4 }], k.soft("#FFC4CE", "#FFA9B9", 22), { outline: false, edge: "#CE6F85" });
  ribs("lidRib", top, -17, -1);
  k.animate(top, "rotation", m.scale(open, 52));
  k.part("clamCup", clam, [{ x: -22, y: -1, radius: 4 }, { x: 21, y: -1, radius: 4 }, { x: 0, y: 17, cubic: { rotation: 180, distance: 15 } }], k.soft("#FFB6C3", "#FF9DB0", 18), { outline: false, edge: "#CE6F85" });
  for (const [i, x, y] of [[0, -16, -44], [1, 30, -34]]) {
    const star = k.group(`glint${i}`, clam, x, y, { scaleX: 0.01, scaleY: 0.01 });
    k.mark(`glintShape${i}`, star, [0, 1, 2, 3, 4, 5, 6, 7].map((q): Pt => { const a = (q * Math.PI) / 4, r = q % 2 ? 2.8 : 9; return { x: Math.cos(a) * r, y: Math.sin(a) * r, radius: 1 }; }), "#FFD766", { edge: "#D9A53C" });
    const tw = m.pose([[206 + i * 26, 0], [218 + i * 26, 1, "back"], [240 + i * 26, 0]]);
    for (const p of ["scaleX", "scaleY"] as const) k.animate(star, p, tw);
  }
  const armL = k.group("armL", float, 0, -14);
  k.part("armLShape", armL, petal(24, 40, { belly: 0.7, tip: 0.9, base: 0.9 }), k.soft(deep, fur, 40), { rotation: 30, outline: false, edge: true });
  k.animate(armL, "rotation", m.scale(open, -8));
  const armR = k.group("armR", float, 78, -18);
  k.animate(armR, "rotation", m.sum(m.scale(knock, 34), m.pose([[190, 0], [204, 40, "back"], [284, 40], [304, 0]]), m.gate(m.wave(15, 8), m.window(206, 284))));
  const stone = k.group("stone", armR, -25, -36);
  k.part("stoneShape", stone, bun(20, 16, { low: 0.2 }), k.soft("#C7CEDA", "#A5AEBF", 16), { outline: false, edge: "#7E889B" });
  k.part("armRShape", armR, petal(24, 40, { belly: 0.7, tip: 0.9, base: 0.9 }), k.soft(deep, fur, 40), { rotation: -36, outline: false, edge: true });

  // The near water covers the lower body, so it reads as floating rather than standing in a puddle.
  const near = k.group("near", sea, 0, -22);
  k.mark("nearWater", near, [[-115, -3], [-96, 3], [-76, -2], [-54, 4], [-30, -1], [-6, 5], [20, 0], [46, 5], [70, -1], [94, 4], [115, -3], [106, 13], [78, 23], [40, 29], [0, 30.5], [-40, 29], [-78, 23], [-106, 13]], k.soft(water, waterDeep, 60, 0.4), { smooth: true, opacity: 0.86 });
  for (const i of [2, 4, 6, 8]) k.bend("nearWater", i, "y", m.wave(3, 2.6, i * 0.19));
  for (const [i, x, y, w] of [[0, -62, 14, 20], [1, 28, 19, 26], [2, 82, 10, 13]]) {
    k.stroke(`foam${i}`, near, [[-w, 0], [-w * 0.3, 2.4], [w * 0.3, 0], [w, 2]], foam, 2.6, { x, y, opacity: 0.85 });
    k.animate(`foam${i}`, "x", m.wave(i === 1 ? 2 : 1, 7, i * 0.3));
  }
  k.finish();
}
