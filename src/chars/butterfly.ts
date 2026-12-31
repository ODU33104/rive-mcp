// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Butterfly child with wings too big for it: flutters, winds up, and tumbles once right over.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#DE90BA", line: "#B76C97", frames: 324, size: 0.96 });
  const m = k.m;
  const wing = k.coat("#FFC1DD", 0.85), wingDeep = k.coat("#F493C0", 1), low = k.coat("#E3C8FF", 0.7), lowDeep = k.coat("#C5A0F2", 0.85), pale = k.coat("#FFF1F7", 0.35);
  const skin = k.coat("#FFF6EE", 0.2), skinShade = k.coat("#FFE0D8", 0.5), hair = k.coat("#A9688F", 0.75), hairDeep = k.coat("#935679", 0.8);
  const FROM = 158, TO = 204;

  const wind = m.pose([[126, 0], [152, 1], [FROM + 8, 0, "in"]]);
  const spin = m.window(FROM - 6, TO + 8, 14);
  const bob = m.sum(m.wave(3, 5), m.scale(wind, 9), m.pose([[FROM - 4, 0], [178, -9, "out"], [TO + 4, 3], [222, -3], [240, 0]]));
  const drift = m.sum(m.wave(1, 3.5), m.wave(2, 2, 0.3));

  k.shadow(92, bob);
  const fly = k.group("fly", "rig", 0, -92);
  k.animate(fly, "y", bob);
  k.animate(fly, "x", drift);
  k.animate(fly, "rotation", m.sum(m.wave(1, 4, 0.25), m.scale(wind, -16), m.pose([[TO - 10, 0], [TO + 6, 11, "out"], [TO + 22, -6], [TO + 38, 0]])));
  const flip = k.group("flip", fly);
  k.turn(flip, FROM, TO);

  // Resting beats are slow and wide; before the tumble they get quick, during it the wings stay half folded.
  const flap = m.sum(m.gate(m.wave(9, 1), m.sum(m.make(() => 1), m.scale(m.window(118, TO + 20, 14), -1))), m.gate(m.wave(27, 0.6), m.window(118, FROM + 2, 12)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const w = k.group(`wing${side}`, flip, s * 14, 6);
    const lower = k.group(`lower${side}`, w, s * 4, 12);
    k.part(`lowShape${side}`, lower, petal(62, 73, { belly: 0.62, tip: 0.9, base: 0.5 }), k.soft(lowDeep, low, 70, 0.1), { rotation: s * 122, edge: true });
    k.mark(`lowSpot${side}`, lower, bun(23, 26), pale, { x: s * 38, y: 24, rotation: s * 122, opacity: 0.85 });
    k.animate(lower, "rotation", m.scale(spin, s * 14));
    const top = k.group(`upper${side}`, w, s * 4, 0);
    k.part(`topShape${side}`, top, petal(86, 104, { belly: 0.66, tip: 0.95, base: 0.42 }), k.soft(wing, wingDeep, 104, 0.3), { rotation: s * 60, edge: true });
    for (const [i, x, y, z] of [[0, 62, -38, 28], [1, 80, -14, 15], [2, 44, -58, 12]]) k.mark(`spot${side}${i}`, top, bun(z, z * 0.92), pale, { x: s * x, y, opacity: 0.9 });
    k.animate(top, "rotation", m.scale(spin, s * 12));
    k.animate(w, "scaleX", m.sum(m.scale(flap, 0.13), m.make(() => -0.1), m.scale(spin, -0.12)));
    k.animate(w, "rotation", m.sum(m.scale(flap, s * -5), m.scale(wind, s * -8)));
  }

  const body = k.group("torso", flip, 0, 22);
  k.part("body", body, bun(40, 62, { low: -0.1, bottom: 0.5 }), k.soft(hair, hairDeep, 62), { y: 25 });
  for (const [i, y, w] of [[0, 30, 34], [1, 42, 27]]) k.stroke(`ring${i}`, body, [[-w / 2, y - 3], [0, y + 2], [w / 2, y - 3]], k.coat("#FFD1E4", 0.6), 4.5);
  k.animate(body, "rotation", m.sum(m.drag(drift, 5, 1.6, 0.3), m.scale(spin, 13), m.wave(3, 4, 0.3)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const a = k.group(`arm${side}`, flip, s * 15, 27);
    k.part(`armShape${side}`, a, petal(15, 23, { belly: 0.62, tip: 0.95, base: 0.9 }), skin, { rotation: s * 128, edge: true });
    k.animate(a, "rotation", m.sum(m.wave(3, 8, s * 0.1), m.scale(wind, s * 30), m.scale(spin, s * -62), m.pose([[TO + 8, 0], [TO + 18, s * -60, "back"], [268, s * -60], [286, 0]])));
  }

  const head = k.group("head", flip, 0, 20);
  k.animate(head, "rotation", m.sum(m.pose([[0, 0], [20, 0], [36, 6], [70, 6], [86, -5], [112, -5], [126, 0], [262, 0], [276, 5], [302, 5], [318, 0]])));
  k.animate(head, "y", m.wave(3, 1.4, -0.12));
  const reach = m.sum(bob, m.scale(spin, 9));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const a = k.group(`antenna${side}`, head, s * 17, -76);
    k.limb(`feeler${side}`, a, [[0, 8], [s * 3, -9], [s * 13, -21], [s * 23, -19]] as Pt[], hair, 4.6);
    k.part(`feelerTip${side}`, a, bun(14, 14), "#FFD97A", { x: s * 24, y: -17, outlineColor: "#CC9A48", edge: "#CC9A48" });
    k.animate(a, "rotation", m.sum(m.drag(reach, s * 2, 2.4, 0.18), m.wave(2, 4, s * 0.15)));
  }
  k.part("headShape", head, bun(117, 97, { low: 0.16, top: 0.6, bottom: 0.64 }), k.soft(skin, skinShade, 94, 0.6), { y: -36, edge: true });
  k.mark("cap", head, [[-55, -33], [-52, -56], [-34, -75], [0, -83], [34, -75], [52, -56], [55, -33], [47, -42], [34, -53], [14, -58], [0, -50], [-14, -58], [-34, -53], [-47, -42]], k.soft(hair, hairDeep, 50), { smooth: true });
  k.stroke("capShine", head, [[-32, -67], [-20, -73], [-8, -75]], "#FFFFFF", 4, { opacity: 0.35 });
  const face = k.group("face", head, 0, -26);
  k.animate(face, "x", m.pose([[0, 0], [18, 0], [32, 3], [70, 3], [84, -3], [112, -3], [126, 0]]));
  k.eyes(face, { dx: 26, y: 0, w: 17.5, h: 22.5, lid: true, blinks: [30, 80, 290], happy: [[FROM - 8, 262]] });
  k.muzzle(face, { y: 3, cheekDx: 38, cheekY: 13, blushW: 23, noseW: 0.1, w: 5.6, open: m.pose([[FROM - 4, 0], [FROM + 8, 1, "out"], [250, 1], [264, 0]]) });

  // Scale dust left behind by the tumble.
  for (const [i, x, y, r] of [[0, -96, -44, 9], [1, 98, -60, 11], [2, -78, -22, 7], [3, 76, -26, 8], [4, 0, -14, 8]]) {
    const f = 176 + i * 7, g = k.group(`dust${i}`, "rig", x, y);
    k.mark(`dustShape${i}`, g, bun(r, r), i % 2 ? "#FFD97A" : "#FFB3D3", { edge: i % 2 ? "#DDA94F" : "#DE86AF" });
    k.animate(g, "y", m.pose([[f, -10], [f + 46, 9], [f + 52, 9], [f + 54, -10]]));
    k.animate(g, "opacity", m.pose([[f, 0], [f + 7, 1], [f + 26, 1], [f + 44, 0]]));
  }
  k.finish();
}
