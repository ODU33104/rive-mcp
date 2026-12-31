// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pts, pt, cv, lin, rnd, sm, wrap1, clamp01, haloFill } from "./scene.js";

// An autumn evening with a low sun on the left. Leaves fall at three depths (nearer = larger and faster) and are
// carried back up while transparent. Once per loop the big leaf in front flips over to show its pale underside.
const T = 8;
const BACK = 0.14; // share of a fall cycle spent on the hidden rewind

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, warm, loop } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));
  const red = col(0.62, 0.17, -38), orange = col(0.72, 0.16, -18), yellow = col(0.85, 0.15, 12), deep = col(0.45, 0.13, -40);

  sh.push({ id: "sky", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: lin(-108, 76, col(0.66, 0.08, 150), col(0.86, 0.06, 40), col(0.93, 0.08, 5), col(0.8, 0.13, -25)) });
  sh.push({ id: "sun-glow", type: "ellipse", parent: "window", x: -46, y: 20, width: 170, height: 170, fill: haloFill("#FFFBE6", 0.95, 85) });
  loop("sun-glow", ["scaleX", "scaleY"], (ph) => 1.02 + 0.05 * s1(ph));
  sh.push({ id: "sun", type: "ellipse", parent: "window", x: -46, y: 20, width: 34, height: 34, fill: { color: "#FFF8DC" } });
  for (let i = 0; i < 3; i++) {
    const id = "ray" + i;
    g.push({ id, parent: "window", x: -46, y: 20, rotation: 68 + i * 30 });
    sh.push({ id: id + "beam", type: "polygon", parent: id, x: 0, y: 0, fill: lin(0, -150, alpha("#FFF6D0", 0.32), alpha("#FFF6D0", 0)), points: pts([[0, 0], [-15, -160], [15, -160]]) });
    loop(id, "rotation", (ph) => 68 + i * 30 + 4 * s1(ph, 1, i * 0.33));
  }
  sh.push(
    { id: "hill-far", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(30, 80, col(0.72, 0.08, -12), col(0.66, 0.09, -20)), points: [pt(-112, 56), cv(-64, 36, 0, 24), cv(-8, 58, 0, 24), cv(54, 32, 0, 28), pt(112, 50), pt(112, 112), pt(-112, 112)] },
    { id: "hill-near", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(50, 108, col(0.58, 0.12, -28), col(0.46, 0.11, -40)), points: [pt(-112, 66), cv(-56, 74, 0, 24), cv(10, 62, 0, 28), cv(72, 72, 0, 24), pt(112, 62), pt(112, 112), pt(-112, 112)] },
    { id: "ground", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(78, 108, col(0.42, 0.09, -30), col(0.28, 0.06, -35)), points: [pt(-112, 90), cv(-40, 82, 0, 30), cv(40, 92, 0, 28), pt(112, 80), pt(112, 112), pt(-112, 112)] },
  );
  // small round trees on the hills
  for (const [i, [x, y, r, c]] of [[-88, 42, 11, orange], [-74, 47, 8, red], [38, 34, 9, yellow], [52, 30, 12, orange]].entries() as IterableIterator<[number, [number, number, number, string]]>) {
    sh.push(
      { id: "far-trunk" + i, type: "rect", parent: "window", x, y: y + r, width: 2, height: r * 1.4, fill: { color: col(0.42, 0.06, -20) } },
      { id: "far-tree" + i, type: "ellipse", parent: "window", x, y, width: r * 1.7, height: r * 2.1, fill: lin(-r, r, c, col(0.6, 0.12, -30)) },
    );
  }
  // fallen leaves on the ground
  for (let i = 0; i < 12; i++) sh.push({ id: "litter" + i, type: "ellipse", parent: "window", x: -100 + i * 18 + rnd(i, 8) * 8, y: 90 + rnd(i, 9) * 14, width: 11, height: 5, rotation: rnd(i, 10) * 90 - 45, fill: { color: [red, orange, yellow, deep][i % 4] } });

  // framing tree on the right: trunk, limb and a swaying crown
  const bark = col(0.3, 0.055, -35);
  sh.push(
    { id: "trunk", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: bark }, points: [pt(86, -80, 6), pt(98, -82, 6), pt(94, -10, 20), pt(100, 70, 14), pt(112, 112), pt(70, 112), pt(82, 80, 16), pt(84, 4, 24)] },
    { id: "limb", type: "polygon", parent: "window", x: 0, y: 0, closed: false, stroke: { color: bark, thickness: 5, cap: "round", join: "round" }, points: [pt(92, -46), pt(62, -66, 14), pt(20, -76)] },
    { id: "trunk-light", type: "polygon", parent: "window", x: 0, y: 0, closed: false, stroke: { color: alpha("#FFE2A8", 0.5), thickness: 2, cap: "round" }, points: [pt(85, -34), pt(85, 6, 24), pt(83, 76, 16), pt(75, 106)] },
  );
  const crown: Array<[number, number, number, number, string]> = [[92, -94, 70, 52, deep], [52, -98, 62, 40, red], [106, -60, 40, 46, red], [20, -102, 46, 30, orange], [76, -80, 46, 34, orange], [44, -82, 30, 22, yellow]];
  crown.forEach(([x, y, w, h, c], i) => {
    const id = "crown" + i;
    sh.push({ id, type: "ellipse", parent: "window", x, y, width: w, height: h, fill: { color: c } });
    loop(id, "x", (ph) => x + 2.5 * s1(ph, 2, -i * 0.09));
    loop(id, "y", (ph) => y + 1.5 * s1(ph, 2, -i * 0.09 + 0.25));
  });

  const blade = [cv(0, -12, 18, 5), cv(9, -3, 95, 7), cv(0, 12, 205, 6), cv(-9, -3, -95, 7)];
  const colors = [orange, red, yellow, orange, red, yellow, orange, red, orange];
  // [x, size, falls per loop, start phase]; leaf8 is the hero in front
  const leaves: Array<[number, number, number, number]> = [
    [-72, 0.45, 1, 0.1], [-8, 0.5, 1, 0.55], [46, 0.45, 1, 0.82], [-54, 0.75, 1, 0.47], [22, 0.8, 1, 0.12], [62, 0.7, 1, 0.38], [-86, 1.05, 2, 0.6], [44, 1.1, 2, 0.05], [-18, 1.75, 1, 0.3],
  ];
  leaves.forEach(([x0, k, falls, p0], i) => {
    const id = "leaf" + i, hero = i === 8, c = colors[i];
    g.push({ id: "fall" + i, parent: "window", x: 0, y: 0 }, { id, parent: "fall" + i, x: x0, y: -130 });
    g.push({ id: id + "flip", parent: id, x: 0, y: 0, scaleX: k, scaleY: k });
    sh.push({ id: id + "blade", type: "polygon", parent: id + "flip", x: 0, y: 0, points: blade, fill: lin(-12, 12, i % 3 === 2 ? col(0.93, 0.11, 18) : col(0.82, 0.14, i % 3 ? -25 : -5), c) });
    if (hero) {
      sh.push({ id: id + "under", type: "polygon", parent: id + "flip", x: 0, y: 0, points: blade, fill: lin(-12, 12, "#FFF3C9", col(0.84, 0.11, 10)), opacity: 0 });
    }
    if (k >= 0.7) {
      const vein = { color: alpha("#FFF4D6", 0.75), thickness: 1, cap: "round" as const };
      sh.push(
        { id: id + "vein", type: "polygon", parent: id + "flip", x: 0, y: 0, closed: false, stroke: vein, points: pts([[0, -8], [0, 16]]) },
        { id: id + "veinL", type: "polygon", parent: id + "flip", x: 0, y: 0, closed: false, stroke: { ...vein, thickness: 0.8 }, points: pts([[-5, -4], [0, 2], [5, -4]]) },
      );
    }
    const u = (ph: number) => wrap1(falls * ph + p0);
    const depth = hero ? 92 : 88 + 8 * k; // how far down this layer lands
    loop(id, "y", (ph) => { const v = u(ph); return v < 1 - BACK ? -128 + (depth + 128) * (v / (1 - BACK)) : depth - (depth + 128) * sm((v - (1 - BACK)) / BACK); });
    const amp = 8 + 9 * k, n = falls * 2;
    loop(id, "x", (ph) => x0 + amp * s1(ph, n, rnd(i, 2)));
    loop(id, "rotation", (ph) => (i % 2 ? 24 : -24) + 38 * Math.cos(TAU * (n * ph + rnd(i, 2))));
    loop(id, "opacity", (ph) => { const v = u(ph); return v >= 1 - BACK ? 0 : sm(v / 0.05) * (1 - sm((v - (1 - BACK - 0.09)) / 0.09)) * (k < 0.6 ? 0.7 : 1); });
    if (!hero) loop(id + "flip", "scaleX", (ph) => k * (0.7 + 0.3 * s1(ph, falls * (1 + (i % 2)), rnd(i, 5))));
    else {
      // one full turn-over while the leaf crosses the middle of the window, then turn back
      const turn = (ph: number) => { const v = u(ph); return sm((v - 0.32) / 0.14) - sm((v - 0.58) / 0.14); };
      const face = (ph: number) => Math.cos(Math.PI * turn(ph));
      loop(id + "flip", "scaleX", (ph) => k * face(ph));
      loop(id + "flip", "scaleY", (ph) => k * (1 + 0.18 * Math.sin(Math.PI * clamp01(turn(ph)))));
      loop(id + "under", "opacity", (ph) => sm((0.06 - face(ph)) / 0.12), 0.01);
    }
  });
  // glint as the hero leaf turns its underside to the sun (phase where u = 0.46)
  const at = wrap1(0.46 - 0.3);
  g.push({ id: "glint", parent: "window", x: 2, y: -12, opacity: 0 });
  sh.push({ id: "glint-star", type: "polygon", parent: "glint", x: 0, y: 0, fill: { color: "#FFFFFF" }, points: pts([[0, -10], [2.2, -2.2], [10, 0], [2.2, 2.2], [0, 10], [-2.2, 2.2], [-10, 0], [-2.2, -2.2]], 1) });
  const life = (ph: number) => wrap1(ph - at) / 0.09;
  loop("glint", "opacity", (ph) => (life(ph) < 1 ? Math.sin(Math.PI * life(ph)) : 0));
  loop("glint", ["scaleX", "scaleY"], (ph) => 0.4 + 0.8 * (life(ph) < 1 ? Math.sin(Math.PI * life(ph)) : 0));
  s.finish();
};
