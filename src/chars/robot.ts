// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Hovering helper robot: something catches its eye, the antenna pings, and both eyes turn into beating hearts.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, runs, type Pt } from "./kit.js";

const heart = (w: number): Pt[] => {
  const a = w / 2;
  return [
    { x: 0, y: -a * 0.42, corner: true }, { x: a * 0.52, y: -a * 0.86, cubic: { rotation: 0, distance: a * 0.28 } }, { x: a, y: -a * 0.3, cubic: { rotation: 90, distance: a * 0.32 } },
    { x: 0, y: a * 0.92, radius: a * 0.2 },
    { x: -a, y: -a * 0.3, cubic: { rotation: -90, distance: a * 0.32 } }, { x: -a * 0.52, y: -a * 0.86, cubic: { rotation: 0, distance: a * 0.28 } },
  ];
};

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#728DE8", line: "#6A7CB8", frames: 336, size: 0.92 });
  const m = k.m;
  const shell = k.coat("#EAF1FF", 0.35), shade = k.coat("#B9CBF5", 0.8), trim = k.coat("#8FAAF0", 0.95), trimDeep = k.coat("#6F8BDD", 1);
  const glass = k.coat("#46507F", 0.75), glassDeep = k.coat("#353C66", 0.75), glow = "#C9F6FF", pink = "#FF86A6", pinkLine = "#D9627F";

  const love = m.pose([[150, 0], [166, 1, "back"], [262, 1], [276, 0, "in"]]);
  // Two-stroke heartbeat, four times.
  const beat = m.pose([172, 194, 216, 238].flatMap((f): Array<[number, number, "out" | "io"]> => [[f, 0, "io"], [f + 4, 1, "out"], [f + 8, 0.25, "io"], [f + 11, 0.75, "out"], [f + 18, 0, "io"]]));
  const bob = m.sum(m.wave(3, 4), m.pose([[128, 0], [142, 5], [156, -8, "out"], [176, -4], [262, -4], [284, 0]]));
  const look = m.pose([[0, 0], [20, 0], [34, -7], [66, -7], [82, 7], [118, 7], [132, 0]]);

  k.shadow(104, bob);
  const fly = k.group("fly", "rig", 0, -24);
  k.animate(fly, "y", bob);
  k.animate(fly, "rotation", m.sum(m.wave(1, 2.2, 0.2), m.gate(m.wave(12, 2.6), m.window(168, 262, 14))));

  // Hover ring instead of legs; it widens each time the robot sinks onto it.
  const ring = k.group("ring", fly, 0, 7);
  k.part("ringShape", ring, bun(50, 13), k.soft("#D9F8FF", "#9FE3F6", 13), { outlineColor: "#7FC3DC" });
  k.animate(ring, "scaleX", m.sum(m.scale(bob, 0.022), m.wave(12, 0.04)));
  const body = k.group("torso", fly);
  k.part("body", body, bun(96, 62, { low: 0.05, top: 0.8, bottom: 0.62, side: 0.66 }), k.soft(shell, shade, 62, 0.35), { y: -29 });
  const badge = k.group("badge", body, 0, -22);
  k.mark("badgeShape", badge, heart(19), pink, { edge: pinkLine });
  for (const p of ["scaleX", "scaleY"] as const) k.animate(badge, p, m.scale(beat, 0.32));

  const head = k.group("head", fly, 0, -54);
  k.animate(head, "y", m.sum(m.wave(3, 1.6, -0.12), m.pose([[128, 0], [142, 3], [156, -3], [176, 0]])));
  k.animate(head, "rotation", m.sum(m.scale(look, 0.7), m.gate(m.wave(12, 2, 0.9), m.window(168, 262, 14))));
  const mast = k.group("antenna", head, 0, -111);
  k.limb("mastRod", mast, [[0, 8], [0, -6], [0, -13]], trim, 5);
  k.front(() => k.part("mastBall", mast, bun(22, 22), k.soft("#FFD98A", "#FFBE5C", 22), { y: -19, outlineColor: "#CC9043" }));
  const lamp = k.group("lamp", mast, 0, -19);
  k.mark("lampHeart", lamp, heart(30), pink, { edge: pinkLine });
  k.animate(lamp, "opacity", m.pose([[152, 0], [157, 1], [264, 1], [272, 0]]));
  for (const p of ["scaleX", "scaleY"] as const) k.animate(lamp, p, m.sum(m.pose([[150, -0.5], [164, 0, "back"], [264, 0], [274, -0.5]]), m.scale(beat, 0.14)));
  k.mark("mastShine", mast, bun(6, 6), "#FFFFFF", { x: -4, y: -23, opacity: 0.85 });
  k.animate(mast, "rotation", m.sum(m.drag(look, 2.4, 2.2, 0.16), m.drag(bob, 1.4, 2.8, 0.2), m.gate(m.wave(42, 9), m.window(132, 156, 6))));

  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`dial${side}`, head, bun(30, 46, { top: 0.8, bottom: 0.8 }), k.soft(trim, trimDeep, 46), { x: s * 93, y: -52 });
  k.part("headShape", head, bun(186, 124, { low: 0.06, top: 0.78, bottom: 0.78, side: 0.74 }), k.soft(shell, shade, 122, 0.45), { y: -55 });
  k.mark("screen", head, bun(150, 86, { low: 0.04, top: 0.82, bottom: 0.8, side: 0.76 }), k.soft(glass, glassDeep, 86, 0.3), { y: -50, edge: true });
  k.stroke("screenShine", head, [[-62, -63], [-59, -75], [-47, -83]], "#FFFFFF", 4.5, { opacity: 0.4 });

  const face = k.group("face", head, 0, -47);
  k.animate(face, "x", look);
  k.animate(face, "y", m.pose([[128, 0], [142, 2], [156, -2], [176, 0]]));
  const hearts = runs(love, 0.5);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    k.haze(`cheek${side}`, face, s * 53, 17, 26, 17, "#FF7F9C", 0.75);
    const eye = k.group(`eye${side}`, face, s * 34, -3);
    k.haze(`eyeGlow${side}`, eye, 0, 0, 42, 48, "#7FE3FF", 0.32, 0.3);
    k.mark(`eyeBall${side}`, eye, bun(20, 27), k.soft("#F2FDFF", glow, 27, 0.2));
    k.animate(eye, "scaleY", m.sum(...[28, 74, 126, 306].map((f) => m.pose([[f - 4, 0], [f, -0.86, "in"], [f + 2, -0.86], [f + 8, 0, "out"]])), m.pose([[146, 0], [154, -0.9, "in"], [272, -0.9], [282, 0, "out"]])));
    k.toggle(eye, 1, [[155, 272]]);
    const h = k.group(`heart${side}`, face, s * 34, -2);
    k.mark(`heartShape${side}`, h, heart(37), k.soft("#FF9DB6", "#FF7096", 37, 0.2));
    k.mark(`heartShine${side}`, h, bun(8, 7), "#FFFFFF", { x: -8.5, y: -8, rotation: -30, opacity: 0.9 });
    for (const p of ["scaleX", "scaleY"] as const) k.animate(h, p, m.sum(m.pose([[154, -0.9], [168, 0, "back"], [262, 0], [272, -0.9, "in"]]), m.scale(beat, 0.2)));
    k.toggle(h, 0, [[155, 272]]);
  }
  const mouth = k.group("mouth", face, 0, 14);
  k.stroke("smile", mouth, [[-7, 0], [0, 5], [7, 0]], glow, 3.2);
  k.mark("grin", mouth, [{ x: -10, y: -1, radius: 3 }, { x: 10, y: -1, radius: 3 }, { x: 7, y: 8, radius: 6 }, { x: -7, y: 8, radius: 6 }], glow);
  k.toggle("smile", 1, hearts); k.toggle("grin", 0, hearts);
  k.squash(mouth, m.scale(beat, 0.12));

  // Arms come last so the hands can press against the cheeks.
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const arm = k.group(`arm${side}`, fly, s * 45, -40);
    k.part(`armShape${side}`, arm, petal(23, 37, { belly: 0.64, tip: 0.95, base: 0.8 }), k.soft(trim, trimDeep, 37, 0.3), { rotation: s * 142, edge: true });
    k.animate(arm, "rotation", m.sum(m.wave(3, 6, 0.25 + s * 0.06), m.pose([[140, 0], [158, s * -86, "back"], [262, s * -86], [286, 0]]), m.scale(beat, s * 8)));
  }

  // Little hearts float off on both sides, each fading before it is reused.
  for (const [i, x, f, w] of [[0, -84, 178, 17], [1, 88, 196, 21], [2, -98, 218, 13]]) {
    const g = k.group(`float${i}`, "rig", x, -146);
    k.mark(`floatShape${i}`, g, heart(w), pink, { edge: pinkLine });
    k.animate(g, "y", m.pose([[f, 0], [f + 58, -38, "out"], [f + 62, -38], [f + 64, 0]]));
    k.animate(g, "x", m.gate(m.wave(6, 4, i * 0.3), m.window(f, f + 58)));
    k.animate(g, "opacity", m.pose([[f, 0], [f + 10, 1], [f + 34, 1], [f + 56, 0]]));
  }
  k.finish();
}
