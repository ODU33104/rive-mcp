// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Sleepy koala: dozes off hugging its tree, slides down bit by bit, wakes with a start and scoots back up.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#8E9BB3", line: "#6C7690", frames: 420, size: 0.97 });
  const m = k.m;
  const fur = k.coat("#B4BFD2", 0.9), deep = k.coat("#98A5BD", 1), white = k.coat("#FCFBFD", 0.15), pink = "#F9C3CB";
  const bark = "#D9AF87", barkDeep = "#BF8F68", barkLine = "#946947";

  const slide = m.pose([[0, 0], [104, 0], [124, 7], [150, 9], [172, 17], [198, 18], [222, 32, "in"], [262, 32], [272, 35], [286, 22, "out"], [294, 24], [308, 11, "out"], [316, 13], [330, -3, "out"], [342, 0]]);
  const startle = m.pose([[218, 0], [225, -0.08, "out"], [233, 0.09, "out"], [246, 0]]);
  const doze = m.pose([[52, 0], [104, 0.55], [112, 0.4], [150, 0.9], [216, 1], [226, -0.35, "out"], [250, -0.2], [270, 0]]);
  const climb = m.pose([[262, 0], [272, 1], [286, -1, "out"], [294, 1], [308, -1, "out"], [316, 1], [330, -1, "out"], [346, 0]]);

  k.shadow(118);
  k.part("trunk", "rig", [{ x: -21, y: -196, radius: 10 }, { x: 21, y: -196, radius: 10 }, [23, -110], [24, -40], { x: 37, y: 0, radius: 6 }, { x: -37, y: 0, radius: 6 }, [-24, -40], [-23, -110]].map((p) => (Array.isArray(p) ? { x: p[0], y: p[1], radius: 40 } : p)), { gradient: { type: "linear", start: { x: -26, y: 0 }, end: { x: 26, y: 0 }, stops: [{ color: bark, position: 0 }, { color: bark, position: 0.5 }, { color: barkDeep, position: 1 }] } }, { x: 34, outlineColor: barkLine });
  k.mark("cut", "rig", bun(38, 13), "#F7DDBB", { x: 34, y: -192, edge: barkLine });
  k.stroke("ring", "rig", [[-8, 0], [0, -2.4], [8, 0]], bark, 2, { x: 34, y: -191 });
  for (const [i, x, y] of [[0, 44, -158], [1, 26, -22], [2, 46, -34], [3, 40, -10]]) k.stroke(`bark${i}`, "rig", [[x, y - 6], [x + 1.5, y], [x, y + 6]], barkDeep, 2.6);
  const twig = k.group("twig", "rig", 54, -150);
  k.limb("twigStem", twig, [[-4, 4], [10, -6], [20, -20]], barkDeep, 6, { outlineColor: barkLine });
  for (const [i, x, y, r, l] of [[0, 20, -18, 8, 32], [1, 16, -14, 74, 33], [2, 8, -5, 122, 27]]) {
    const leaf = k.group(`leaf${i}`, twig, x, y, { rotation: r });
    k.part(`leafShape${i}`, leaf, petal(17, l, { belly: 0.45, tip: 0.3 }), k.soft("#A8DBA0", "#7FC08A", l), { edge: "#5A9A6B", outlineColor: "#5A9A6B" });
    k.animate(leaf, "rotation", m.sum(m.wave(3, 5, i * 0.2), m.drag(slide, 1.6, 2.6, 0.2)));
  }

  const hug = k.group("hug", "rig", -10, -34);
  k.animate(hug, "y", slide);
  k.squash(hug, m.sum(startle, m.scale(climb, -0.06), m.wave(5, 0.012)));
  k.animate(hug, "rotation", m.sum(m.scale(doze, -4), m.scale(climb, 1.5)));
  k.part("tailPuff", hug, bun(24, 22), k.soft(fur, deep, 22), { x: -46, y: -8 });
  k.part("body", hug, bun(108, 96, { low: 0.35, bottom: 0.7 }), k.soft(fur, deep, 96, 0.5), { x: 0, y: -44 });
  k.mark("bib", hug, bun(56, 58, { low: 0.2 }), white, { x: -8, y: -42 });
  const limbs: Array<[string, number, number, number, number]> = [["leg", 18, -14, 86, 56], ["arm", 18, -58, 78, 60]];
  for (const [id, x, y, r, l] of limbs) {
    const g = k.group(id, hug, x, y);
    k.part(`${id}Shape`, g, petal(34, l, { belly: 0.62, tip: 0.9, base: 1 }), k.soft(fur, fur, l), { rotation: r, edge: true });
    for (const t of [-1, 0, 1]) k.stroke(`${id}Claw${t}`, g, [[l - 8, t * 6 - (90 - r) * 0.75], [l - 2, t * 6 - (90 - r) * 0.85]], k.line, 2.2);
    k.animate(g, "rotation", m.sum(m.scale(climb, id === "leg" ? 14 : -12), m.scale(doze, id === "leg" ? 6 : 9)));
  }
  k.part("legNear", hug, bun(42, 32, { low: 0.2 }), k.soft(fur, deep, 32), { x: -26, y: -7, edge: true });
  k.mark("solePad", hug, bun(18, 13), pink, { x: -28, y: -5 });

  const head = k.group("head", hug, -8, -76);
  k.animate(head, "rotation", m.sum(m.scale(doze, -11), m.drag(slide, 0.5, 2.4, 0.3)));
  k.animate(head, "y", m.sum(m.scale(doze, 7), m.wave(5, 1, -0.12), m.scale(climb, 2)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 58, -52);
    k.part(`earShape${side}`, ear, bun(56, 54), fur, { x: s * 5, y: -4 });
    k.mark(`earInner${side}`, ear, bun(34, 33), pink, { x: s * 5, y: -2 });
    k.animate(ear, "rotation", m.sum(m.scale(doze, s * 15), m.drag(slide, s * -1.1, 3, 0.2), m.pose([[222, 0], [229, s * -16, "out"], [250, s * -8], [268, 0]])));
  }
  k.part("headShape", head, bun(136, 102, { low: 0.24, top: 0.62, bottom: 0.64 }), k.soft(fur, deep, 102, 0.75), { y: -30 });
  k.mark("chin", head, bun(62, 27), white, { y: 4 });
  const face = k.group("face", head, 0, -22);
  k.animate(face, "y", m.scale(doze, 4));
  k.eyes(face, { dx: 38, y: -2, w: 18.5, h: 22.5, blinks: [24, 62, 82, 246, 362], sleep: [[98, 116], [126, 219]], happy: [[340, 354]], quick: true });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.haze(`cheek${side}`, face, s * 51, 15, 27, 17, "#FF8FA0", 0.6);
  k.mark("nose", face, bun(23, 31, { low: 0.2, top: 0.7 }), k.soft("#6A6078", "#544A62", 31), { y: 4 });
  k.mark("noseLight", face, bun(8, 6), "#FFFFFF", { x: -3, y: -5, opacity: 0.55 });
  const mouth = k.group("mouth", face, 0, 20);
  k.stroke("smile", mouth, [[-6.5, 0], [-3.2, 2.9], { x: 0, y: 0.6, corner: true }, [3.2, 2.9], [6.5, 0]], "#7A5563", 2.1);
  const gasp = m.pose([[219, 0], [226, 1, "back"], [248, 1], [258, 0]]);
  const oh = k.group("oh", face, 0, 24);
  k.mark("ohShape", oh, bun(10, 11), "#B4485A");
  k.toggle(oh, 0, [[220, 256]]);
  k.toggle(mouth, 1, [[220, 256]]);
  k.animate(oh, "scaleY", m.scale(gasp, 0.15));

  // Snooze letters drift up and fade while the eyes are shut.
  for (const [i, at] of [[0, 128], [1, 158]]) {
    const z = k.group(`zee${i}`, "rig", -82, -140 + i * 6, { opacity: 0 });
    k.stroke(`zeeShape${i}`, z, [{ x: -5, y: -5, corner: true }, { x: 5, y: -5, corner: true }, { x: -5, y: 5, corner: true }, { x: 5, y: 5, corner: true }], k.coat("#8E9BC4", 0.8), 3);
    k.animate(z, "opacity", m.pose([[at, 0], [at + 8, 1], [at + 20, 1], [at + 32, 0]]));
    k.animate(z, "y", m.pose([[at, 0], [at + 34, -30, "out"], [at + 36, -30], [at + 60, 0]]));
    k.animate(z, "x", m.pose([[at, 0], [at + 34, -9], [at + 36, -9], [at + 60, 0]]));
  }
  k.finish();
}
