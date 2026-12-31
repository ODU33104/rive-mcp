// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, band, bun, petal } from "./kit.js";

// Round bee that tells the way to the flowers with a bottom-wiggling dance.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#F2B134", line: "#A8703A", frames: 300, size: 0.965 });
  const m = k.m;
  const fur = k.coat("#FFD766", 0.95), shade = k.coat("#F8B645", 1), brown = k.coat("#7D5340", 0.45), wing = "#E4F4FF";
  const dance = m.window(120, 214, 14);
  const waggle = m.gate(m.wave(20, 1), dance);
  const bob = m.sum(m.wave(3, 4), m.scale(dance, -7));

  k.shadow(96, m.scale(bob, 0.8));
  const fly = k.group("fly", "rig", 0, -86);
  k.animate(fly, "y", bob);
  k.animate(fly, "x", m.sum(m.wave(1, 5), m.gate(m.wave(6, 6, 0.1), dance)));
  k.animate(fly, "rotation", m.sum(m.wave(1, 3, 0.25), m.scale(waggle, 5)));

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const w = k.group(`wing${side}`, fly, s * 58, -30);
    k.part(`wingLow${side}`, w, petal(34, 46, { belly: 0.62, tip: 0.8 }), wing, { rotation: s * 104, outlineColor: "#8FB9D8", edge: "#8FB9D8" });
    k.part(`wingTop${side}`, w, petal(48, 64, { belly: 0.62, tip: 0.85 }), k.soft("#FFFFFF", wing, 64, 0.2), { rotation: s * 58, outlineColor: "#8FB9D8", edge: "#8FB9D8" });
    k.animate(w, "rotation", m.sum(m.wave(15, 9, s * 0.25), m.scale(dance, s * -10)));
  }
  const hips = k.group("hips", fly, 0, 20);
  k.animate(hips, "rotation", m.scale(waggle, 7));
  k.part("sting", hips, petal(17, 22, { tip: 0.25, base: 1 }), brown, { x: 0, y: 40, rotation: 180 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const leg = k.group(`leg${side}`, hips, s * 27, 40);
    k.limb(`foot${side}`, leg, [[0, 0], [s * 2, 8], [s * 5, 14]], brown, 9);
    k.animate(leg, "rotation", m.sum(m.wave(3, 7, 0.2 + s * 0.1), m.drag(waggle, 9, 5, 0.3)));
  }
  k.part("body", fly, bun(160, 138, { low: 0.12 }), k.soft(fur, shade, 138, 0.4), { });
  k.mark("bandA", fly, band(160, 138, 28, 43, 7, 0.12), brown);
  k.mark("bandB", fly, band(160, 138, 54, 64, 4, 0.12), brown);
  k.squash(fly, m.sum(m.wave(3, 0.012, 0.3), m.scale(dance, -0.025)));

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const a = k.group(`antenna${side}`, fly, s * 20, -64);
    k.limb(`feeler${side}`, a, [[0, 6], [s * 3, -10], [s * 13, -25]], brown, 4.4, { outline: false });
    k.part(`feelerTip${side}`, a, bun(16, 16), fur, { x: s * 14, y: -29 });
    k.animate(a, "rotation", m.sum(m.drag(bob, s * 2.2, 2.6, 0.2), m.drag(waggle, 16, 5, 0.2), m.wave(2, 4, s * 0.12)));
  }
  const face = k.group("face", fly, 0, -12);
  k.animate(face, "x", m.pose([[0, 0], [28, 0], [42, 5], [84, 5], [100, 0], [232, 0], [244, -4], [276, -4], [290, 0]]));
  k.eyes(face, { dx: 33, y: 0, w: 19.5, h: 24, blinks: [34, 238, 280], happy: [[124, 212]] });
  k.muzzle(face, { y: 3, cheekDx: 52, cheekY: 14, noseW: 0.1, w: 7, open: m.pose([[116, 0], [126, 1, "out"], [208, 1], [220, 0]]) });

  // One hand keeps a flower, the other cheers.
  const armR = k.group("armR", fly, 40, 34);
  k.part("armRShape", armR, petal(15, 25, { belly: 0.6, tip: 0.9, base: 0.9 }), brown, { rotation: 72, outline: false, edge: true });
  k.animate(armR, "rotation", m.sum(m.wave(3, 6, 0.4), m.pose([[114, 0], [128, -48, "back"], [208, -48], [226, 0]]), m.scale(waggle, 12)));
  const armL = k.group("armL", fly, -40, 34);
  k.stroke("stem", armL, [[-14, 18], [-17, -4], [-24, -20]], "#6FB56C", 3.6);
  const bloom = k.group("bloom", armL, -25, -24);
  k.front(() => { for (let i = 0; i < 5; i++) k.part(`bloom${i}`, bloom, petal(15, 16, { belly: 0.6, tip: 0.8 }), "#FFA9BC", { rotation: i * 72, outlineColor: "#D97C93" }); });
  k.mark("bloomEye", bloom, bun(9.5, 9.5), "#FFF3C4");
  k.part("armLShape", armL, petal(15, 25, { belly: 0.6, tip: 0.9, base: 0.9 }), brown, { rotation: -82, outline: false, edge: true });
  k.animate(armL, "rotation", m.sum(m.wave(3, 5), m.pose([[114, 0], [128, 16], [208, 16], [226, 0]]), m.scale(waggle, 10)));
  k.animate(bloom, "rotation", m.sum(m.drag(waggle, 20, 4, 0.2), m.wave(3, 5, 0.3)));
  k.finish();
}
