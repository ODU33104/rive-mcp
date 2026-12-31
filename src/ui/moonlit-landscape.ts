// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pts, pt, lin, rnd, haloFill } from "./scene.js";

// The moon (upper right) is the only key light: ridges and pines are lit on their right faces and the lake mirrors it.
// Depth comes from value (far = pale) and from speed (clouds < mist < trees).
const T = 8;
const MX = 46, MY = -54;

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, warm, loop } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));

  sh.push({ id: "sky", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: lin(-108, 62, col(0.2, 0.07, 10), col(0.34, 0.11), [col(0.55, 0.11, -20), 0.82], col(0.74, 0.09, -60)) });
  for (let i = 0; i < 16; i++) {
    const id = "star" + i, r = i % 5 === 0 ? 3 : 1.8;
    sh.push({ id, type: "ellipse", parent: "window", x: -100 + rnd(i, 1) * 200, y: -102 + rnd(i, 2) * 70, width: r, height: r, fill: { color: "#ffffff" }, opacity: 0.7 });
    loop(id, "opacity", (ph) => 0.55 + 0.4 * s1(ph, 2 + (i % 3), rnd(i, 3)));
  }
  s.shootingStar("meteor", -74, -92, 66, 30, 0.3, 0.9);

  sh.push({ id: "moon-halo", type: "ellipse", parent: "window", x: MX, y: MY, width: 124, height: 124, fill: haloFill(warm(0.95, 0.06, 90), 0.55, 62) });
  loop("moon-halo", ["scaleX", "scaleY"], (ph) => 1.04 + 0.06 * s1(ph));
  sh.push(
    { id: "moon", type: "ellipse", parent: "window", x: MX, y: MY, width: 34, height: 34, fill: lin(-17, 17, "#FFFDF2", warm(0.9, 0.09, 85)) },
    { id: "crater1", type: "ellipse", parent: "window", x: MX - 6, y: MY - 3, width: 8, height: 7, fill: { color: alpha(warm(0.7, 0.08, 75), 0.35) } },
    { id: "crater2", type: "ellipse", parent: "window", x: MX + 5, y: MY + 7, width: 5, height: 5, fill: { color: alpha(warm(0.7, 0.08, 75), 0.3) } },
  );
  // thin clouds drift in front of the moon, slower than everything below
  for (const [i, [x, y, w]] of [[-42, -40, 70], [60, -28, 56]].entries()) {
    const id = "cloud" + i;
    g.push({ id, parent: "window", x, y });
    sh.push(
      { id: id + "a", type: "ellipse", parent: id, x: 0, y: 0, width: w * 1.3, height: 11, fill: soft("#ffffff", 0.2, w * 0.65) },
      { id: id + "b", type: "ellipse", parent: id, x: w * 0.2, y: 6, width: w * 0.8, height: 7, fill: soft("#ffffff", 0.14, w * 0.4) },
    );
    loop(id, "x", (ph) => x + (i ? -11 : 15) * s1(ph, 1, i * 0.3));
  }

  const snow = col(0.9, 0.035, -10);
  sh.push(
    { id: "mountain-far", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(-30, 50, col(0.56, 0.09), col(0.62, 0.08, -30)),
      points: [pt(-112, 26), pt(-72, -14, 5), pt(-48, 4, 3), pt(-18, -30, 5), pt(8, 2, 3), pt(30, -6, 3), pt(66, 22, 6), pt(112, -2), pt(112, 60), pt(-112, 60)] },
    { id: "snow", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: snow }, points: pts([[-18, -29], [-5, -14], [-12, -16], [-15, -9], [-20, -15], [-31, -14]], 1.5) },
    { id: "snow2", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: snow }, opacity: 0.8, points: pts([[-72, -13], [-62, -3], [-69, -5], [-73, -1], [-82, -3]], 1.5) },
    { id: "mountain-near", type: "polygon", parent: "window", x: 0, y: 0, fill: lin(-4, 50, col(0.36, 0.085), col(0.42, 0.08, -20)),
      points: [pt(-112, 14), pt(-80, 2, 6), pt(-38, 40, 8), pt(2, 30, 8), pt(56, 6, 6), pt(112, 36), pt(112, 60), pt(-112, 60)] },
    { id: "ridge-light", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: col(0.56, 0.09, -20) }, opacity: 0.55, points: pts([[56, 8], [112, 36], [112, 44], [72, 28]], 2) },
  );

  // lake: mirror of the sky, with the moon broken into shimmering strokes
  sh.push({ id: "lake", type: "rect", parent: "window", x: 0, y: 79, width: 216, height: 62, fill: lin(-31, 31, col(0.6, 0.085, -45), col(0.32, 0.09), col(0.2, 0.06, 10)) });
  sh.push({ id: "shore-line", type: "rect", parent: "window", x: 0, y: 48.5, width: 216, height: 1.5, fill: { color: alpha(snow, 0.5) } });
  for (let i = 0; i < 6; i++) {
    const id = "reflection" + i, y = 54 + i * 8.5, w = 30 - Math.abs(i - 2) * 4 - i;
    sh.push({ id, type: "rect", parent: "window", x: MX, y, width: w, height: 2.6, cornerRadius: 1.3, fill: { color: warm(0.93, 0.07, 88) }, opacity: 0.75 });
    loop(id, "scaleX", (ph) => 1 + 0.35 * s1(ph, 3, i * 0.29));
    loop(id, "x", (ph) => MX + 4 * s1(ph, 2, i * 0.23));
    loop(id, "opacity", (ph) => 0.6 + 0.3 * s1(ph, 3, i * 0.29 + 0.25) - i * 0.04);
  }
  g.push({ id: "mist", parent: "window", x: 0, y: 49 });
  for (let i = 0; i < 3; i++) {
    const id = "mist" + i, x = -70 + i * 66;
    sh.push({ id, type: "ellipse", parent: "mist", x, y: i % 2 ? 4 : -2, width: 104, height: 17, fill: soft(col(0.86, 0.04, -30), 0.42, 52) });
    loop(id, "x", (ph) => x + 16 * s1(ph, 1, i * 0.34));
  }

  // foreground: two dark headlands with pines, a cabin with one warm window
  const ink = col(0.17, 0.05, 15), lit = col(0.3, 0.065);
  sh.push(
    { id: "bank-left", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: ink }, points: [pt(-112, 62), pt(-74, 66, 14), pt(-30, 92, 18), pt(8, 112), pt(-112, 112)] },
    { id: "bank-right", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: ink }, points: [pt(112, 74), pt(84, 80, 14), pt(52, 112), pt(112, 112)] },
  );
  const trees: Array<[number, number, number]> = [[-98, 66, 1.3], [-79, 70, 1], [-62, 74, 0.72], [-46, 85, 0.55], [94, 80, 1.18], [77, 88, 0.8], [106, 82, 0.8]];
  trees.forEach(([x, y, k], i) => {
    const id = "pine" + i;
    g.push({ id: id + "sway", parent: "window", x, y: y + 6 });
    sh.push(
      { id, type: "polygon", parent: id + "sway", x: 0, y: -6, fill: { color: ink }, points: pts([[0, -44], [7, -29], [3.5, -30], [11, -15], [6, -16], [15, 0], [-15, 0], [-6, -16], [-11, -15], [-3.5, -30], [-7, -29]].map(([a, b]) => [a * k, b * k] as [number, number]), 0.8) },
      { id: id + "lit", type: "polygon", parent: id + "sway", x: 0, y: -6, fill: { color: lit }, points: pts([[0, -43], [6, -30], [2.5, -30.5], [9.5, -16], [4.5, -16.5], [13, -1], [3, -1], [1, -22]].map(([a, b]) => [a * k, b * k] as [number, number]), 0.8) },
    );
    loop(id + "sway", "rotation", (ph) => 1.6 * (s1(ph, 1, -i * 0.11) + 0.25 * s1(ph, 2, -i * 0.11)));
  });
  const glow = warm(0.84, 0.15, 75);
  sh.push(
    { id: "window-glow", type: "ellipse", parent: "window", x: -30, y: 79, width: 40, height: 34, fill: soft(glow, 0.55, 20) },
    { id: "cabin", type: "polygon", parent: "window", x: -31, y: 82, fill: { color: ink }, points: pts([[-12, 12], [-12, -3], [0, -13], [12, -3], [12, 12]], 1.5) },
    { id: "cabin-roof", type: "polygon", parent: "window", x: -31, y: 82, closed: false, stroke: { color: lit, thickness: 3, cap: "round", join: "round" }, points: pts([[0, -13], [13, -2.5]]) },
    { id: "cabin-window", type: "rect", parent: "window", x: -30, y: 84, width: 7, height: 7, cornerRadius: 1.5, fill: { color: glow } },
  );
  loop("window-glow", "opacity", (ph) => 0.85 + 0.15 * s1(ph, 5) * s1(ph, 2, 0.2));
  // fireflies over the near bank
  for (let i = 0; i < 3; i++) {
    const id = "firefly" + i, x = -86 + i * 33, y = 62 + (i % 2) * 17;
    sh.push({ id, type: "ellipse", parent: "window", x, y, width: 7, height: 7, fill: soft(warm(0.93, 0.16, 105), 1, 3.5) });
    loop(id, "x", (ph) => x + 6 * s1(ph, 1, i * 0.37));
    loop(id, "y", (ph) => y + 4 * s1(ph, 2, i * 0.21));
    loop(id, "opacity", (ph) => 0.5 + 0.5 * s1(ph, 3, i * 0.33));
  }
  s.finish();
};
