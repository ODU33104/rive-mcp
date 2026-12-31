// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. Original vector character; see LICENSE and AGENTS.md.
// Cat loaf asleep on its cushion. The nose bubble swells with every breath until it pops; one blink around, and back to sleep.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal, type Pt } from "./kit.js";

export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#D99A6C", line: "#A9745A", frames: 420, size: 1.05 });
  const m = k.m;
  const fur = k.coat("#FFF4E6", 0.35), shade = k.coat("#F6DCC4", 0.6), patch = k.coat("#EDB07E", 0.95), deep = k.coat("#D98F5E", 1);
  const pillow = "#A9C6F2", pillowDeep = "#86A8E2", pillowLine = "#6C8AC4", water = "#6FB6E0";
  const POP = 262, SLEEP = 338;

  // Slow breaths: in, a little hold, out.
  const breath = m.pose([[0, 0], [44, 1], [52, 1], [100, 0], [144, 1], [152, 1], [196, 0], [250, 1.25], [POP, 1.3], [POP + 10, 0.2, "out"], [350, 0.2], [380, 0.7], [420, 0]]);
  const start = m.pose([[POP - 2, 0], [POP + 6, 1, "out"], [POP + 20, 0.55], [310, 0.5], [SLEEP + 6, 0]]);
  const nod = m.pose([[300, 0], [318, 5], [324, 1, "out"], [346, 7], [366, 0]]);

  k.shadow(196);
  const cushion = k.group("cushion", "rig");
  k.part("cushionShape", cushion, bun(214, 46, { low: 0.1, top: 0.8, bottom: 0.8, side: 0.62 }), k.soft(pillow, pillowDeep, 46, 0.3), { y: -23, outlineColor: pillowLine });
  k.stroke("cushionSeam", cushion, [[-101, -22], [-60, -12], [0, -8], [60, -12], [101, -22]], pillowLine, 2, { opacity: 0.7 });
  k.squash(cushion, m.scale(breath, -0.025));

  const cat = k.group("cat", "rig", 0, -32);
  const loaf = k.group("torso", cat, 14, 0);
  k.squash(loaf, m.sum(m.scale(breath, 0.045), m.scale(start, 0.03)));
  k.part("body", loaf, bun(164, 98, { low: 0.36, top: 0.66, bottom: 0.82 }), k.soft(fur, shade, 98), { y: -49 });
  k.mark("saddle", loaf, [[18, -98], [42, -93], [62, -77], [72, -56], [58, -47], [42, -56], [30, -72], [18, -80]], patch, { smooth: true });
  for (const [i, x, y] of [[0, 46, -84], [1, 60, -70]]) k.stroke(`stripe${i}`, loaf, [[x, y], [x - 7, y + 6], [x - 10, y + 14]], deep, 4.5);

  // Tail wraps the loaf; only its tip is ever awake.
  const tail = k.group("tail", cat, 88, -14);
  k.limb("tailBase", tail, [[-2, -16], [6, -4], [-4, 5], [-26, 7]], patch, 21, { edge: true });
  const tip = k.group("tailTipG", tail, -26, 7);
  k.limb("tailTip", tip, [[0, 0], [-14, 0], [-27, -4]], fur, 21, { edge: true });
  k.limb("tailJoin", tail, [[-14, 6.6], [-22, 7], [-27, 7]], patch, 21, { outline: false });
  k.animate(tip, "rotation", m.sum(m.gate(m.wave(7, 9), m.sum(m.window(20, 110, 20), m.window(140, 230, 20))), m.pose([[POP, 0], [POP + 8, 34, "out"], [POP + 26, 8], [330, 0]])));

  const head = k.group("head", cat, -26, -34);
  k.animate(head, "y", m.sum(m.scale(breath, -3.4), m.scale(start, -9), nod));
  k.animate(head, "rotation", m.sum(m.scale(breath, 1.6), m.pose([[0, -5], [POP, -5], [POP + 7, 3, "out"], [288, 4], [300, 4], [346, -7], [380, -5]])));
  const jolt = m.scale(start, 14);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const ear = k.group(`ear${side}`, head, s * 42, -58, { rotation: s * 24 });
    k.part(`earShape${side}`, ear, petal(46, 42, { belly: 0.3, tip: 0.3, base: 1 }), s > 0 ? patch : fur, { y: 8 });
    k.mark(`earInner${side}`, ear, petal(25, 25, { belly: 0.3, tip: 0.3, base: 1 }), "#FFB9B4", { y: 3 });
    k.animate(ear, "rotation", m.sum(m.drag(jolt, s * 1.6, 3, 0.2), m.scale(start, s * -12), m.pose(s < 0 ? [[108, 0], [113, -18, "out"], [121, 0], [126, -12, "out"], [136, 0]] : [[206, 0], [211, 18, "out"], [221, 0]])));
  }
  k.part("headShape", head, bun(142, 98, { low: 0.24, top: 0.6, bottom: 0.64 }), k.soft(fur, shade, 98, 0.68), { y: -24, edge: true });
  k.mark("hood", head, [[2, -72.6], [26, -70], [48, -58], [62, -40], [66, -26], [50, -26], [32, -34], [16, -48], [4, -60]], patch, { smooth: true });
  k.stroke("browA", head, [[-2, -70], [-2, -62], [-2, -57]], deep, 5);
  for (const s of [-1, 1]) k.stroke(`brow${s}`, head, [[-2 + s * 13, -68], [-2 + s * 12, -63], [-2 + s * 11, -59]], deep, 4.4);

  const face = k.group("face", head, 0, -14);
  k.animate(face, "x", m.pose([[POP, 0], [274, 0], [282, -7], [294, -7], [304, 6], [316, 6], [330, 0]]));
  k.eyes(face, { dx: 34, y: 0, w: 19, h: 23, color: "#3B2A2A" });
  const open = m.pose([[POP - 1, 0], [POP + 5, 1, "back"], [296, 1], [308, 0.66], [318, 0.6], [324, 0.85, "out"], [330, 0.8], [SLEEP, 0, "in"]]);
  for (const side of ["L", "R"] as const) {
    k.animate(`eye${side}`, "scaleY", open.map((v) => Math.max(0.12, v) - 1));
    k.toggle(`eye${side}`, 0, [[POP, SLEEP - 2]]);
    const s = side === "L" ? -1 : 1;
    k.stroke(`lash${side}`, face, [[s * 34 - 11, -1], [s * 34, 4.6], [s * 34 + 11, -1]], "#5B3B34", 3.2);
    k.toggle(`lash${side}`, 1, [[POP, SLEEP - 2]]);
  }
  k.muzzle(face, { y: 6, cheekDx: 50, cheekY: 13, blushW: 28, w: 6.4, noseW: 8.5, open: m.pose([[POP, 0], [POP + 6, 0.8, "out"], [288, 0.5], [306, 0]]) });
  // Tucked front paws peek out under the chin.
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`paw${side}`, cat, bun(36, 19, { low: 0.1, top: 0.7 }), k.soft(fur, shade, 19), { x: -26 + s * 19, y: -5, outline: false, edge: true });

  const drip = k.group("bubble", face, 5, 9);
  const size = m.pose([[0, -0.72], [44, -0.18], [52, -0.18], [100, -0.7], [144, -0.02], [152, -0.02], [196, -0.62], [250, 0.34], [POP - 6, 0.36], [POP - 1, 0.46, "out"], [POP + 4, -0.96], [352, -0.96], [380, -0.5], [420, -0.72]]);
  const wob = m.gate(m.wave(14, 0.022), m.window(196, POP - 2, 20));
  k.mark("bubbleSkin", drip, bun(48, 50, { low: 0.12, bottom: 0.4 }), { gradient: { type: "linear", start: { x: -18, y: -20 }, end: { x: 18, y: 20 }, stops: [{ color: "#B3F1FBFF", position: 0 }, { color: "#8CA9DDFA", position: 1 }] } }, { x: 17, y: 19, rotation: 138, edge: water });
  k.mark("bubbleShine", drip, bun(11, 8), "#FFFFFF", { x: 9, y: 9, rotation: -40, opacity: 0.95 });
  k.animate(drip, "scaleX", m.sum(size, wob)); k.animate(drip, "scaleY", m.sum(size, m.scale(wob, -1)));
  k.toggle(drip, 1, [[POP, 354]]);
  const burst = k.group("burst", face, 31, 36);
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; k.mark(`drop${i}`, burst, petal(6.5, 12, { belly: 0.36, tip: 0.3 }), water, { x: Math.cos(a) * 37, y: Math.sin(a) * 37, rotation: i * 60 + 90 }); }
  for (const p of ["scaleX", "scaleY"] as const) k.animate(burst, p, m.pose([[POP - 1, -0.15], [POP + 14, 0.3, "out"], [POP + 20, 0.3], [POP + 22, -0.15]]));
  k.toggle(burst, 0, [[POP, POP + 13]]);

  const zed: Pt[] = [{ x: -6, y: -6, corner: true }, { x: 6, y: -6, corner: true }, { x: -6, y: 6, corner: true }, { x: 6, y: 6, corner: true }];
  for (const [i, x, y, f, z] of [[0, 60, -150, 14, 0.9], [1, 80, -166, 44, 1.25], [2, 60, -150, 128, 0.9], [3, 80, -166, 158, 1.25]]) {
    const g = k.group(`z${i}`, "rig", x, y, { rotation: 8 });
    k.stroke(`zShape${i}`, g, zed.map((p) => { const q = p as { x: number; y: number }; return { x: q.x * z, y: q.y * z, corner: true }; }), pillowLine, 3.6);
    k.animate(g, "y", m.pose([[f, 6], [f + 66, -14], [f + 70, -14], [f + 72, 6]]));
    k.animate(g, "opacity", m.pose([[f, 0], [f + 14, 1], [f + 42, 1], [f + 64, 0]]));
  }
  k.finish();
}
