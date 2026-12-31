// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Shy hedgehog carrying an apple. Startles, pulls its quills down over its eyes, peeks out from one side, then smiles.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, spikes } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#B9855A", line: "#7D5146", frames: 348 });
  const m = k.m;
  const quill = k.coat("#B07B66", 0.8), quillDeep = k.coat("#93614F", 0.85), quillLight = k.coat("#D2A088", 0.7);
  const skin = k.coat("#FFEBD3", 0.3), shade = k.coat("#F6CFAE", 0.55);

  const start = m.hop(100, 9, 13);
  const scared = m.pose([[104, 0], [116, 1, "out"], [222, 1], [244, 0]]);
  const squash = m.sum(start.squash, m.scale(scared, -0.055), m.gate(m.wave(58, 0.006), scared));
  const sway = m.pose([[0, 0], [30, 2.6], [66, -2.6], [96, 0], [250, 0], [272, 4], [296, -4], [322, 2], [340, 0]]);

  k.shadow(150, start.y);
  k.animate("jump", "y", start.y);
  k.squash("rig", squash);
  k.animate("rig", "rotation", m.scale(sway, 0.55));

  // The coat is two rings of quills; they fan out separately when it bristles.
  const coat = k.group("coat", "rig", 0, -80);
  k.part("quillsBack", coat, spikes(100, 92, 15, 0.2, 126, 414, { sweep: 9, uneven: 0.05 }), quillDeep);
  const inner = k.group("coatInner", coat);
  k.mark("quillsMid", inner, spikes(84, 77, 13, 0.18, 132, 408, { round: 5, sweep: 9 }), quill);
  const bristle = m.spring(m.pose([[98, 0], [108, 0.085, "out"], [150, 0.045], [222, 0.03], [246, 0]]), 4, 0.25);
  for (const p of ["scaleX", "scaleY"] as const) { k.animate(coat, p, m.sum(bristle, m.wave(4, 0.008, -0.1))); k.animate(inner, p, m.sum(m.scale(bristle, -0.4), m.wave(4, 0.01, -0.22))); }

  const body = k.group("torso", "rig");
  k.part("body", body, bun(104, 72, { low: 0.4, bottom: 0.72 }), k.soft(skin, shade, 72, 0.4), { y: -36 });
  k.squash(body, m.wave(4, 0.012));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`foot${side}`, body, bun(30, 17, { low: 0.2 }), k.soft(skin, shade, 17), { x: s * 25, y: -7.5, edge: true });

  const head = k.group("head", "rig", 0, -38);
  k.animate(head, "y", m.sum(m.wave(4, 1.2, -0.12), m.scale(scared, 3)));
  k.animate(head, "rotation", m.sum(sway, m.pose([[170, 0], [188, 5], [218, 5], [236, 0]])));
  k.part("headShape", head, bun(134, 98, { low: 0.22, top: 0.62, bottom: 0.66 }), k.soft(skin, shade, 98, 0.6), { y: -44, outline: false });
  const hide = m.pose([[104, 0], [118, 1, "back"], [226, 1], [246, 0]]);
  const peek = m.pose([[168, 0], [186, 1, "back"], [216, 1], [230, 0]]);

  const face = k.group("face", head, 0, -34);
  k.animate(face, "x", m.scale(sway, 1.3));
  k.animate(face, "y", m.scale(scared, 2));
  k.eyes(face, { dx: 31, y: -2, w: 16, h: 20, blinks: [44, 204, 326], happy: [[246, 296]] });
  k.muzzle(face, { y: 5, cheekDx: 47, cheekY: 13, nose: "#5B3A3C", noseW: 11, w: 5.4, open: m.pose([[242, 0], [252, 0.8, "out"], [298, 0.8], [308, 0]]) });
  k.mark("noseLight", "mouth", bun(3.4, 2.2), "#FFFFFF", { x: -1.8, y: -1.8, opacity: 0.85 });

  // The fringe blends into the coat above (same color); only its tips move, so nothing opens up behind it.
  const teeth: Array<[number, number, number]> = [[60, -40, 5], [50, -56, 2], [39, -49, 6], [27, -69, 2], [13, -57, 6], [0, -74, 2]];
  const rim = [...teeth, ...teeth.slice(0, -1).reverse().map(([x, y, r]): [number, number, number] => [-x, y, r])];
  k.mark("fringe", head, [...[[-67, -42], [-59, -76], [-32, -99], [32, -99], [59, -76], [67, -42]].map(([x, y]) => ({ x, y, radius: 22 })), ...rim.map(([x, y, radius]) => ({ x, y, radius }))], quill);
  for (const [i, [x, y]] of ([[-19, -86], [23, -85]] as const).entries()) k.stroke(`quill${i}`, head, [[0, -4.5], [0, 4.5]], quillLight, 3.2, { x, y, rotation: x * 0.8 });
  rim.forEach(([x, y], i) => {
    const low = (Math.abs(x) < 20 ? -33 : -19) + (y + 57) * 0.55, side = Math.max(0, Math.min(1, (x + 4) / 24));
    const late = m.pose([[104, 0], [116 + (i % 3) * 2, 1, "back"], [226 + (i % 4), 1], [244 + (i % 3) * 3, 0, "back"]]);
    k.bend("fringe", 6 + i, "y", m.make((f) => (low - y) * late[f] * (1 - peek[f] * side)));
    if (Math.abs(x) === 60) k.bend("fringe", 6 + i, "x", m.make((f) => Math.sign(x) * 9 * late[f] * (1 - peek[f] * side)));
  });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 49, -78, { rotation: s * 32 });
    k.part(`earShape${side}`, ear, bun(27, 27), skin, { y: -5, outline: false, edge: true });
    k.mark(`earInner${side}`, ear, bun(14, 14), "#F7A79C", { y: -3.5 });
    k.animate(ear, "rotation", m.sum(m.drag(sway, s * 1.1, 3, 0.3), m.scale(scared, s * 18), m.pose(s < 0 ? [[52, 0], [57, -11, "out"], [66, 0]] : [[292, 0], [297, 11, "out"], [306, 0]])));
  }

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const paw = k.group(`paw${side}`, "rig", s * 16, -31, { rotation: s * -18 });
    k.part(`pawShape${side}`, paw, bun(22, 24, { low: 0.25 }), k.soft(skin, shade, 24), { outline: false, edge: true });
    k.animate(paw, "x", m.scale(hide, s * -4));
    k.animate(paw, "y", m.sum(m.scale(hide, -8), m.wave(4, 0.8, s * 0.07 - 0.2)));
    k.animate(paw, "rotation", m.scale(hide, s * 12));
  }

  const apple = k.group("apple", "rig", 14, -161, { rotation: 10 });
  k.front(() => {
    k.part("appleLeaf", apple, petal(11, 19), "#8CC67A", { x: 1, y: -25, rotation: 58, outlineColor: "#5C9158" });
    k.stroke("appleStem", apple, [[0, -22], [1, -27], [3, -31]], "#7D5146", 3);
    k.part("appleShape", apple, bun(35, 30, { low: -0.12, top: 0.72, bottom: 0.6 }), k.soft("#FF7D73", "#E9565C", 30, 0.3), { y: -11, outlineColor: "#B5444C" });
  });
  k.mark("appleLight", apple, bun(6, 8.5), "#FFFFFF", { x: -9.5, y: -15, rotation: 25, opacity: 0.6 });
  k.animate(apple, "rotation", m.sum(m.drag(sway, -3.2, 1.7, 0.18), m.spring(m.pose([[99, 0], [105, 16, "out"], [114, 0]]), 2.2, 0.16)));
  k.animate(apple, "y", m.sum(m.pose([[100, 0], [111, -13, "out"], [122, 0, "in"]]), m.wave(4, 1, -0.15)));
  k.finish();
}
