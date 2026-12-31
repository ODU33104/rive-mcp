// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pts, pt, lin, rnd, sm, wrap1, haloFill } from "./scene.js";

// Evening lights out of focus: a far haze, a middle field and a few big near discs (rim brighter than centre, like a
// real lens). A string of lamps hangs in front; once per loop one lamp flares into a star.
const T = 6;

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, warm, loop } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));
  const amber = warm(0.85, 0.15, 75), rose = col(0.76, 0.17, 65), cool = col(0.8, 0.12, -70), main = col(0.72, 0.17);
  const colors = [amber, rose, main, cool, amber, main];

  sh.push({ id: "night", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: lin(-108, 108, col(0.15, 0.05, -10), col(0.24, 0.09), col(0.36, 0.11, 45)) });
  sh.push({ id: "street-glow", type: "ellipse", parent: "window", x: 10, y: 92, width: 280, height: 280, fill: haloFill(warm(0.68, 0.15, 50), 0.75, 140) });
  loop("street-glow", "opacity", (ph) => 0.85 + 0.15 * s1(ph));
  // dark roofline so the lights have somewhere to be
  sh.push({ id: "skyline", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: col(0.14, 0.045, 5) }, opacity: 0.75,
    points: pts([[-112, 62], [-88, 62], [-88, 48], [-66, 48], [-66, 70], [-40, 70], [-40, 56], [-26, 46], [-12, 56], [-12, 76], [20, 76], [20, 54], [44, 54], [44, 66], [70, 66], [70, 42], [90, 42], [90, 60], [112, 60], [112, 112], [-112, 112]], 2) });

  for (let i = 0; i < 16; i++) {
    const id = "far" + i, x = -96 + rnd(i, 1) * 192, y = 20 + rnd(i, 2) * 80, d = 5 + rnd(i, 3) * 6;
    sh.push({ id, type: "ellipse", parent: "window", x, y, width: d, height: d, fill: { color: colors[i % 6] }, opacity: 0.4 });
    loop(id, "opacity", (ph) => 0.45 + 0.3 * s1(ph, 1 + (i % 3), rnd(i, 4)));
  }
  // drifting discs: [x, y, size, colour, rise]; group names light0..14 are the public handles
  const discs: Array<[number, number, number, number, number]> = [
    [-76, 30, 22, 0, 12], [-44, -8, 16, 1, 9], [-12, 40, 26, 2, 13], [26, 10, 18, 3, 10], [58, 34, 24, 4, 12],
    [82, -6, 15, 5, 8], [-88, -22, 13, 3, 8], [44, -30, 12, 1, 7], [-30, 66, 32, 4, 16], [36, 68, 28, 5, 15],
    [-62, 72, 46, 2, 22], [70, 74, 52, 0, 24], [4, 4, 11, 0, 7], [-8, -26, 9, 5, 6], [86, 40, 14, 1, 9],
  ];
  discs.forEach(([x, y, d, ci, rise], i) => {
    const id = "light" + i, c = colors[ci], near = d > 40;
    g.push({ id, parent: "window", x, y });
    sh.push(
      { id: id + "disc", type: "ellipse", parent: id, x: 0, y: 0, width: d, height: d, fill: { gradient: { type: "radial", start: { x: 0, y: 0 }, end: { x: d / 2, y: 0 }, stops: [{ color: alpha(c, near ? 0.2 : 0.5), position: 0 }, { color: alpha(c, near ? 0.3 : 0.62), position: 0.82 }, { color: alpha(c, near ? 0.55 : 0.85), position: 0.95 }, { color: alpha(c, 0), position: 1 }] } } },
      { id: id + "bloom", type: "ellipse", parent: id, x: 0, y: 0, width: d * 1.9, height: d * 1.9, fill: soft(c, near ? 0.16 : 0.26, d * 0.95) },
    );
    loop(id, "x", (ph) => x + rise * 0.45 * s1(ph, 1, rnd(i, 1)));
    loop(id, "y", (ph) => y + rise * 0.7 * s1(ph, 1, rnd(i, 2)));
    loop(id, ["scaleX", "scaleY"], (ph) => 1 + 0.1 * s1(ph, 1 + (i % 2), rnd(i, 3)));
    loop(id, "opacity", (ph) => 0.7 + 0.3 * s1(ph, 1 + (i % 3), rnd(i, 5)));
  });

  // festoon across the top; each lamp hangs from the wire and glows in turn
  const sag = (x: number) => -84 + 30 * (1 - ((x - 6) / 118) ** 2);
  sh.push({ id: "wire", type: "polygon", parent: "window", x: 0, y: 0, closed: false, stroke: { color: col(0.1, 0.03), thickness: 1.8, cap: "round", join: "round" }, points: Array.from({ length: 13 }, (_, i) => { const x = -112 + i * (236 / 12); return pt(x, sag(x), 8); }) });
  const HERO = 4;
  for (let i = 0; i < 7; i++) {
    const id = "lamp" + i, x = -90 + i * 30, y = sag(x), c = i % 3 === 1 ? rose : amber;
    g.push({ id, parent: "window", x, y });
    sh.push(
      { id: id + "halo", type: "ellipse", parent: id, x: 0, y: 11, width: 40, height: 40, fill: soft(c, 0.55, 20) },
      { id: id + "cap", type: "rect", parent: id, x: 0, y: 3, width: 6, height: 6, cornerRadius: 1.5, fill: { color: col(0.14, 0.03) } },
      { id: id + "bulb", type: "ellipse", parent: id, x: 0, y: 11, width: 10, height: 12, fill: lin(-6, 6, "#FFFDF0", c) },
    );
    loop(id, "rotation", (ph) => 5 * s1(ph, 1, i * 0.13) + 2 * s1(ph, 2, i * 0.21));
    loop(id + "halo", "opacity", (ph) => 0.75 + 0.25 * s1(ph, 2, -i / 7));
  }
  const hx = -90 + HERO * 30, at = 0.4;
  const flare = (ph: number) => { const v = wrap1(ph - at) / 0.17; return v < 1 ? sm(v / 0.35) * (1 - sm((v - 0.35) / 0.65)) : 0; };
  g.push({ id: "flare", parent: "window", x: hx, y: sag(hx) + 11, opacity: 0 });
  sh.push(
    { id: "flare-glow", type: "ellipse", parent: "flare", x: 0, y: 0, width: 66, height: 66, fill: soft("#FFF4D0", 0.85, 33) },
    { id: "flare-star", type: "polygon", parent: "flare", x: 0, y: 0, fill: { color: "#FFFFFF" }, points: pts([[0, -26], [2.4, -2.4], [26, 0], [2.4, 2.4], [0, 26], [-2.4, 2.4], [-26, 0], [-2.4, -2.4]], 1) },
  );
  loop("flare", "opacity", flare);
  loop("flare", ["scaleX", "scaleY"], (ph) => 0.3 + 0.8 * flare(ph));
  loop("flare", "rotation", (ph) => 35 * sm(wrap1(ph - at) / 0.17) * (1 - sm((wrap1(ph - at) - 0.3) / 0.4)));
  s.finish();
};
