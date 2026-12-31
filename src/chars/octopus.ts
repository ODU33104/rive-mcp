// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

// Sailor octopus that boils over with shyness: the head flushes red and lets off steam.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#F29B88", line: "#CC7468", frames: 330, size: 0.93 });
  const m = k.m;
  const skin = k.coat("#FFBFAE", 0.85), shade = k.coat("#F79C8E", 1), dot = k.coat("#FFE4DB", 0.4), red = k.coat("#FF6F69", 1.25);
  const flush = m.pose([[138, 0], [178, 1], [252, 1], [282, 0]]);
  const boil = m.gate(m.wave(33, 1), m.window(176, 254, 10));

  k.shadow(170);
  k.squash("rig", m.sum(m.pose([[130, 0], [176, -0.06], [186, 0.04, "out"], [252, 0.02], [276, 0]]), m.scale(boil, 0.012)));
  const legs: Array<[string, Pt[], number]> = [
    ["A", [[26, -62], [62, -44], [88, -26], [103, -40], [94, -52]], 23],
    ["B", [[24, -56], [52, -26], [76, -11], [94, -14]], 25],
    ["C", [[10, -56], [22, -26], [36, -12], [53, -12]], 26],
  ];
  for (const [n, pts, w] of legs) for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const g = k.group(`leg${n}${side}`, "rig");
    k.limb(`leg${n}Shape${side}`, g, pts.map((p) => { const [x, y] = p as [number, number]; return [x * s, y] as Pt; }), n === "A" ? shade : skin, w);
    if (n !== "A") for (const [i, q] of (n === "B" ? [[66, -9], [79, -6]] : [[28, -11], [40, -6]]).entries()) k.mark(`cup${n}${side}${i}`, g, bun(6.4, 5), dot, { x: q[0] * s, y: q[1] });
    k.animate(g, "rotation", m.sum(m.wave(n === "A" ? 4 : 3, n === "A" ? 4 : 1.6, s * 0.12 + (n === "B" ? 0.3 : 0)), n === "A" ? m.scale(flush, s * 6) : m.scale(boil, s * 0.8)));
  }
  const head = k.group("head", "rig", 0, -50);
  k.animate(head, "rotation", m.pose([[0, 0], [22, 0], [36, -5], [74, -5], [90, 5], [122, 5], [140, 0]]));
  k.squash(head, m.wave(3, 0.016));
  k.part("headShape", head, bun(168, 132, { low: -0.02, top: 0.6, bottom: 0.62 }), k.soft(skin, shade, 132, 0.5), { y: -62 });
  const hot = k.group("hot", head);
  k.mark("hotShape", hot, bun(168, 132, { low: -0.02, top: 0.6, bottom: 0.62 }), k.soft(red, skin, 132, 0.2), { y: -62 });
  k.animate(hot, "opacity", m.scale(flush, 0.85));
  k.haze("glow", head, -44, -100, 44, 26, "#FFFFFF", 0.65, 0.15);
  const hat = k.group("hat", head, 30, -121, { rotation: 15 });
  k.front(() => {
    k.part("hatTop", hat, bun(68, 32, { low: -0.1 }), "#FFFFFF", { y: -15, outlineColor: "#7D93BD" });
    k.part("hatBand", hat, bun(58, 14, { top: 0.8, bottom: 0.8 }), "#7FA8E8", { outlineColor: "#7D93BD" });
  });
  k.mark("hatPin", hat, bun(8, 8), "#FFE08A");
  k.animate(hat, "y", m.sum(m.pose([[174, 0], [184, -9, "out"], [196, 0]]), m.scale(boil, -2)));
  k.animate(hat, "rotation", m.scale(boil, 4));

  const face = k.group("face", head, 0, -46);
  k.animate(face, "y", m.pose([[136, 0], [176, 5], [252, 5], [280, 0]]));
  k.eyes(face, { dx: 35, y: 0, w: 20, h: 25, blinks: [30, 82, 130, 300], happy: [[184, 256]] });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 58, 17, 30, 19, "#FF7F92", 0.62);
  const pout = k.group("pout", face, 0, 15);
  k.mark("poutRing", pout, bun(18, 16), k.coat("#FFA596", 0.95), { edge: "#C0655C" });
  k.mark("poutHole", pout, bun(7, 6.5), "#A34A50");
  k.squash(pout, m.sum(m.wave(6, 0.06), m.scale(boil, 0.12)));
  // Front tentacles come up to hide the cheeks.
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const hand = k.group(`hand${side}`, "rig", s * 66, -34);
    k.part(`handShape${side}`, hand, petal(27, 50, { belly: 0.6, tip: 0.9, base: 1 }), skin, { rotation: s * -14, outline: false, edge: true });
    const up = m.pose([[140, 0], [172, 1, "back"], [250, 1], [274, 0]]);
    k.animate(hand, "y", m.sum(m.scale(up, -14), m.pose([[0, 26], [140, 26], [168, 0], [252, 0], [276, 26]])));
    k.animate(hand, "scaleY", m.pose([[0, -0.6], [144, -0.6], [166, 0], [250, 0], [272, -0.6]]));
    k.toggle(hand, 0, [[146, 270]]);
  }
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const steam = k.group(`steam${side}`, "rig", s * 84, -152);
    k.front(() => { for (const [i, x, y, w] of [[0, 0, 0, 22], [1, s * 11, -7, 16], [2, s * -4, -11, 15]]) k.part(`steam${side}${i}`, steam, bun(w, w), theme === "dark" ? "#E9E4EC" : "#FFFFFF", { x, y, outlineColor: "#D9B4B0" }); });
    const t = m.pose([[178, -0.9], [192, 0, "out"], [206, 0.1], [212, -0.9, "in"], [216, -0.9], [230, 0, "out"], [244, 0.1], [252, -0.9, "in"]]);
    k.animate(steam, "scaleX", t); k.animate(steam, "scaleY", t);
    k.animate(steam, "y", m.pose([[178, 12], [210, -14, "out"], [214, 12], [250, -14, "out"]]));
    k.toggle(steam, 0, [[178, 212], [216, 252]]);
  }
  k.finish();
}
