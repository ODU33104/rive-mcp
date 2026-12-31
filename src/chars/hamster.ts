// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Greedy hamster: nibbles a sunflower seed into bulging cheeks, chews, gulps, finds another one.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#F2A65A", line: "#B27550", frames: 336, size: 1.2 });
  const m = k.m;
  const fur = k.coat("#FFCB8C", 0.75), furShade = k.coat("#F7B06C", 0.9), white = k.coat("#FFFBF3", 0.12), cream = k.coat("#FCE3C8", 0.4), stripe = k.coat("#E79A5B", 0.95);

  const bites = m.sum(m.window(10, 50, 6), m.window(62, 98, 6), m.window(110, 140, 6));
  const nibble = m.gate(m.wave(42, 1), bites);
  const chew = m.gate(m.wave(14, 1), m.window(148, 232, 12));
  const full = m.pose([[0, 0], [10, 0], [50, 0.3], [62, 0.3], [98, 0.62], [110, 0.62], [142, 1], [232, 1], [244, 0, "in"]]);
  const gulp = m.pose([[228, 0], [240, 0.05], [249, -0.07], [262, 0.02], [274, 0]]);

  k.shadow(132);
  k.squash("rig", m.sum(gulp, m.scale(chew, 0.008)));
  const body = k.group("torso", "rig");
  k.part("tail", body, bun(15, 13), fur, { x: 56, y: -13 });
  k.part("body", body, bun(118, 88, { low: 0.4, bottom: 0.74 }), k.soft(fur, furShade, 88, 0.5), { y: -44 });
  k.mark("belly", body, bun(74, 62, { low: 0.2, bottom: 0.7 }), white, { y: -33 });
  k.squash(body, m.wave(5, 0.011));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`foot${side}`, body, bun(27, 14, { low: 0.2 }), k.soft("#FFC4B8", "#F5A79C", 14), { x: s * 25, y: -5.5, edge: true });

  const head = k.group("head", "rig", 0, -50);
  k.animate(head, "y", m.sum(m.wave(5, 1.1, -0.12), m.scale(nibble, 0.7), m.scale(gulp, -45)));
  k.animate(head, "rotation", m.sum(m.scale(chew, 1.5), m.pose([[0, 0], [54, 0], [62, 3], [102, 3], [112, -3], [142, -3], [156, 0], [262, 0], [280, -5], [304, -5], [324, 0]])));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 45, -76, { rotation: s * 26 });
    k.part(`earShape${side}`, ear, bun(35, 35), fur, { y: -8 });
    k.mark(`earInner${side}`, ear, bun(20, 20), "#FFA79E", { y: -7 });
    k.animate(ear, "rotation", m.sum(m.drag(m.scale(gulp, 60), s * 3, 3, 0.25), m.pose(s < 0 ? [[54, 0], [59, -13, "out"], [68, 0], [266, 0], [274, 10], [306, 10], [320, 0]] : [[104, 0], [109, 13, "out"], [118, 0], [268, 0], [276, -10], [306, -10], [320, 0]])));
  }
  k.part("headShape", head, bun(134, 96, { low: 0.2, top: 0.64, bottom: 0.62 }), fur, { y: -45 });
  // Pouches are part of the silhouette, so the outline swells with them.
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const pouch = k.group(`pouch${side}`, head, s * 38, -22);
    k.part(`pouchShape${side}`, pouch, bun(62, 54, { low: 0.1 }), k.soft(white, cream, 54, 0.5), { x: s * 4 });
    const grow = m.spring(full, 3.2, 0.3);
    k.animate(pouch, "scaleX", m.sum(m.scale(grow, 0.3), m.scale(chew, s * 0.06)));
    k.animate(pouch, "scaleY", m.sum(m.scale(grow, 0.2), m.scale(chew, s * -0.05)));
  }
  k.mark("blaze", head, bun(84, 58, { low: 0.3, top: 0.3, bottom: 0.7 }), white, { y: -28 });
  k.stroke("stripeMid", head, [[0, -87], [0, -80], [0, -74]], stripe, 6);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.stroke(`stripe${side}`, head, [[s * 13, -85], [s * 12, -81], [s * 11, -77]], stripe, 5);

  const face = k.group("face", head, 0, -38);
  k.animate(face, "y", m.sum(m.pose([[0, 0], [146, 0], [160, -2.5], [226, -2.5], [246, 2], [262, 0]]), m.scale(chew, 0.6)));
  k.eyes(face, { dx: 32, y: -3, blinks: [56, 104, 312], happy: [[150, 238]] });
  const mouth = k.muzzle(face, { y: 3, cheekDx: 48, cheekY: 12, w: 5.6 });
  k.animate(mouth, "scaleX", m.sum(m.scale(nibble, 0.12), m.scale(chew, 0.14)));
  k.animate(mouth, "y", m.scale(nibble, 0.9));

  // Hands dip under the tummy between seeds; the next seed appears while they are down.
  const dip = m.pose([[246, 0], [264, 1], [274, 1], [290, 0, "back"]]);
  const hands = k.group("hands", "rig", 0, -51);
  k.animate(hands, "y", m.sum(m.scale(nibble, -0.9), m.scale(dip, 19), m.pose([[142, 0], [156, 5], [232, 5], [246, 0]]), m.wave(5, 0.7, -0.2)));
  const seed = k.group("seed", hands, 0, 6);
  k.part("seedShape", seed, petal(21, 32, { belly: 0.36, tip: 0.18, base: 0.75 }), k.soft("#6E5A60", "#54434B", 32), { outline: false, edge: "#453640" });
  for (const x of [-4.6, 0, 4.6]) k.stroke(`seedStripe${x}`, seed, [[x * 0.45, x ? -23 : -26], [x * 1.05, -13], [x * 0.7, -4]], "#FFF1D6", 2);
  const left = m.pose([[0, 0], [12, 0], [50, -0.28], [62, -0.28], [98, -0.58], [110, -0.58], [134, -0.85], [266, -0.9], [282, 0, "back"]]);
  k.animate(seed, "scaleX", left);
  k.animate(seed, "scaleY", left);
  k.toggle(seed, 1, [[92, 267]]);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const hand = k.group(`hand${side}`, hands, s * 14, 0, { rotation: s * -30 });
    k.part(`handShape${side}`, hand, bun(17, 19, { low: 0.2 }), k.soft("#FFD0C4", "#F5A79C", 19), { outline: false, edge: true });
    k.animate(hand, "x", m.sum(m.scale(left, s * 5), m.scale(chew, 0.8)));
  }
  k.finish();
}
