// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Seal pup, all tummy: winds up, lifts both ends into a proud banana, trembles, and flops back with a jiggle.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#8FB3D9", line: "#6E8DB3", frames: 348, size: 1 });
  const m = k.m;
  const fur = k.coat("#CFE0F2", 0.85), deep = k.coat("#A9C4E2", 1), white = k.coat("#FCFDFF", 0.15), spot = k.coat("#A3BEDD", 1);

  const curl = m.spring(m.pose([[116, 0], [134, -0.2], [158, 1, "out"], [224, 1.04], [238, 0, "in"]]), 3.2, 0.38);
  const strain = m.gate(m.wave(58, 1), m.window(166, 226, 14));
  const flop = m.pose([[226, 0], [238, 0.01], [246, -0.05, "out"], [258, 0.03], [270, -0.025], [284, 0]]);
  const pat = m.gate(m.wave(29, 1), m.sum(m.window(26, 62, 8), m.window(286, 330, 8)));

  k.shadow(188);
  k.squash("rig", flop);
  k.animate("rig", "rotation", m.scale(strain, 0.7));
  const body = k.group("torso", "rig", 5, 0);
  k.squash(body, m.wave(4, 0.014));

  const rear = k.group("rear", body, 25, -36);
  k.animate(rear, "rotation", m.sum(m.scale(curl, -42), m.wave(2, 2.5), m.scale(strain, -1)));
  k.animate(rear, "y", m.scale(curl, -11));
  const fluke = k.group("fluke", rear, 50, -5, { rotation: 62 });
  for (const [i, r] of [[0, -34], [1, 30]]) {
    const f = k.group(`fluke${i}`, fluke, 0, 4, { rotation: r });
    k.part(`flukeShape${i}`, f, petal(26, 40, { belly: 0.62, tip: 0.8, base: 0.8 }), k.soft(deep, fur, 40), { edge: true });
    k.animate(f, "rotation", m.sum(m.scale(curl, i ? 14 : -14), m.scale(pat, i ? 13 : -13), m.drag(curl, i ? 20 : -14, 3, 0.2)));
  }
  k.animate(fluke, "rotation", m.sum(m.scale(curl, -26), m.wave(2, 6, 0.1)));
  k.part("rearShape", rear, bun(104, 70, { low: 0.05, top: 0.5, bottom: 0.5 }), fur, { x: 12, y: -1 });
  k.part("trunk", body, bun(152, 94, { low: 0.2, bottom: 0.7 }), fur, { x: -2, y: -47 });
  k.mark("tummy", body, bun(118, 34, { low: 0.2 }), white, { x: 2, y: -21 });
  for (const [i, x, y, r] of [[0, 32, -66, 10], [1, 48, -52, 7], [2, 26, -50, 6]]) k.mark(`spot${i}`, body, bun(r, r * 0.86), spot, { x, y });

  const front = k.group("front", body, -26, -34);
  k.animate(front, "rotation", m.sum(m.scale(curl, 17), m.scale(strain, 1)));
  k.animate(front, "y", m.scale(curl, -9));
  const head = k.group("head", front, -20, -24);
  k.animate(head, "rotation", m.sum(m.scale(curl, -13), m.pose([[0, 0], [18, 0], [32, -5], [66, -5], [82, 5], [108, 5], [122, 0]]), m.drag(curl, 6, 2.6, 0.3)));
  k.animate(head, "y", m.sum(m.wave(4, 1.3, -0.12), m.scale(flop, -80)));
  k.part("headShape", head, bun(146, 128, { low: 0.22, top: 0.62, bottom: 0.66 }), fur, { y: -27 });
  k.haze("sheen", head, -26, -66, 44, 24, "#FFFFFF", 0.6);
  const face = k.group("face", head, 0, -13);
  k.animate(face, "x", m.pose([[0, 0], [18, 0], [32, 5], [66, 5], [82, -6], [108, -6], [122, 0]]));
  k.animate(face, "y", m.scale(curl, -5));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    k.mark(`brow${side}`, face, bun(11, 7), spot, { x: s * 25, y: -25, rotation: s * 16 });
    k.part(`puff${side}`, face, bun(31, 25), white, { x: s * 11.5, y: 14, outline: false });
    for (const [i, y] of [[0, 12], [1, 17]]) k.mark(`dot${side}${i}`, face, bun(2.4, 2.4), spot, { x: s * (15 + i * 3), y });
  }
  k.eyes(face, { dx: 38, y: -3, w: 21, h: 26, blinks: [26, 74, 130, 256, 312], happy: [[164, 228]], quick: true });
  k.muzzle(face, { y: 6, cheekDx: 54, cheekY: 16, w: 6.6, nose: "#5E6A85", noseW: 12, blush: "#FF9DB0", open: m.pose([[156, 0], [166, 0.9, "out"], [224, 0.9], [234, 0]]) });
  const drop = k.group("drop", head, 62, -62, { opacity: 0 });
  k.mark("dropShape", drop, petal(11, 17, { belly: 0.36, tip: 0.2, base: 0.9 }), "#A5DDF7", { edge: "#5BA6D0" });
  k.animate(drop, "opacity", m.window(178, 226, 8));
  k.animate(drop, "y", m.pose([[176, 0], [226, 12], [240, 12], [260, 0]]));

  const fin = k.group("fin", body, 6, -36);
  k.part("finShape", fin, petal(32, 50, { belly: 0.6, tip: 0.8, base: 0.9 }), k.soft(deep, fur, 50), { rotation: 142, outline: false, edge: true });
  k.animate(fin, "rotation", m.sum(m.scale(curl, -62), m.scale(pat, 13), m.scale(strain, 7), m.wave(4, 3)));
  k.finish();
}
