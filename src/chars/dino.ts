// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Baby dinosaur with a tickly nose: every sneeze lets out a tiny flame.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#5CB87A", line: "#5C9A68", frames: 336 });
  const m = k.m;
  const skin = k.coat("#A9E0A0", 0.85), shade = k.coat("#82CB8B", 0.95), pale = k.coat("#F6FBD9", 0.45), spot = k.coat("#84CC8E", 0.95);
  const plate = "#FFC46B", plateLine = "#CC8E45";
  const inhale = m.pose([[126, 0], [146, 0.45], [154, 0.35], [180, 1], [186, 1], [191, 0, "in"]]);
  const blast = m.pose([[186, 0], [192, 1, "out"], [204, 0.55], [226, 0]]);

  k.shadow(150);
  k.squash("rig", m.sum(m.scale(inhale, 0.05), m.scale(blast, -0.09)));
  const tail = k.group("tail", "rig", 36, -18);
  k.part("tailShape", tail, [[-22, -30], [16, -26], [42, -38], [56, -66], [70, -68], [74, -34], [52, 4], [20, 17], [-22, 17]], k.soft(skin, shade, 80, 0.5), { smooth: true });
  k.animate(tail, "rotation", m.sum(m.wave(4, 3.5, 0.2), m.scale(blast, -13), m.scale(inhale, 5)));
  k.part("plateTail", tail, petal(21, 21, { belly: 0.3, tip: 0.28, base: 1 }), plate, { x: 42, y: -34, rotation: -24, outlineColor: plateLine });
  const body = k.group("torso", "rig", 4);
  k.squash(body, m.wave(4, 0.014));
  k.part("plateBack", body, petal(28, 27, { belly: 0.3, tip: 0.28, base: 1 }), plate, { x: 47, y: -66, rotation: 48, outlineColor: plateLine });
  k.part("body", body, bun(116, 92, { low: 0.4, bottom: 0.74 }), k.soft(skin, shade, 92), { y: -46 });
  k.mark("belly", body, bun(74, 74, { low: 0.3, bottom: 0.7 }), pale, { x: -9, y: -38 });
  for (const [side, x] of [["L", -40], ["R", 26]] as const) {
    k.part(`foot${side}`, body, bun(42, 23, { low: 0.3 }), k.soft(skin, shade, 23), { x, y: -10.5, edge: true });
    for (const t of [-1, 0, 1]) k.mark(`nail${side}${t}`, body, bun(6.5, 5), pale, { x: x - 3 + t * 9, y: -4 - (t ? 0 : 0.5) });
  }

  const head = k.group("head", "rig", -8, -72);
  k.animate(head, "rotation", m.sum(m.scale(inhale, 13), m.scale(blast, -15), m.pose([[0, 0], [18, 0], [32, -5], [70, -5], [86, 4], [116, 4], [128, 0], [244, 0], [258, 6], [306, 6], [324, 0]])));
  k.animate(head, "y", m.sum(m.wave(4, 1.3, -0.12), m.scale(inhale, -4), m.scale(blast, 6)));
  for (const [i, x, y, a, z] of [[0, -4, -106, -2, 0.85], [1, 31, -97, 24, 1], [2, 60, -72, 52, 0.95]]) {
    const p = k.group(`plate${i}`, head, x, y, { rotation: a });
    k.part(`plateShape${i}`, p, petal(34 * z, 33 * z, { belly: 0.3, tip: 0.28, base: 1 }), plate, { y: 6, outlineColor: plateLine });
    k.animate(p, "rotation", m.drag(m.sum(m.scale(inhale, 8), m.scale(blast, -10)), 1.2, 3.4 - i * 0.4, 0.22));
  }
  k.part("headShape", head, bun(156, 112, { low: 0.2, top: 0.6, bottom: 0.66 }), k.soft(skin, shade, 112, 0.6), { y: -52 });
  for (const [i, x, y, w] of [[0, 42, -86, 15], [1, 57, -70, 10], [2, 32, -98, 8]]) k.mark(`spot${i}`, head, bun(w, w * 0.8), spot, { x, y, rotation: 30 });
  const face = k.group("face", head, -14, -42);
  k.animate(face, "x", m.sum(m.scale(blast, -4), m.pose([[126, 0], [140, -2], [186, -2], [196, 0]])));
  k.mark("snout", face, bun(96, 46, { low: 0.15 }), pale, { y: 17 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`nostril${side}`, face, bun(4.6, 6), k.coat("#6FA873", 0.8), { x: s * 8, y: 5, rotation: s * 14 });
  k.eyes(face, { dx: 40, y: -5, w: 20, h: 25, lid: true, blinks: [26, 82, 236, 248, 316], happy: [[172, 206]] });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 56, 14, 26, 17, "#FF8FA0", 0.6);
  const smile = k.group("smile", face, 0, 19);
  k.mark("tooth", smile, petal(7, 7.5, { belly: 0.4, tip: 0.4, base: 1 }), "#FFFFFF", { x: 9, y: 2.5, rotation: 180, edge: "#7A4A50" });
  k.stroke("lips", smile, [[-15, 0], [-7, 5], [0, 6], [7, 5], [15, 0]], "#7A4A50", 2.3);
  k.animate(smile, "scaleX", m.sum(m.scale(inhale, -0.4), m.scale(blast, -0.3)));

  const fire = k.group("fire", head, -62, -18, { rotation: -98 });
  k.front(() => {
    k.part("flame", fire, petal(27, 38, { belly: 0.36, tip: 0.2, base: 0.8 }), k.soft("#FF8A4C", "#FFB24D", 38), { outlineColor: "#D9663A" });
    k.mark("flameCore", fire, petal(14, 21, { belly: 0.36, tip: 0.25, base: 0.8 }), "#FFF0A8", { y: -3 });
  });
  const puff = m.pose([[187, -0.95], [194, 0, "back"], [208, 0.05], [222, -0.95, "in"]]);
  k.animate(fire, "scaleX", m.sum(puff, m.gate(m.wave(42, 0.09), m.window(192, 214, 4)))); k.animate(fire, "scaleY", puff);
  k.toggle(fire, 0, [[187, 222]]);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const arm = k.group(`arm${side}`, "rig", -10 + s * 27, -58);
    k.part(`armShape${side}`, arm, petal(17, 27, { belly: 0.6, tip: 0.9, base: 0.9 }), skin, { rotation: s * -128, outline: false, edge: true });
    k.animate(arm, "rotation", m.sum(m.wave(4, 4, s * 0.1), m.scale(inhale, s * -32), m.scale(blast, s * 40), m.gate(m.wave(28, 6), m.window(256, 312))));
  }
  k.finish();
}
