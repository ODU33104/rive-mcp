// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Milk bunny: one ear up, one ear folded. Sniffs, notices you, then bounces twice for joy.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#E9A7C0", line: "#CF8F92", frames: 312, size: 0.97 });
  const m = k.m;
  const fur = k.coat("#FFFAF6", 0.3), shade = k.coat("#F9DCD8", 0.55), pink = k.coat("#FFB9C5", 0.85);

  const a = m.hop(176, 15, 21), b = m.hop(214, 11, 18);
  const air = m.sum(a.y, b.y), squash = m.sum(a.squash, b.squash);
  const breath = m.wave(4, 1);
  const lookX = m.pose([[0, 0], [44, 0], [58, -5], [98, -5], [114, 4.5], [146, 4.5], [160, 0]]);
  const headY = m.sum(m.scale(m.wave(4, 1.3, -0.12), 1), m.drag(air, 0.16, 3, 0.45));

  k.shadow(118, air);
  k.animate("jump", "y", air);
  k.squash("rig", squash);

  const body = k.group("torso", "rig");
  const tail = k.group("tail", body, 54, -19);
  k.part("tailPuff", tail, bun(27, 25), k.soft(fur, shade, 25), {});
  k.part("body", body, bun(116, 80, { low: 0.35, bottom: 0.72 }), k.soft(fur, shade, 80, 0.5), { y: -40 });
  k.squash(body, m.scale(breath, 0.012));
  k.animate(tail, "rotation", m.sum(m.drag(air, 1.1), m.gate(m.wave(26, 9), m.window(120, 172))));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`foot${side}`, body, bun(37, 20, { low: 0.2 }), k.soft(fur, shade, 19), { x: s * 30, y: -8.5, edge: true });

  const head = k.group("head", "rig", 0, -46);
  k.animate(head, "y", headY);
  k.animate(head, "rotation", m.pose([[0, 0], [46, 0], [62, -4], [98, -4], [116, 5], [146, 5], [164, 0], [200, -3], [228, 3], [256, 0]]));

  // Ears hang off the head; each has its own stiffness so they never move as a pair.
  const earL = k.group("earL", head, -38, -98, { rotation: -14 });
  k.part("earLBack", earL, petal(40, 64, { belly: 0.58, tip: 0.62, base: 0.7 }), k.soft(fur, shade, 60, 0.9), { y: 8 });
  k.mark("earLInner", earL, petal(21, 44, { belly: 0.58, tip: 0.6 }), k.soft(pink, pink, 50), { y: -4 });
  const earR = k.group("earR", head, 38, -96, { rotation: 18 });
  k.part("earRBack", earR, petal(39, 54, { belly: 0.6, tip: 0.75, base: 0.7 }), fur, { y: 8 });
  k.mark("earRInner", earR, petal(20, 36, { belly: 0.6, tip: 0.7 }), pink, { y: -2 });
  const flop = k.group("earFlop", earR, 1, -42, { rotation: 146 });
  k.part("earFlopTip", flop, petal(38, 45, { belly: 0.5, tip: 0.62, base: 1.05 }), k.soft(shade, fur, 60, 0.1), { y: 6, edge: true });
  k.animate(earL, "rotation", m.sum(m.drag(air, 1.0, 2.6, 0.24), m.drag(lookX, -1.6, 2.2, 0.3), m.wave(3, 1.6, 0.2), m.pose([[36, 0], [42, 7, "out"], [50, 0]])));
  k.animate(earR, "rotation", m.sum(m.drag(air, -0.8, 2.1, 0.26), m.drag(lookX, -1.2, 1.8, 0.3), m.wave(2, 1.8, 0.55)));
  k.animate(flop, "rotation", m.sum(m.drag(air, -2.2, 1.9, 0.2), m.wave(2, 4, 0.3), m.pose([[100, 0], [114, -22, "back"], [146, -22], [164, 0]])));

  k.part("headShape", head, bun(166, 120, { low: 0.24, top: 0.6, bottom: 0.66 }), k.soft(fur, shade, 120, 0.62), { y: -52 });
  const face = k.group("face", head, 0, -42);
  k.animate(face, "x", lookX);
  k.animate(face, "y", m.pose([[44, 0], [60, -2], [146, -2], [160, 0], [172, 2], [186, -2], [240, 0]]));
  k.eyes(face, { dx: 39, y: -2, w: 20.5, h: 25.5, blinks: [26, 108, 284], happy: [[178, 252]] });
  const open = m.pose([[172, 0], [180, 1, "out"], [244, 1], [254, 0]]);
  const mouth = k.muzzle(face, { y: 4, cheekDx: 57, cheekY: 14, blushW: 29, w: 7, noseW: 8.5, open });
  // Sniffing comes in short bursts, the way rabbits do it.
  k.animate(mouth, "y", m.sum(m.gate(m.wave(39, 0.9), m.sum(m.window(4, 40, 6), m.window(66, 96, 6), m.window(120, 142, 6), m.window(262, 304, 6)))));

  const paws = k.group("paws", "rig", 0, -31);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const p = k.group(`paw${side}`, paws, s * 13, 0, { rotation: s * -14 });
    k.part(`pawShape${side}`, p, bun(21, 23, { low: 0.3 }), k.soft(fur, shade, 23), { outline: false, edge: true });
    k.animate(p, "y", m.sum(m.wave(4, 0.8, s * 0.08 - 0.2), m.pose([[168, 0], [182, -9, "back"], [240, -9], [256, 0]])));
    k.animate(p, "x", m.pose([[168, 0], [182, s * 5], [240, s * 5], [256, 0]]));
  }

  const flower = k.group("flower", head, 47, -98, { rotation: 14 });
  k.front(() => { for (let i = 0; i < 5; i++) k.part(`petal${i}`, flower, petal(13, 13.5, { belly: 0.6, tip: 0.8 }), "#8CC4F2", { rotation: i * 72, outlineColor: "#6C9FD2" }); });
  k.mark("flowerEye", flower, bun(8, 8), "#FFD766");
  k.animate(flower, "rotation", m.drag(air, 0.9, 3.2, 0.25));
  k.finish();
}
