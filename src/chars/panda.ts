// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Round-bottomed panda: tips over with its snack and rocks back up like a roly-poly toy.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#6B7280", line: "#77707F", frames: 348, size: 0.96 });
  const m = k.m;
  const fur = k.coat("#FFFEFB", 0.15), shade = k.coat("#EAE6EC", 0.4), dark = k.coat("#6A6474", 0.6), darker = k.coat("#544E5F", 0.6), pad = "#FFBFC6";
  const munch = m.gate(m.wave(29, 1), m.sum(m.window(8, 60, 8), m.window(76, 122, 8)));
  const tip = m.pose([[136, 0], [150, -5], [176, 27], [196, 25], [214, 27], [238, -13], [260, 9], [280, -4], [298, 0]]);

  k.shadow(150);
  k.animate("shadowPivot", "x", m.scale(tip, 0.5));
  // Lifts as it leans, so the lower foot stays on the ground line.
  const roll = k.group("roll", "rig", 0, -74);
  k.animate(roll, "rotation", m.sum(tip, m.wave(2, 1.6)));
  k.animate(roll, "x", m.sum(m.scale(tip, 0.1), m.wave(2, 2)));
  k.animate(roll, "y", tip.map((v) => -0.6 * Math.max(0, Math.abs(v) - 2)));
  const body = k.group("torso", roll, 0, 74);
  k.squash(body, m.wave(4, 0.01));
  k.part("body", body, bun(146, 108, { low: 0.3, bottom: 0.78 }), k.soft(fur, shade, 108), { y: -54 });

  const head = k.group("head", body, 0, -72);
  k.animate(head, "rotation", m.sum(m.drag(tip, -0.35, 1.8, 0.35), m.pose([[0, 0], [60, 0], [70, -4], [120, -4], [132, 0]])));
  k.animate(head, "y", m.sum(m.wave(4, 1.2, -0.1), m.scale(munch, 0.6)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 56, -84);
    k.part(`earShape${side}`, ear, bun(48, 46), dark, { y: -4 });
    k.mark(`earInner${side}`, ear, bun(25, 24), darker, { y: -1 });
    k.animate(ear, "rotation", m.sum(m.drag(tip, 0.5, 3, 0.2), m.pose(s < 0 ? [[62, 0], [68, -14, "out"], [78, 0]] : [[300, 0], [307, 14, "out"], [317, 0]])));
  }
  k.part("headShape", head, bun(166, 116, { low: 0.22, top: 0.6, bottom: 0.64 }), k.soft(fur, shade, 116, 0.65), { y: -46 });
  const face = k.group("face", head, 0, -38);
  k.animate(face, "x", m.pose([[136, 0], [150, -4], [176, 6], [214, 6], [238, 0]]));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`patch${side}`, face, bun(41, 48, { low: 0.2 }), dark, { x: s * 38, y: 0, rotation: s * 24 });
  k.eyes(face, { dx: 35, y: -2, w: 19, h: 23, color: "#2C2430", lid: true, blinks: [66, 128, 312], happy: [[242, 296]] });
  k.muzzle(face, { y: 6, cheekDx: 58, cheekY: 20, w: 6, nose: "#5A4A55", noseW: 9.5, open: m.sum(m.scale(m.sum(m.window(8, 60, 8), m.window(76, 122, 8)), 0.3), m.scale(munch, 0.22), m.pose([[160, 0], [172, 0.8, "out"], [222, 0.8], [240, 1], [290, 1], [300, 0]])) });

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const leg = k.group(`foot${side}`, body, s * 52, -20);
    k.part(`footShape${side}`, leg, bun(44, 44), k.soft(dark, darker, 44), { edge: true });
    k.mark(`sole${side}`, leg, bun(20, 16, { low: 0.2 }), pad, { y: 5 });
    for (const t of [-1, 0, 1]) k.mark(`bean${side}${t}`, leg, bun(7, 7.5), pad, { x: t * 9.5, y: -8 + Math.abs(t) * 3 });
    k.animate(leg, "rotation", m.sum(m.wave(2, 5, s * 0.12), m.drag(tip, 0.9, 2.6, 0.2), m.gate(m.wave(29, 15, s * 0.25), m.window(170, 224))));
  }
  const armL = k.group("armL", body, -52, -62);
  k.part("armLShape", armL, petal(29, 48, { belly: 0.6, tip: 0.9, base: 0.9 }), dark, { rotation: 122, outline: false, edge: true });
  k.animate(armL, "rotation", m.sum(m.wave(4, 2), m.pose([[150, 0], [170, 78, "back"], [214, 70], [236, 0]]), m.gate(m.wave(29, 12), m.window(168, 224))));
  const armR = k.group("armR", body, 50, -62);
  k.animate(armR, "rotation", m.sum(m.scale(munch, 3), m.pose([[0, 0], [60, 0], [70, -8], [76, 0], [126, 0], [150, 16], [234, 16], [256, 0]])));
  const cane = k.group("cane", armR, -36, 10, { rotation: 16 });
  k.limb("caneStem", cane, [[2, 26], [0, 0], [-2, -34]], "#A9D97C", 10, { edge: "#6FA651" });
  for (const y of [-14, 12]) k.stroke(`node${y}`, cane, [[-4.5, y], [0, y + 1], [4.5, y]], "#6FA651", 2.2);
  k.front(() => { for (const [i, a, l] of [[0, 62, 30], [1, 22, 24]]) k.part(`leaf${i}`, cane, petal(12, l, { belly: 0.45, tip: 0.25 }), "#8CCB6E", { y: 16 - i * 34, x: 4 - i * 4, rotation: a + i * 20, outlineColor: "#5E9A4C" }); });
  k.part("armRShape", armR, petal(29, 48, { belly: 0.6, tip: 0.9, base: 0.9 }), dark, { rotation: -108, outline: false, edge: true });
  k.finish();
}
