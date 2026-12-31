// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Jelly parent and child: the little one dives in and pops back out on top.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#4CC9A6", line: "#4BA892", frames: 318, size: 1.02 });
  const m = k.m;
  const jelly = k.coat("#A5F0DA", 0.8), deep = k.coat("#63D3B8", 0.95), glow = k.coat("#D8FFF3", 0.4), leaf = "#8CCB6E", leafLine = "#5E9A4C";
  const gulp = m.pose([[122, 0], [134, -0.05], [146, 0.09], [166, 0.05], [182, -0.14], [194, -0.16], [202, 0.14, "out"], [216, -0.06], [230, 0.03], [244, 0]]);
  const jiggle = m.sum(m.wave(4, 0.022), gulp);

  k.shadow(170);
  // The child sits behind the parent's top edge, so sinking simply hides it.
  const ride = m.pose([[104, 0], [116, -6, "out"], [140, 60, "in"], [194, 60], [214, -13, "out"], [230, 3, "in"], [240, -4], [250, 0]]);
  const kid = k.group("kid", "rig", 0, -115);
  k.animate(kid, "y", m.sum(ride, m.scale(jiggle, -118)));
  k.animate(kid, "rotation", m.sum(m.wave(2, 4), m.gate(m.wave(12, 7), m.window(214, 262))));
  k.squash(kid, m.sum(m.wave(4, 0.03, -0.12), m.pose([[106, 0], [116, 0.12], [140, 0], [200, 0.2], [218, 0], [230, -0.2], [240, 0.08], [252, 0]])));
  const sprout = k.group("sprout", kid, 0, -48);
  k.limb("stalk", sprout, [[0, 4], [0, -3], [1, -8]], leafLine, 3.4, { outline: false });
  for (const s of [-1, 1]) k.part(`leaf${s}`, sprout, petal(13, 20, { belly: 0.6, tip: 0.45 }), leaf, { y: -7, x: s, rotation: s * 62, outlineColor: leafLine });
  k.animate(sprout, "rotation", m.drag(ride, 0.5, 3, 0.2));
  k.part("kidBody", kid, bun(76, 58, { low: 0.35, bottom: 0.8 }), k.soft(jelly, deep, 58), { y: -21 });
  const kidEyes = k.group("kidEyes", kid, 0, -23);
  for (const s of [-1, 1]) { k.mark(`kidEye${s}`, kidEyes, bun(9, 11.5), "#234B4E", { x: s * 14 }); k.mark(`kidLight${s}`, kidEyes, bun(3.8, 4), "#FFFFFF", { x: s * 14 - 1.4, y: -2.4 }); }
  k.animate(kidEyes, "scaleY", m.pose([[46, 0], [50, -0.85, "in"], [53, -0.85], [58, 0, "out"], [106, 0], [112, -0.75], [140, -0.75], [214, 0], [270, 0], [274, -0.85, "in"], [277, -0.85], [282, 0, "out"]]));
  k.stroke("kidLips", kid, [[-4, -15], [0, -12.5], [4, -15]], "#2F6F66", 2);
  for (const s of [-1, 1]) k.haze(`kidCheek${s}`, kid, s * 23, -13, 13, 9, "#FF8FA0", 0.6);

  const body = k.group("torso", "rig");
  k.squash(body, jiggle);
  k.part("body", body, bun(188, 126, { low: 0.42, top: 0.66, bottom: 0.82, side: 0.6 }), k.soft(jelly, deep, 126, 0.3), { y: -63 });
  k.haze("core", body, 0, -26, 150, 50, glow, 0.75, 0.2);
  k.stroke("shineLong", body, [[-72, -62], [-62, -86], [-44, -102]], "#FFFFFF", 8, { opacity: 0.85 });
  k.mark("shineDot", body, bun(8, 8), "#FFFFFF", { x: -31, y: -109, opacity: 0.85 });
  for (const [i, x, y, w, c] of [[0, 62, -34, 12, 2], [1, 48, -20, 7, 3], [2, -66, -24, 9, 2]]) {
    k.mark(`bubble${i}`, body, bun(w, w), "#90FFFFFF", { x, y });
    k.animate(`bubble${i}`, "y", m.sum(m.wave(c, 5, i * 0.3), m.scale(gulp, -60)));
  }
  const face = k.group("face", body, 0, -50);
  k.animate(face, "x", m.pose([[0, 0], [16, 0], [30, -5], [60, -5], [74, 4], [96, 4], [110, 0]]));
  k.animate(face, "y", m.pose([[100, 0], [116, -5], [128, 0], [140, 4], [180, 4], [202, -7, "out"], [250, -5], [268, 0]]));
  k.eyes(face, { dx: 36, y: 0, w: 20, h: 25, color: "#234B4E", blinks: [22, 78, 292], happy: [[146, 196]] });
  k.muzzle(face, { y: 4, cheekDx: 58, cheekY: 13, blushW: 28, noseW: 0.1, w: 7.5, lip: "#2F6F66", open: m.pose([[196, 0], [206, 1, "out"], [256, 1], [270, 0]]) });
  k.finish();
}
