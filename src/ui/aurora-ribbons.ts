// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pts, pt, cv, lin, rnd, type Pt } from "./scene.js";

// Each curtain is a repeating wave that travels one wavelength per loop (seamless), bright along its lower hem and
// fading upward. The curtains are the light source: snow and lake pick up their colour.
const T = 8;

/** Curtain between a wavy hem and a fading top edge, both with the same wavelength. */
function curtain(length: number, height: number, depth: number, skew: number): { body: Pt[]; hem: Pt[] } {
  const n = Math.ceil((112 + length) / length), half = length / 2;
  const hem: Pt[] = [], top: Pt[] = [];
  for (let i = -n; i <= n; i++) {
    const x = i * length;
    hem.push(cv(x, height, 0, half * 0.5));
    if (i < n) hem.push(cv(x + half, -height, 0, half * 0.5));
  }
  for (let i = n; i >= -n; i--) {
    const x = i * length + skew;
    if (i < n) top.push(cv(x + half, -height - depth * 1.15, 180, half * 0.45));
    top.push(cv(x, height - depth * 0.75, 180, half * 0.45));
  }
  return { body: [...hem, ...top], hem };
}

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, loop, ramp } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));

  sh.push({ id: "sky", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: lin(-108, 70, col(0.15, 0.05, 80), col(0.23, 0.07, 55), col(0.4, 0.08, 10)) });
  for (let i = 0; i < 18; i++) {
    const id = "star" + i, r = i % 6 === 0 ? 3 : 1.7;
    sh.push({ id, type: "ellipse", parent: "window", x: -102 + rnd(i, 1) * 204, y: -102 + rnd(i, 2) * 130, width: r, height: r, fill: { color: "#ffffff" }, opacity: 0.6 });
    loop(id, "opacity", (ph) => 0.5 + 0.4 * s1(ph, 2 + (i % 3), rnd(i, 3)));
  }
  // back to front: [y, wavelength, height, depth, hue offset, opacity, direction]
  const layers: Array<[number, number, number, number, number, number, number]> = [
    [-56, 150, 11, 40, 110, 0.55, -1], [-28, 112, 15, 62, 45, 0.7, 1], [-6, 168, 19, 70, -15, 0.85, -1], [22, 96, 9, 40, -55, 0.65, 1],
  ];
  layers.forEach(([y, length, height, depth, dh, a, dir], i) => {
    const id = "ribbon" + i, { body, hem } = curtain(length, height, depth, depth * 0.22);
    g.push({ id, parent: "window", x: 0, y });
    g.push({ id: id + "flow", parent: id, x: 0, y: 0 });
    sh.push(
      { id: id + "glow", type: "polygon", parent: id + "flow", x: 0, y: 0, points: body, opacity: a,
        fill: lin(-height - depth, height, col(0.6, 0.15, dh + 60, 0.02), col(0.7, 0.17, dh + 25, 0.3), [col(0.83, 0.17, dh, 0.85), 0.92], col(0.9, 0.1, dh - 20, 0.5)) },
      { id: id + "hem", type: "polygon", parent: id + "flow", x: 0, y: 0, closed: false, points: hem, stroke: { color: col(0.95, 0.09, dh - 10, a * 0.55), thickness: 1.3, cap: "round", join: "round" } },
    );
    // upright rays ride along with the curtain
    const n = Math.ceil((112 + length) / length);
    for (let k = -n; k < n; k++) for (let j = 0; j < 3; j++) {
      const x = k * length + (length * (j + 0.3)) / 3, w = 5 + 5 * rnd(j, i), hh = depth * (0.55 + 0.35 * rnd(j + 3, i));
      const yy = height * Math.cos((TAU * (x - k * length)) / length);
      sh.push({ id: `${id}ray${k + n}_${j}`, type: "rect", parent: id + "flow", x, y: yy - hh / 2, width: w, height: hh, cornerRadius: w / 2, fill: lin(-hh / 2, hh / 2, col(0.85, 0.12, dh, 0), col(0.93, 0.11, dh, 0.28 * a)) });
    }
    ramp(id + "flow", "x", 0, dir * length);
    loop(id, "y", (ph) => y + 5 * s1(ph, 1, i * 0.23));
    loop(id, "scaleY", (ph) => 1 + 0.13 * s1(ph, 1, i * 0.29 + 0.1) + 0.05 * s1(ph, 2, i * 0.11));
    loop(id + "glow", "opacity", (ph) => a * (0.85 + 0.15 * s1(ph, 2, i * 0.31)));
  });
  s.shootingStar("meteor", 88, -94, -62, 34, 0.55, 0.9);

  // far snow range, lake with the glow mirrored in it, near pine shore
  const snow = col(0.82, 0.055, 0);
  sh.push(
    { id: "range", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(28, 64, col(0.42, 0.07, 30), col(0.3, 0.06, 45)), points: [pt(-112, 52), pt(-78, 32, 4), pt(-54, 46, 3), pt(-22, 27, 4), pt(12, 52, 4), pt(46, 36, 4), pt(70, 48, 3), pt(92, 34, 4), pt(112, 46), pt(112, 66), pt(-112, 66)] },
    { id: "snow0", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: snow }, points: pts([[-22, 28], [-9, 37], [-16, 36], [-21, 41], [-26, 35], [-35, 36]], 1.2) },
    { id: "snow1", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: snow }, points: pts([[-78, 33], [-68, 39], [-75, 39], [-80, 43], [-88, 39]], 1.2) },
    { id: "snow2", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: snow }, points: pts([[46, 37], [56, 43], [49, 42], [44, 46], [36, 42]], 1.2) },
    { id: "lake", type: "rect", parent: "window", x: 0, y: 86, width: 216, height: 48, fill: lin(-24, 24, col(0.42, 0.09, -5), col(0.2, 0.06, 50)) },
  );
  for (let i = 0; i < 6; i++) {
    const id = "reflection" + i, x = -52 + rnd(i, 7) * 104, y = 68 + i * 7;
    sh.push({ id, type: "ellipse", parent: "window", x, y, width: 62 - i * 3, height: 4.5, fill: soft(col(0.85, 0.16, i % 2 ? 40 : -20), 0.85, 31 - i * 1.5) });
    loop(id, "x", (ph) => x + 12 * s1(ph, 1, i * 0.21));
    loop(id, "scaleX", (ph) => 1 + 0.3 * s1(ph, 2, i * 0.33));
  }
  const ink = col(0.13, 0.035, 60);
  sh.push(
    { id: "shore-left", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: ink }, points: [pt(-112, 70), pt(-70, 76, 14), pt(-28, 112), pt(-112, 112)] },
    { id: "shore-right", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: ink }, points: [pt(112, 64), pt(78, 76, 16), pt(20, 112), pt(112, 112)] },
    { id: "shore-light", type: "polygon", parent: "window", x: 0, y: 0, closed: false, stroke: { color: alpha(col(0.8, 0.12, -10), 0.45), thickness: 1.5, cap: "round" }, points: [pt(22, 110), pt(78, 76, 16), pt(108, 65)] },
  );
  const trees: Array<[number, number, number]> = [[-97, 76, 1.45], [-78, 80, 1], [-61, 86, 0.65], [96, 74, 1.6], [76, 82, 1.05], [59, 92, 0.7]];
  trees.forEach(([x, y, k], i) => {
    const id = "pine" + i;
    g.push({ id: id + "sway", parent: "window", x, y: y + 4 });
    sh.push({ id, type: "polygon", parent: id + "sway", x: 0, y: -4, fill: { color: ink }, points: pts([[0, -44], [7, -29], [3.5, -30], [11, -15], [6, -16], [15, 2], [-15, 2], [-6, -16], [-11, -15], [-3.5, -30], [-7, -29]].map(([a, b]) => [a * k, b * k] as [number, number]), 0.8) });
    loop(id + "sway", "rotation", (ph) => 1.3 * s1(ph, 1, -i * 0.13));
  });
  s.finish();
};
