// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Little fox with a leaf on its head and a tail bigger than itself: it pulls the tail up and buries its face in it.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

const N = 348, FEET = 79;
const HUG: [number, number] = [150, 262];
const GRIP: [number, number] = [160, 252];
const BRUSH: Pt[] = [[-13, 8], [-27, -26], [-32, -62], [-14, -92], [10, -102], [28, -78], [33, -44], [22, -12], [10, 10]];
const TIP: Pt[] = [[-30.5, -68], [-14, -92], [10, -102], [27, -80], [30, -64], [20, -70], [11, -60], [1, -70], [-9, -60], [-19, -71]];

/** The kit the three mascot templates share. */
export const foxKit = (scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark", size = 1.06): Kit =>
  new Kit(scene, { pal, theme, speed, seed: "#F59A62", line: "#B5694A", frames: N, size });

/**
 * Draws the fox. The groups mascot, head, earL, earR, tail, eyesL and eyesR and their pivots are what
 * the mascot timelines hold on to; the feet stand 79 below the mascot pivot.
 */
export function drawFox(k: Kit, scene: "idle" | "act"): void {
  const fur = k.coat("#FFB074", 0.9), shade = k.coat("#F58F58", 1), white = k.coat("#FFFAF3", 0.2), cream = k.coat("#FFE6D2", 0.45), sock = k.coat("#8A5648", 0.55), sockDeep = k.coat("#74463C", 0.55);
  const stage = k.group("stage", "rig", 0, -5 - FEET);
  const mascot = k.group("mascot", stage, -8, 5);

  const tail = k.group("tail", mascot, 31, 34, { rotation: 38 });
  k.part("tailBrush", tail, BRUSH, k.soft(shade, fur, 110, 0.2), { smooth: true });
  k.mark("tailTip", tail, TIP, white, { smooth: true });

  const body = k.group("torso", mascot, 0, FEET);
  k.part("body", body, bun(92, 74, { low: 0.4, bottom: 0.76 }), k.soft(fur, shade, 74), { y: -37 });
  k.mark("belly", body, bun(54, 54, { low: 0.2, bottom: 0.7 }), white, { y: -30 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`foot${side}`, body, bun(31, 17, { low: 0.2 }), k.soft(sock, sockDeep, 17), { x: s * 25, y: -7.5, edge: true });

  const head = k.group("head", mascot, 0, -35);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 35, -22, { rotation: s * 17 });
    k.part(`earShape${side}`, ear, petal(47, 60, { belly: 0.34, tip: 0.3, base: 1 }), fur, { y: 10 });
    k.mark(`earInner${side}`, ear, petal(27, 39, { belly: 0.34, tip: 0.3, base: 1 }), k.coat("#FFD3C2", 0.4), { y: 4 });
    k.mark(`earDip${side}`, ear, [[-9.5, -36], [-5, -46], [0, -50], [5, -46], [9.5, -36], [4, -39], [0, -35], [-4, -39]], sock, { smooth: true });
    k.part(`tuft${side}`, head, petal(26, 34, { belly: 0.4, tip: 0.3, base: 1 }), white, { x: s * 50, y: 22, rotation: s * 108 });
  }
  k.part("headShape", head, bun(132, 92, { low: 0.26, top: 0.6, bottom: 0.62 }), fur, { y: 8 });
  // White cheeks sweep out into the fluff at the sides and leave an orange wedge down to the nose.
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`mask${side}`, head, [[0, 21], [s * 13, 24], [s * 32, 17], [s * 50, 14], [s * 64, 22], [s * 57, 36], [s * 36, 49], [s * 14, 53], [0, 53.5]], k.soft(white, cream, 60, 0.75), { smooth: true });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.mark(`brow${side}`, head, bun(11, 7), k.coat("#FFE3C4", 0.5), { x: s * 23, y: -10, rotation: s * 16 });

  const leaf = k.group("leaf", head, 2, -35, { rotation: 24 });
  k.front(() => k.part("leafShape", leaf, petal(19, 30, { belly: 0.42, tip: 0.2, base: 0.7 }), k.soft("#A9DC7E", "#7CC268", 30), { outlineColor: "#5C9A50" }));
  k.stroke("leafVein", leaf, [[0, 3], [0.5, -9], [0, -20]], "#5C9A50", 1.8);

  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.group(`eyes${side}`, head, s * 17, 5);
  k.eyes(head, { dx: 31, y: 12, w: 18, h: 23, lid: true, blinks: [40, 118, 306], happy: [HUG], hosts: { ids: ["eyesL", "eyesR"], x: 17, y: 5 } });
  const face = k.group("face", head, 0, 24);
  k.muzzle(face, { y: 0, cheekDx: 45, cheekY: 5, w: 6, nose: "#6B4038", noseW: 9, blushW: 25, open: scene === "idle" ? undefined : k.m.make(() => 0) });

  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const p = k.group(`paw${side}`, mascot, s * 12, 41, { rotation: s * -14 });
    k.part(`pawShape${side}`, p, bun(19, 22, { low: 0.3 }), k.soft(sock, sockDeep, 22), { outline: false, edge: true });
  }

  // Same tail once more, in front of the face; the two trade places at the far end of the swing.
  if (scene === "idle") {
    const hug = k.group("tailHug", mascot, 31, 34, { rotation: 38 });
    k.front(() => {
      k.part("hugBrush", hug, BRUSH, k.soft(shade, fur, 110, 0.2), { smooth: true });
      k.mark("hugTip", hug, TIP, white, { smooth: true });
    });
    // Two dark paws in the middle of an orange tail read as a snout, so the hug has its own pair at the upper edge.
    for (const [side, s] of [["L", -1], ["R", 1]] as const) {
      const p = k.group(`grip${side}`, mascot, s * 33 - 3, s * 2 + 6, { rotation: s * -8 });
      k.part(`gripShape${side}`, p, bun(20, 22, { low: 0.3 }), k.soft(sock, sockDeep, 22), { outline: false, edge: true });
    }
  }
}

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = foxKit(scene, pal, speed, theme), m = k.m;
  const breath = m.wave(4, 1);
  const hug = m.pose([[HUG[0] - 18, 0], [HUG[0] + 8, 1], [HUG[1] - 6, 1], [HUG[1] + 16, 0]]);
  const nuzzle = m.gate(m.wave(12, 1), m.window(HUG[0] + 12, HUG[1] - 10, 14));
  const look = m.pose([[0, 0], [30, 0], [44, 4], [78, 4], [92, -4], [118, -4], [134, 0], [288, 0], [300, 3], [326, 3], [342, 0]]);

  k.shadow(150);
  drawFox(k, "idle");
  k.squash("torso", m.sum(m.scale(breath, 0.013), m.pose([[122, 0], [134, -0.06], [152, 0.03, "out"], [170, 0], [262, 0], [278, -0.05], [292, 0.02], [304, 0]])));
  k.animate("head", "y", m.sum(m.scale(m.wave(4, 1.2, -0.1), 1), m.pose([[122, 0], [134, 3], [150, -2], [168, 7], [254, 7], [276, -3], [292, 0]])));
  k.animate("head", "x", m.scale(nuzzle, 2.2));
  k.animate("head", "rotation", m.sum(m.scale(look, 1.1), m.scale(hug, 5), m.scale(nuzzle, 3.4)));
  k.animate("face", "x", m.scale(look, 0.9));
  for (const e of ["eyesL", "eyesR"]) k.animate(e, "x", m.scale(look, 0.9));

  // Lazy sway, a quick wag, then the big sweep: a little wind-up outward before it comes round over the face.
  const wag = m.gate(m.wave(18, 9), m.window(56, 116, 10));
  const swing = m.sum(m.wave(2, 6, 0.1), wag, m.pose([[118, 0], [138, 19], [166, -122, "back"], [250, -122], [274, 19], [298, -5], [316, 0]]), m.scale(nuzzle, 3));
  for (const t of ["tail", "tailHug"]) {
    k.animate(t, "rotation", swing);
    for (const p of ["scaleX", "scaleY"] as const) k.animate(t, p, m.scale(hug, 0.1));
  }
  k.toggle("tail", 1, [[139, 273]]);
  k.toggle("tailHug", 0, [[139, 273]]);

  const bobs = m.sum(m.scale(hug, 24), m.scale(look, 1.5));
  k.animate("earL", "rotation", m.sum(m.drag(bobs, 0.9, 2.6, 0.24), m.scale(hug, -12), m.pose([[60, 0], [66, -15, "out"], [76, 0], [82, -9, "out"], [92, 0]])));
  k.animate("earR", "rotation", m.sum(m.drag(bobs, 0.7, 2.2, 0.26), m.scale(hug, 12), m.pose([[100, 0], [106, 15, "out"], [116, 0]])));
  k.animate("leaf", "rotation", m.sum(m.wave(3, 5, 0.2), m.drag(bobs, 1.3, 2.8, 0.2), m.scale(nuzzle, 6)));
  const grip = m.pose([[GRIP[0], -0.7], [GRIP[0] + 9, 0, "back"], [GRIP[1] - 5, 0], [GRIP[1], -0.7]]);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    k.animate(`paw${side}`, "y", m.wave(4, 0.8, s * 0.08 - 0.2));
    k.animate(`grip${side}`, "x", m.scale(nuzzle, 1.6));
    for (const p of ["scaleX", "scaleY"] as const) k.animate(`grip${side}`, p, grip);
    k.toggle(`grip${side}`, 0, [GRIP]);
  }
  k.finish();
}
