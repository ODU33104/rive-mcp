// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

// Shy ghost: melts away until only the face is left, then pops back with a boo.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#8E9AE8", line: "#9C94DC", frames: 324, size: 0.96 });
  const m = k.m;
  const sheetC = k.coat("#FDFCFF", 0.3), shade = k.coat("#D3D0FA", 0.75);
  const bob = m.sum(m.wave(3, 5), m.pose([[206, 0], [220, -6, "out"], [246, -3], [270, 0]]));
  const seen = m.pose([[122, 1], [148, 0], [204, 0], [212, 1, "out"]]);
  const boo = m.pose([[204, 0], [216, 1, "back"], [256, 1], [276, 0]]);

  k.shadow(92, bob);
  const fly = k.group("fly", "rig", 0, -98);
  k.animate(fly, "y", bob);
  k.animate(fly, "x", m.sum(m.wave(1, 6), m.gate(m.wave(54, 1.6), m.window(206, 226, 5))));
  k.animate(fly, "rotation", m.sum(m.wave(1, 4, 0.3), m.scale(boo, -4)));
  k.squash(fly, m.sum(m.wave(3, 0.014, 0.25), m.pose([[196, 0], [206, -0.1], [216, 0.09, "out"], [228, -0.03], [240, 0]])));

  const sheet = k.group("sheet", fly);
  k.animate(sheet, "opacity", seen);
  const outline: Pt[] = [[0, -84], [56, -66], [78, -8], [68, 40], [82, 64], [106, 62], [92, 88], [52, 95], [2, 80], [-50, 66], [-78, 14], [-60, -62]];
  k.part("body", sheet, outline, k.soft(sheetC, shade, 170, 0.45), { smooth: true });
  for (const [i, x, y] of [[5, 3, 8], [6, 5, 5], [7, 3, 3]]) { k.bend("body", i, "y", m.wave(3, y, 0.35 + i * 0.05)); k.bend("body", i, "x", m.wave(3, x, 0.1)); }
  k.haze("glow", sheet, -34, -52, 46, 30, "#FFFFFF", 0.9, 0.2);
  const bow = k.group("bow", sheet, 38, -76, { rotation: 24 });
  k.front(() => { for (const s of [-1, 1]) k.part(`bow${s}`, bow, petal(22, 24, { belly: 0.72, tip: 0.9, base: 0.4 }), "#FFB3CB", { rotation: s * 84, outlineColor: "#D0809F" }); });
  k.mark("bowKnot", bow, bun(11, 12), "#FF97B8", { edge: "#D0809F" });
  k.animate(bow, "rotation", m.sum(m.drag(bob, 1.6, 2.4, 0.2), m.wave(3, 5, 0.2)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const arm = k.group(`arm${side}`, sheet, s * 62, 18);
    k.part(`armShape${side}`, arm, petal(27, 38, { belly: 0.6, tip: 0.9, base: 0.9 }), sheetC, { rotation: s * (s < 0 ? 118 : 100), edge: true });
    k.animate(arm, "rotation", m.sum(m.wave(3, 8, 0.2 + s * 0.08), m.scale(boo, s * -62), m.gate(m.wave(27, 9), m.window(216, 262, 8))));
  }

  const face = k.group("face", fly, 0, -16);
  k.animate(face, "x", m.pose([[0, 0], [20, 0], [36, -6], [66, -6], [82, 0], [150, 0], [160, -13], [174, -13], [186, 13], [198, 13], [208, 0]]));
  k.animate(face, "y", m.pose([[204, 0], [216, -5, "back"], [256, -5], [276, 0]]));
  k.eyes(face, { dx: 28, y: 0, w: 20, h: 26, color: "#3A3158", blinks: [28, 76, 180, 300], happy: [[218, 262]] });
  const wide = m.pose([[0, 0], [204, 0], [214, 1, "out"], [258, 1], [272, 0]]);
  k.muzzle(face, { y: 8, cheekDx: 47, cheekY: 16, blushW: 28, noseW: 0.1, w: 6.5, lip: "#5C4C86", open: wide });
  k.finish();
}
