// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Red panda doing its fiercest pose: both arms up, on tiptoe, tail fluffed. Nobody is scared; it gets shy.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#D9693C", line: "#94472F", frames: 372, size: 1 });
  const m = k.m;
  const fur = k.coat("#EE9560", 0.95), deep = k.coat("#D97645", 1), cream = k.coat("#FFF5E6", 0.2), dark = k.coat("#7A4C42", 0.8), darker = k.coat("#643B35", 0.8), pad = "#FFB3B0", rust = k.coat("#C4623A", 1);

  const rawr = m.spring(m.pose([[92, 0], [114, -0.45], [130, 1, "out"], [204, 1], [222, 0.1], [240, 0]]), 3.4, 0.42);
  const hold = m.window(134, 206, 12);
  const shy = m.pose([[222, 0], [246, 1], [318, 1], [344, 0]]);
  const sway = m.sum(m.wave(2, 2), m.gate(m.wave(12, 4.5), hold), m.scale(shy, 4));

  k.shadow(120);
  k.squash("rig", m.scale(rawr, 0.055));
  k.animate("rig", "rotation", sway);

  // Tail is a chain of rings; each one follows the ring before it.
  const swish = m.sum(m.wave(2, 1), m.gate(m.wave(12, 0.8), m.window(250, 320)), m.scale(rawr, -0.8));
  let ring = k.group("tail", "rig", 28, -20);
  const rings: Array<[number, number, number]> = [[18, 2, 34], [18, -3, 40], [13, -15, 43], [1, -20, 42], [-7, -17, 34]];
  rings.forEach(([x, y, w], i) => {
    ring = k.group(`ring${i}`, ring, x, y);
    k.part(`ringShape${i}`, ring, bun(w, w * 0.94), i === 4 ? dark : i % 2 ? cream : fur, {});
    k.animate(ring, "rotation", m.scale(m.spring(swish, 2.6 - i * 0.25, 0.4), 4 + i));
    for (const p of ["scaleX", "scaleY"] as const) if (i === 1) k.animate(ring, p, m.scale(rawr, 0.12));
  });

  const body = k.group("torso", "rig");
  k.squash(body, m.wave(4, 0.012));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const foot = k.group(`foot${side}`, "rig", s * 24, -9);
    k.part(`footShape${side}`, foot, bun(38, 24, { low: 0.3, bottom: 0.7 }), k.soft(dark, darker, 24), { edge: true });
    k.animate(foot, "rotation", m.sum(m.gate(m.wave(12, 7, s * 0.25), hold), m.scale(shy, s < 0 ? 10 : 0)));
  }
  k.part("body", body, bun(96, 92, { low: 0.35, bottom: 0.72 }), k.soft(fur, deep, 92), { y: -52 });
  k.mark("belly", body, bun(66, 70, { low: 0.3, bottom: 0.7 }), k.soft(dark, darker, 70), { y: -44 });

  const head = k.group("head", "rig", 0, -86);
  k.animate(head, "y", m.sum(m.wave(4, 1.3, -0.12), m.scale(rawr, -7)));
  k.animate(head, "rotation", m.sum(m.drag(sway, 0.8, 2.4, 0.3), m.pose([[0, 0], [30, 0], [44, -5], [66, -5], [80, 0], [226, 0], [248, 8], [316, 8], [340, 0]])));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 50, -64, { rotation: s * 30 });
    k.part(`earShape${side}`, ear, petal(48, 48, { belly: 0.48, tip: 0.5, base: 1 }), cream, { y: 12 });
    k.mark(`earInner${side}`, ear, petal(28, 30, { belly: 0.48, tip: 0.5, base: 0.9 }), dark, { y: 5 });
    k.animate(ear, "rotation", m.sum(m.scale(rawr, s * -10), m.scale(shy, s * 20), m.drag(sway, s * 1.4, 3, 0.2), m.pose(s < 0 ? [[40, 0], [46, -13, "out"], [56, 0]] : [[60, 0], [66, 13, "out"], [76, 0]])));
  }
  k.part("headShape", head, bun(148, 104, { low: 0.28, top: 0.6, bottom: 0.64 }), k.soft(fur, deep, 104, 0.75), { y: -28 });
  const face = k.group("face", head, 0, -20);
  k.animate(face, "x", m.sum(m.pose([[30, 0], [44, 5], [66, 5], [80, 0]]), m.scale(shy, -5)));
  k.animate(face, "y", m.sum(m.scale(rawr, -4), m.scale(shy, 4)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    k.mark(`tear${side}`, face, petal(20, 40, { belly: 0.5, tip: 0.7 }), rust, { x: s * 31, y: -6, rotation: s * 164 });
    k.mark(`cheekFur${side}`, face, bun(34, 36, { low: 0.1 }), cream, { x: s * 53, y: 8, rotation: s * -16 });
    k.mark(`brow${side}`, face, bun(23, 15), cream, { x: s * 28, y: -24, rotation: s * 18 });
  }
  k.mark("snout", face, bun(52, 36, { low: 0.15 }), cream, { y: 14 });
  k.eyes(face, { dx: 34, y: -2, w: 19, h: 23.5, blinks: [36, 72, 112, 226, 276, 352], happy: [[290, 322]], quick: true });
  k.muzzle(face, { y: 5, cheekDx: 52, cheekY: 15, w: 6.4, nose: "#54332F", noseW: 10.5, open: m.pose([[116, 0], [130, 1.15, "back"], [202, 1.1], [216, 0]]) });

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const arm = k.group(`arm${side}`, "rig", s * 40, -74);
    k.part(`armShape${side}`, arm, petal(33, 62, { belly: 0.68, tip: 0.95, base: 0.9 }), k.soft(dark, darker, 62), { rotation: s * 62, edge: true });
    const palm = k.group(`palm${side}`, arm, s * 40, -21, { rotation: s * 62 });
    k.mark(`pad${side}`, palm, bun(14, 11, { low: 0.2 }), pad, { y: 1 });
    for (const t of [-1, 0, 1]) k.mark(`bean${side}${t}`, palm, bun(5, 5.6), pad, { x: t * 6.6, y: -9 + Math.abs(t) * 2 });
    k.animate(arm, "rotation", m.sum(m.scale(rawr, s * -21), m.wave(4, s * 4, 0.1), m.gate(m.wave(31, 5, s * 0.25), hold), m.scale(shy, s * 14)));
    k.animate(arm, "y", m.sum(m.scale(rawr, -13), m.scale(shy, 6)));
    k.animate(arm, "x", m.scale(rawr, s * 14));
  }
  k.finish();
}
