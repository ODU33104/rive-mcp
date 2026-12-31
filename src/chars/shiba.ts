// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Shiba whose tail works too well: it whirls like a rotor, the rump lifts off, then plops back down.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#E8A35C", line: "#A9683C", frames: 336, size: 1.03 });
  const m = k.m;
  const fur = k.coat("#F6B56F", 0.9), deep = k.coat("#E99A55", 1), white = k.coat("#FFF9F0", 0.15), cream = k.coat("#FCE6CC", 0.4);

  // Rotor seen from the side: the blade swings through the viewer, so its width follows a cosine.
  const SPINS = 9;
  const angle = m.pose([[0, 0], [128, 0], [150, 0.08, "in"], [224, 0.93, "io"], [243, 1, "out"], [335, 1]]);
  const cos = angle.map((v) => Math.cos(v * SPINS * 2 * Math.PI));
  const from = cos.findIndex((v) => v < 0), to = cos.length - [...cos].reverse().findIndex((v) => v < 0);
  const fast = m.window(140, 246, 26);
  const lift = m.spring(m.pose([[138, 0], [152, 0.12], [196, -1], [226, -1.08], [240, 0, "in"]]), 3.4, 0.42);
  const up = m.pose([[178, 0], [200, -6], [228, -7], [238, 0, "in"]]);
  const land = m.pose([[126, 0], [142, -0.05], [160, 0.02], [228, 0.02], [238, 0], [246, -0.1, "out"], [258, 0.035], [272, 0]]);

  k.shadow(150, up);
  k.animate("jump", "y", up);
  k.squash("rig", land);
  const rump = k.group("rump", "rig", -22, -16);
  k.animate(rump, "rotation", m.scale(lift, 15));
  const body = k.group("torso", rump, 22, 16);
  k.squash(body, m.wave(4, 0.012));

  const tail = k.group("tail", body, 62, -80);
  k.animate(tail, "rotation", m.sum(m.gate(m.wave(28, 9), m.sum(m.window(30, 66, 8), m.window(82, 116, 8), m.window(284, 326, 8))), m.scale(lift, -13)));
  const curl = k.group("curl", tail);
  k.part("curlShape", curl, bun(56, 54, { low: 0.1 }), k.soft(fur, deep, 54), { x: 6, y: -19 });
  k.mark("curlTip", curl, bun(33, 31), white, { x: 2, y: -15 });
  k.stroke("curlLine", curl, [[28, -5], [20, -33], [-6, -34], [-11, -13], [3, -6]], k.line, 2.2);
  const blade = k.group("blade", tail, 0, -8);
  k.part("bladeShape", blade, petal(33, 58, { belly: 0.66, tip: 0.6, base: 0.7 }), fur, { rotation: 80, y: -4 });
  k.mark("bladeTip", blade, petal(22, 25, { belly: 0.55, tip: 0.8, base: 0.9 }), white, { x: 29, y: -9, rotation: 80 });
  k.part("hub", tail, bun(30, 34), fur, { y: -2 });
  // Hurries through edge-on, where a true cosine would leave the dog without a tail for several frames.
  const spin = cos.map((v) => (v * 1.058) / Math.sqrt(v * v + 0.12) - 1);
  k.animate(curl, "scaleX", spin);
  k.animate(blade, "scaleX", spin);
  k.toggle(curl, 1, [[from, to]]);
  k.toggle(blade, 0, [[from, to]]);
  k.toggle("bladeShapeOutline", 0, [[from, to]]);
  k.toggle("curlShapeOutline", 1, [[from, to]]);
  const whirl = k.group("whirl", tail, 0, -20, { opacity: 0 });
  // A quarter turn behind the blade, so the rotor still reads while the real tail points at the viewer.
  k.mark("disc", whirl, bun(110, 44), fur, { opacity: 0.45 });
  k.stroke("streakA", whirl, [[49, 5], [36, 14], [10, 19]], white, 4);
  k.stroke("streakB", whirl, [[46, -8], [32, -14], [8, -17]], deep, 3);
  const trail = k.group("trail", whirl, 0, 12);
  k.mark("trailShape", trail, petal(33, 58, { belly: 0.66, tip: 0.6, base: 0.7 }), fur, { rotation: 80, y: -4, opacity: 0.55 });
  k.animate(whirl, "opacity", fast);
  k.animate(trail, "scaleX", m.gate(angle.map((v) => Math.sin(v * SPINS * 2 * Math.PI) - 1), m.window(128, 262, 6)));

  for (const [i, x] of [[0, 44], [1, 68]]) {
    const leg = k.group(`hind${i}`, body, x, -24);
    k.part(`hindShape${i}`, leg, bun(27, 34, { low: 0.3, bottom: 0.72 }), k.soft(fur, white, 34, 0.35), { y: 7 });
    k.animate(leg, "rotation", m.sum(m.drag(lift, 24, 2.6, 0.2), m.scale(lift, i ? -16 : -8), m.gate(m.wave(28, 14, i * 0.5), m.window(186, 236, 10))));
  }
  k.part("body", body, bun(140, 76, { low: 0.15, bottom: 0.66 }), k.soft(fur, deep, 76, 0.55), { x: 16, y: -45 });
  k.mark("tummy", body, bun(84, 25), cream, { x: 18, y: -23 });
  for (const [i, x] of [[0, -42], [1, -10]]) k.part(`paw${i}`, "rig", bun(29, 38, { low: 0.3, bottom: 0.72 }), k.soft(fur, white, 38, 0.3), { x, y: -18, edge: true });

  const head = k.group("head", "rig", -26, -62);
  k.animate(head, "y", m.sum(m.wave(4, 1.3, -0.12), m.scale(lift, 5), m.drag(up, 0.5, 3, 0.4)));
  k.animate(head, "rotation", m.sum(m.scale(lift, 4), m.pose([[0, 0], [24, 0], [38, -6], [70, -6], [84, 5], [112, 5], [126, 0], [256, 0], [272, 4], [308, 4], [324, 0]])));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 46, -76, { rotation: s * 20 });
    k.part(`earShape${side}`, ear, [{ x: 0, y: -40, radius: 11 }, { x: 27, y: 14, radius: 14 }, { x: -27, y: 14, radius: 14 }], fur);
    k.mark(`earInner${side}`, ear, [{ x: 0, y: -24, radius: 6 }, { x: 14, y: 9, radius: 5 }, { x: -14, y: 9, radius: 5 }], "#FFB9AC");
    k.animate(ear, "rotation", m.sum(m.drag(lift, s * 9, 3, 0.2), m.scale(fast, s * 14), m.pose(s < 0 ? [[70, 0], [76, -14, "out"], [88, 0]] : [[34, 0], [40, 14, "out"], [52, 0]])));
  }
  k.part("headShape", head, bun(146, 106, { low: 0.3, top: 0.6, bottom: 0.66 }), fur, { y: -36 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`jowl${side}`, head, bun(62, 52, { low: 0.1 }), white, { x: s * 35, y: -13 });
  k.mark("muzzlePatch", head, bun(66, 50, { low: 0.1 }), white, { y: -15 });
  const face = k.group("face", head, 0, -28);
  k.animate(face, "x", m.pose([[0, 0], [24, 0], [38, 6], [70, 6], [84, -4], [112, -4], [126, 0]]));
  k.animate(face, "y", m.sum(m.scale(fast, -3)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`brow${side}`, face, bun(17, 11), white, { x: s * 25, y: -23, rotation: s * 14 });
  k.eyes(face, { dx: 35, y: -1, w: 19, h: 23, blinks: [30, 78, 142, 300], happy: [[168, 232]], quick: true });
  k.muzzle(face, { y: 5, cheekDx: 53, cheekY: 15, w: 6.6, nose: "#5B3B36", noseW: 11, open: m.pose([[30, 0], [40, 0.6, "out"], [64, 0.6], [72, 0], [150, 0], [164, 1, "out"], [232, 1], [240, 0.2], [250, 0]]) });
  k.finish();
}
