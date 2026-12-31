// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pts, pt, lin, swell, sm, wrap1, clamp01, haloFill } from "./scene.js";

// Sunset sea. Every water layer is a repeating edge that travels a whole number of wavelengths per loop, so it flows
// without a seam; nearer layers are bigger and faster. The sun (right of centre) lights sky, path and boat.
const T = 6;
const SX = 34, SY = -8;

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, warm, loop, ramp } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));
  const gold = warm(0.92, 0.11, 80), coral = warm(0.76, 0.15, 40);

  sh.push({ id: "sky", type: "rect", parent: "window", x: 0, y: -50, width: 216, height: 120, fill: lin(-58, 58, col(0.38, 0.11, 45), col(0.58, 0.11, 15), [coral, 0.82], gold) });
  sh.push({ id: "sun-glow", type: "ellipse", parent: "window", x: SX, y: SY, width: 180, height: 180, fill: haloFill(gold, 0.95, 90) });
  loop("sun-glow", ["scaleX", "scaleY"], (ph) => 1.03 + 0.05 * s1(ph));
  sh.push({ id: "sun", type: "ellipse", parent: "window", x: SX, y: SY, width: 46, height: 46, fill: lin(-23, 23, "#FFFCEB", warm(0.86, 0.15, 70)) });
  for (const [i, [x, y, w]] of [[-52, -66, 62], [56, -48, 48], [-10, -32, 40]].entries()) {
    const id = "cloud" + i;
    g.push({ id, parent: "window", x, y });
    sh.push(
      { id: id + "a", type: "rect", parent: id, x: 0, y: 0, width: w, height: 9, cornerRadius: 4.5, fill: { color: alpha(warm(0.9, 0.08, 40), 0.55) } },
      { id: id + "b", type: "ellipse", parent: id, x: -w * 0.1, y: -4, width: w * 0.45, height: 14, fill: { color: alpha(warm(0.9, 0.08, 40), 0.55) } },
    );
    loop(id, "x", (ph) => x + (6 + i * 3) * s1(ph, 1, i * 0.31));
  }
  for (let i = 0; i < 2; i++) {
    const id = "gull" + i, x = -62 + i * 18, y = -40 + i * 9, k = 1 - i * 0.3;
    g.push({ id, parent: "window", x, y });
    sh.push({ id: id + "w", type: "polygon", parent: id, x: 0, y: 0, closed: false, stroke: { color: col(0.28, 0.07, 30), thickness: 1.8 * k, cap: "round", join: "round" }, points: pts([[-7 * k, -2], [0, 2], [7 * k, -2]], 3) });
    loop(id, "x", (ph) => x + 9 * s1(ph, 1, i * 0.1));
    loop(id, "y", (ph) => y + 3 * s1(ph, 1, i * 0.1 + 0.25));
    loop(id + "w", "scaleY", (ph) => 0.6 + 0.8 * s1(ph, 6, i * 0.2));
  }
  sh.push({ id: "island", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: col(0.42, 0.08, 35) }, points: [pt(-112, 10), pt(-112, -6), pt(-84, -14, 12), pt(-58, -2, 10), pt(-42, 10)] });
  sh.push({ id: "horizon", type: "rect", parent: "window", x: 0, y: 59, width: 216, height: 102, fill: lin(-51, 51, col(0.72, 0.1, -10), col(0.5, 0.1), col(0.3, 0.085, 15)) });

  g.push({ id: "sea", parent: "window", x: 0, y: 0 });
  // path of light on the water
  for (let i = 0; i < 7; i++) {
    const id = "reflection" + i, y = 13 + i * 8 + i * i * 0.5, w = 34 - (i % 3) * 8 + i * 2;
    sh.push({ id, type: "rect", parent: "sea", x: SX, y, width: w, height: 2 + i * 0.25, cornerRadius: 1.5, fill: { color: gold }, z: 40 + i * 0.1 });
    loop(id, "scaleX", (ph) => 1 + 0.4 * s1(ph, 3, i * 0.31));
    loop(id, "x", (ph) => SX + 6 * s1(ph, 2, i * 0.27));
    loop(id, "opacity", (ph) => 0.62 + 0.35 * s1(ph, 3, i * 0.31 + 0.25));
  }
  // back to front: [y, height, wavelength, direction, lightness]; z interleaves boat and fish between layers
  const layers: Array<[number, number, number, number, number, number]> = [[24, 2.5, 36, 1, 0.56, 10], [42, 4, 56, -1, 0.49, 41], [66, 6, 84, 1, 0.41, 50], [90, 8, 120, -1, 0.31, 70]];
  layers.forEach(([y, hgt, length, dir, L, z], i) => {
    const id = "wave" + i;
    g.push({ id, parent: "sea", x: 0, y });
    sh.push({ id: id + "water", type: "polygon", parent: id, x: 0, y: 0, z, fill: lin(-hgt, 44, col(L + 0.07, 0.1, -12 + i * 8), col(L - 0.1, 0.085, 12)), points: swell(0, hgt, length, 120 - y) });
    const crest = swell(0, hgt, length, 0).slice(0, -2);
    sh.push({ id: id + "crest", type: "polygon", parent: id, x: 0, y: 0, z: z + 0.5, closed: false, points: crest, stroke: { color: alpha(warm(0.95, 0.06, 70), 0.3 + i * 0.1), thickness: 1 + i * 0.35, cap: "round", join: "round" } });
    ramp(id, "x", 0, dir * length * (i === 0 ? 1 : i === 3 ? 1 : 1));
    loop(id, "y", (ph) => y + (1 + i * 0.7) * s1(ph, 2, i * 0.27));
  });

  // sailboat riding the second swell
  g.push({ id: "boat", parent: "sea", x: -46, y: 32 });
  const zb = 42;
  sh.push(
    { id: "mast", type: "rect", parent: "boat", x: 0, y: -19, width: 1.8, height: 38, cornerRadius: 1, fill: { color: col(0.25, 0.05, 30) }, z: zb },
    { id: "sail-main", type: "polygon", parent: "boat", x: 0, y: 0, z: zb, fill: lin(-38, -4, "#FFFFFF", warm(0.86, 0.09, 60)), points: [pt(2, -37, 1), pt(20, -7, 3), pt(2, -6, 1)] },
    { id: "sail-jib", type: "polygon", parent: "boat", x: 0, y: 0, z: zb, fill: { color: warm(0.8, 0.14, 40) }, points: [pt(-2, -30, 1), pt(-2, -7, 1), pt(-15, -6, 3)] },
    { id: "hull", type: "polygon", parent: "boat", x: 0, y: 0, z: zb, fill: { color: col(0.24, 0.07, 25) }, points: [pt(-20, -3, 2), pt(23, -3, 2), pt(14, 8, 5), pt(-13, 8, 5)] },
  );
  loop("boat", "y", (ph) => 33 + 3 * s1(ph, 2, 0.1));
  loop("boat", "rotation", (ph) => 4.5 * s1(ph, 2, 0.35));

  // the event: a fish clears the water once per loop, with a splash going out and coming back in
  const at = 0.28, span = 1.1 / T, FX = -20, FY = 76, DX = 54, H = 50;
  const u = (ph: number) => wrap1(ph - at);
  const q = (ph: number) => { const v = u(ph); return v < span ? v / span : 1 - sm((v - span - 0.12) / 0.3); };
  g.push({ id: "fish", parent: "sea", x: FX, y: FY, opacity: 0 });
  const zf = 60;
  sh.push(
    { id: "fish-tail", type: "polygon", parent: "fish", x: 0, y: 0, z: zf, fill: { color: warm(0.66, 0.17, 35) }, points: pts([[-9, 0], [-18, -7], [-15, 0], [-18, 7]], 1.5) },
    { id: "fish-body", type: "polygon", parent: "fish", x: 0, y: 0, z: zf, fill: lin(-7, 7, warm(0.7, 0.17, 35), warm(0.82, 0.15, 65), "#FFF4DC"), points: [pt(13, 0, 4), pt(3, -7, 9), pt(-11, 0, 2), pt(3, 7, 9)] },
    { id: "fish-eye", type: "ellipse", parent: "fish", x: 7, y: -2, width: 3, height: 3, fill: { color: col(0.2, 0.04) }, z: zf },
  );
  loop("fish", "x", (ph) => FX + DX * q(ph));
  loop("fish", "y", (ph) => FY - H * 4 * q(ph) * (1 - q(ph)));
  loop("fish", "rotation", (ph) => (Math.atan2(-H * 4 * (1 - 2 * q(ph)), DX) * 180) / Math.PI);
  loop("fish", "opacity", (ph) => { const v = u(ph) / span; return v < 1 ? sm(v / 0.1) * (1 - sm((v - 0.9) / 0.1)) : 0; });
  for (const [i, [x, t0]] of [[FX, 0], [FX + DX, span * 0.93]].entries()) {
    const id = "splash" + i, life = (ph: number) => clamp01(wrap1(ph - at - t0) / 0.14);
    g.push({ id, parent: "sea", x, y: FY - 3, opacity: 0 });
    sh.push({ id: id + "ring", type: "ellipse", parent: id, x: 0, y: 0, width: 28, height: 8, stroke: { color: "#ffffff", thickness: 1.8 }, z: zf + 1 });
    for (let j = 0; j < 3; j++) sh.push({ id: id + "drop" + j, type: "ellipse", parent: id, x: (j - 1) * 8, y: -8 - (j === 1 ? 6 : 0), width: 3.5, height: 3.5, fill: { color: "#ffffff" }, z: zf + 1 });
    loop(id, ["scaleX", "scaleY"], (ph) => 0.3 + 1.1 * sm(life(ph)) * (1 - sm((wrap1(ph - at - t0) - 0.2) / 0.3)));
    loop(id, "opacity", (ph) => { const v = life(ph); return v < 1 ? sm(v / 0.12) * (1 - sm(v)) : 0; });
  }
  s.finish();
};
