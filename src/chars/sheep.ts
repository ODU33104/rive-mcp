// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Lazy sheep: lies down, breathes in, and its wool swells puff by puff until it goes "poof".
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#E3B7A0", line: "#B58A7C", frames: 372, size: 0.97 });
  const m = k.m;
  const wool = k.coat("#FFF9F0", 0.3), shade = k.coat("#F6E2D6", 0.6), curlLine = k.coat("#E6C6B6", 0.8), skin = k.coat("#F3C9B2", 0.8), skinDeep = k.coat("#E8B39B", 0.9), hoof = k.coat("#A87F78", 0.7);

  const grow = m.pose([[104, 0], [120, -0.25], [146, 0.4, "out"], [156, 0.34], [186, 1, "out"], [226, 1.06], [236, 1.14], [246, -0.22, "out"], [264, 0.06], [280, 0]]);
  const poof = m.pose([[236, 0], [246, -0.07, "out"], [260, 0.03], [274, 0]]);

  k.shadow(196);
  k.squash("rig", poof);
  const fleece = k.group("fleece", "rig", 14, -30);
  k.squash(fleece, m.wave(3, 0.014));
  // Back to front; the centre puff hides the joints, and each one swells a little after its neighbour.
  const puffs: Array<[number, number, number]> = [[77, -6, 48], [68, -48, 58], [36, -82, 62], [-8, -92, 64], [-50, -72, 60], [-72, -32, 52], [46, 8, 54], [2, 10, 50]];
  puffs.forEach(([x, y, d], i) => {
    const g = k.group(`puff${i}`, fleece, x, y);
    k.part(`puffShape${i}`, g, bun(d, d), y > 0 ? k.soft(wool, shade, d, 0.6) : wool, {});
    const own = m.spring(grow, 3.4 - (i % 3) * 0.5, 0.34), len = Math.hypot(x, y) || 1;
    for (const p of ["scaleX", "scaleY"] as const) k.animate(g, p, m.scale(own, 0.18));
    if (y < -40) k.animate(g, "y", m.scale(own, (y / len) * 15));
  });
  const core = k.group("core", fleece, -2, -34);
  k.mark("coreShape", core, bun(150, 108), wool);
  for (const p of ["scaleX", "scaleY"] as const) k.animate(core, p, m.scale(grow, 0.12));
  for (const [i, x, y, r] of [[0, 44, -20, 0], [1, 62, 4, 30], [2, 22, -40, -20], [3, 40, 14, 10]]) k.stroke(`curl${i}`, core, [[-7, 2], [-3, -5], [5, -4], [6, 3], [0, 4]], curlLine, 2.4, { x, y, rotation: r });
  for (const [i, x] of [[0, -58], [1, -26]]) {
    k.part(`hoof${i}`, "rig", bun(32, 17, { low: 0.1 }), k.soft(skin, skinDeep, 17), { x, y: -8, edge: true });
    k.mark(`toe${i}`, "rig", bun(12, 14), hoof, { x: x - 11, y: -8 });
  }

  const head = k.group("head", "rig", -34, -40);
  k.animate(head, "y", m.sum(m.wave(3, 1.6, -0.12), m.scale(grow, -9)));
  k.animate(head, "rotation", m.sum(m.wave(1, 2.5), m.pose([[0, 0], [30, 0], [50, -5], [84, -5], [102, 0], [250, 0], [268, 5], [310, 5], [336, 0]])));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 46, -28, { rotation: s * 116 });
    k.part(`earShape${side}`, ear, petal(28, 39, { belly: 0.56, tip: 0.6, base: 0.8 }), k.soft(skin, skinDeep, 42), { outline: s < 0, edge: true });
    k.mark(`earInner${side}`, ear, petal(14, 27, { belly: 0.56, tip: 0.6 }), "#FFB3B5", { y: -7 });
    k.animate(ear, "rotation", m.sum(m.drag(grow, s * -16, 2.6, 0.2), m.wave(3, s * 4, s * 0.1), m.scale(grow, s * -10), m.pose(s < 0 ? [[56, 0], [62, 20, "out"], [74, 0]] : [[300, 0], [306, -20, "out"], [318, 0]])));
  }
  k.part("headShape", head, bun(108, 86, { low: 0.22, top: 0.62, bottom: 0.68 }), k.soft(skin, skinDeep, 86, 0.7), { y: -14, edge: true });
  const face = k.group("face", head, 0, -8);
  k.animate(face, "x", m.pose([[30, 0], [50, 4], [84, 4], [102, 0]]));
  k.eyes(face, { dx: 30, y: -2, w: 17.5, h: 21.5, blinks: [40, 92, 258, 340], sleep: [[122, 176]], happy: [[268, 326]], quick: true });
  k.muzzle(face, { y: 5, cheekDx: 41, cheekY: 13, w: 5.8, blushW: 23, nose: "#C9797C", noseW: 8.5, open: m.pose([[236, 0], [243, 0.9, "out"], [258, 0.7], [268, 0]]) });
  const bangs = k.group("bangs", head, 0, -48);
  k.front(() => { for (const [i, x, y, d] of [[0, -28, 2, 34], [1, 29, 2, 34], [2, 0, -5, 42]]) k.part(`bang${i}`, bangs, bun(d, d * 0.9), wool, { x, y }); });
  k.mark("bangFill", bangs, bun(66, 24), wool);
  for (const p of ["scaleX", "scaleY"] as const) k.animate(bangs, p, m.scale(m.spring(grow, 3, 0.3), 0.14));

  // Bits of fluff thrown off by the poof.
  for (const [i, x, y, dx, dy] of [[0, -66, -122, -20, -26], [1, 26, -140, 8, -30], [2, 84, -116, 12, -28]]) {
    const f = k.group(`fluff${i}`, "rig", x, y, { opacity: 0 });
    k.mark(`fluffShape${i}`, f, [[-9, 2], [-7, -4], [-1, -7], [6, -5], [9, 1], [5, 6], [-4, 6]], wool, { smooth: true, edge: k.line });
    k.animate(f, "opacity", m.pose([[236 + i * 3, 0], [242 + i * 3, 1], [272, 1], [298, 0]]));
    k.animate(f, "x", m.pose([[238, 0], [262, dx, "out"], [300, dx * 0.6], [340, 0]]));
    k.animate(f, "y", m.pose([[238, 0], [262, dy, "out"], [300, dy * 0.45], [340, 0]]));
  }
  k.finish();
}
