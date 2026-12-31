// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Dreamy jellyfish: puffs along with its bell, then shuts its eyes and slowly lights up from the inside.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, type Pt } from "./kit.js";

const star = (r: number): Pt[] => Array.from({ length: 8 }, (_, i): Pt => { const a = (i * Math.PI) / 4, q = i % 2 ? r * 0.36 : r; return { x: Math.sin(a) * q, y: -Math.cos(a) * q, radius: i % 2 ? 1 : 0.8 }; });

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#A78BDE", line: "#9279C9", frames: 348, size: 0.9 });
  const m = k.m;
  const jelly = k.coat("#DCCBFF", 0.8), shade = k.coat("#B79BF0", 0.95), frill = k.coat("#F0E6FF", 0.5), arm = k.coat("#C9B2F8", 0.9), armDeep = k.coat("#AD90EA", 1), spot = k.coat("#EFE6FF", 0.45);
  const light = "#FFD766";

  // Quick squeeze, slow release; three puffs per loop, the last one held back by the glow.
  const puff = m.pose([[8, 0], [22, 1, "out"], [66, 0], [82, 0], [96, 1, "out"], [140, 0], [282, 0], [298, 1.1, "out"], [342, 0]]);
  const shine = m.pose([[148, 0], [204, 1], [250, 1], [290, 0]]);
  const throb = m.gate(m.wave(12, 1), m.window(196, 262, 16));
  const lift = m.spring(m.scale(puff, -13), 1.3, 0.75);
  const rise = m.sum(lift, m.pose([[140, 0], [164, 5], [214, -7], [262, -7], [288, 0]]));

  k.shadow(92, rise);
  k.haze("aura", "rig", 0, -116, 244, 226, light, 0.95, 0.5);
  k.animate("aura", "opacity", m.sum(m.scale(shine, 0.86), m.scale(throb, 0.12)));
  const swim = k.group("swim", "rig", 0, -92);
  k.animate(swim, "y", rise);
  k.animate(swim, "x", m.wave(1, 4));
  k.animate(swim, "rotation", m.sum(m.wave(1, 4, 0.2), m.wave(2, 1.6)));

  // Chubby tentacles; every joint reads the puff a little later than the one above, so the wave runs down.
  const late = (s: number[], d: number): number[] => m.make((f) => s[(f - d + m.n * 2) % m.n]);
  const legs: Array<[string, Pt[], number, string]> = [
    ["A", [[-50, 8], [-60, 32], [-70, 50], [-85, 54]], 19, armDeep], ["B", [[50, 8], [60, 32], [70, 50], [85, 54]], 19, armDeep],
    ["C", [[-25, 8], [-29, 36], [-25, 56], [-34, 72]], 21, arm], ["D", [[25, 8], [29, 36], [25, 56], [34, 72]], 21, arm], ["E", [[0, 8], [-3, 34], [3, 54], [0, 70]], 20, armDeep],
  ];
  for (const [i, [n, pts, w, c]] of legs.entries()) {
    const s = Math.sign((pts[3] as [number, number])[0]);
    k.limb(`leg${n}`, swim, pts, c, w);
    for (const j of [2, 3]) k.bend(`leg${n}`, j, "x", m.sum(m.wave(3, 1.6 * j, i * 0.17 - j * 0.13), m.scale(late(puff, j * 7), -s * 3.8 * j)));
  }

  const bell = k.group("bell", swim, 0, 12);
  k.animate(bell, "scaleX", m.sum(m.scale(puff, -0.075), m.wave(6, 0.008), m.scale(shine, 0.035)));
  k.animate(bell, "scaleY", m.sum(m.scale(puff, 0.085), m.scale(shine, 0.02)));
  for (let i = -2; i <= 2; i++) {
    const f = k.group(`frill${i + 2}`, bell, i * 34.5, -4 - Math.abs(i) * 2.5);
    k.part(`frillShape${i + 2}`, f, bun(40, 31, { low: 0.2 }), k.soft(frill, jelly, 31, 0.5), { edge: true });
    if (Math.abs(i) < 2) k.animate(f, "scaleY", m.scale(late(puff, 5 + Math.abs(i) * 3), 0.14));
  }
  k.part("bellShape", bell, bun(190, 128, { low: 0.42, top: 0.66, bottom: 0.84, side: 0.6 }), k.soft(jelly, shade, 128, 0.35), { y: -66 });
  k.mark("lit", bell, bun(190, 128, { low: 0.42, top: 0.66, bottom: 0.84, side: 0.6 }), k.soft("#FFF3FB", "#FFB3E0", 128, 0.35), { y: -66, opacity: 0 });
  k.animate("lit", "opacity", m.sum(m.scale(shine, 0.86), m.scale(throb, 0.12)));
  for (const [i, x, y, w] of [[0, 34, -112, 17], [1, 55, -95, 11], [2, 16, -118, 8]]) k.mark(`spot${i}`, bell, bun(w, w * 0.8), spot, { x, y, rotation: 30 });
  k.stroke("shine", bell, [[-66, -78], [-56, -98], [-38, -111]], "#FFFFFF", 7, { opacity: 0.85 });

  const face = k.group("face", bell, 0, -45);
  k.animate(face, "x", m.pose([[0, 0], [28, 0], [42, 5], [76, 5], [92, -5], [122, -5], [138, 0]]));
  k.animate(face, "y", m.sum(m.scale(late(puff, 4), -4), m.scale(shine, -2)));
  k.eyes(face, { dx: 36, y: 0, w: 20, h: 25.5, color: "#3A2E5C", lid: true, blinks: [36, 312], happy: [[162, 278]] });
  k.muzzle(face, { y: 6, cheekDx: 54, cheekY: 16, blushW: 29, noseW: 0.1, w: 6.5, lip: "#62488C", open: m.pose([[196, 0], [212, 0.7, "out"], [256, 0.7], [270, 0]]) });

  // Sparks drift up while it glows.
  for (const [i, x, y, f, r] of [[0, -98, -150, 186, 11], [1, 100, -132, 202, 13], [2, 84, -190, 222, 9]]) {
    const g = k.group(`spark${i}`, "rig", x, y);
    k.mark(`sparkShape${i}`, g, star(r), "#FFD76E", { edge: "#E2A94A" });
    k.animate(g, "y", m.pose([[f, 6], [f + 50, -8], [f + 60, -8], [f + 62, 6]]));
    k.animate(g, "opacity", m.pose([[f, 0], [f + 10, 1], [f + 30, 1], [f + 48, 0]]));
    for (const p of ["scaleX", "scaleY"] as const) k.animate(g, p, m.pose([[f, -0.6], [f + 16, 0.1, "back"], [f + 30, 0], [f + 48, -0.5]]));
  }
  k.finish();
}
