// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Little penguin that flaps with all its might, lifts off by a hair and lands bashful.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#4F7CC8", line: "#3D5488", frames: 348, size: 0.98 });
  const m = k.m;
  const coat = k.coat("#6F92D2", 0.95), shade = k.coat("#5474B8", 1), white = k.coat("#FFFDFA", 0.15), snow = k.coat("#E3ECFA", 0.4);
  const orange = "#FFB257", orangeLine = "#C77F38", muff = "#FF9FB0", muffLine = "#CE6F85";
  const effort = m.window(140, 222, 16);
  const air = m.sum(m.pose([[158, 0], [176, -11, "out"], [204, -13], [214, 0, "in"]]), m.gate(m.wave(29, 2), m.window(166, 206, 8)));
  const land = m.pose([[134, 0], [150, -0.07], [164, 0.07], [204, 0.06], [214, 0.03], [221, -0.13, "out"], [234, 0.04], [246, 0]]);
  const step = m.gate(m.wave(12, 1), m.sum(m.window(14, 116, 12)));
  const shy = m.pose([[226, 0], [246, 1], [318, 1], [336, 0]]);

  k.shadow(118, air);
  k.animate("jump", "y", air);
  k.squash("rig", land);
  k.animate("rig", "rotation", m.sum(m.scale(step, 5), m.scale(shy, 4)));
  const body = k.group("torso", "rig");
  k.squash(body, m.wave(4, 0.01));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const f = k.group(`foot${side}`, "rig", s * 28, -5);
    k.part(`footShape${side}`, f, bun(40, 17, { low: 0.3 }), orange, { edge: orangeLine, outlineColor: orangeLine });
    k.animate(f, "rotation", m.sum(m.scale(step, s * -7), m.gate(m.wave(29, 16, s * 0.25), m.window(160, 212, 6)), m.scale(shy, s > 0 ? -14 : 0)));
  }
  k.part("body", body, bun(148, 158, { low: 0.3, top: 0.66, bottom: 0.72 }), k.soft(coat, shade, 158), { y: -82 });
  k.mark("belly", body, bun(112, 92, { low: 0.25, bottom: 0.72 }), k.soft(white, snow, 92, 0.6), { y: -51 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`mask${side}`, body, bun(68, 68), white, { x: s * 28, y: -98 });
  k.mark("bridge", body, bun(80, 60), white, { y: -80 });

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const w = k.group(`wing${side}`, body, s * 62, -88);
    k.part(`wingShape${side}`, w, petal(34, 62, { belly: 0.5, tip: 0.8, base: 1 }), k.soft(shade, coat, 62, 0.2), { rotation: s * 146, edge: true });
    k.animate(w, "rotation", m.sum(m.scale(step, 7), m.wave(4, 2.5, s * 0.1), m.scale(effort, s * -42), m.gate(m.wave(29, 34, s < 0 ? 0 : 0.5), effort), m.scale(shy, s * 26)));
  }
  const tuft = k.group("tuft", body, 0, -164);
  for (const [i, a] of [[0, -34], [1, 26], [2, -4]]) k.part(`tuft${i}`, tuft, petal(11, i === 2 ? 23 : 18, { tip: 0.4 }), coat, { rotation: a, y: 3 });
  k.animate(tuft, "rotation", m.sum(m.drag(air, 1.6, 3, 0.2), m.drag(step, -7, 3, 0.25)));
  k.stroke("muffBand", body, [[-70, -112], [-52, -142], [0, -161], [52, -142], [70, -112]], muffLine, 9.5);
  k.stroke("muffBandTop", body, [[-70, -112], [-52, -142], [0, -161], [52, -142], [70, -112]], "#FFC3CE", 6);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`muff${side}`, body, bun(30, 36), k.soft("#FFB6C3", muff, 36), { x: s * 73, y: -104, edge: muffLine, outlineColor: muffLine });

  const face = k.group("face", body, 0, -98);
  k.animate(face, "x", m.sum(m.scale(step, 1.5), m.scale(shy, -8)));
  k.animate(face, "y", m.sum(m.scale(effort, -4), m.scale(shy, 4)));
  k.eyes(face, { dx: 30, y: 0, w: 19, h: 24, blinks: [64, 124, 262, 280], happy: [[168, 214]] });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 47, 17, 28, 18, "#FF8FA0", 0.6);
  const blush = k.group("blush", face);
  k.haze("blushMore", blush, 0, 14, 108, 24, "#FF7F95", 0.5, 0.5);
  k.animate(blush, "opacity", shy);
  const beak = k.group("beak", face, 0, 10);
  k.mark("beakLow", beak, bun(12, 9), "#F0934A", { y: 4, edge: orangeLine });
  k.mark("beakTop", beak, bun(21, 11, { low: 0.2 }), orange, { edge: orangeLine });
  k.animate("beakLow", "y", m.pose([[150, 0], [160, 3.4], [208, 3.4], [218, 0]]));
  k.finish();
}
