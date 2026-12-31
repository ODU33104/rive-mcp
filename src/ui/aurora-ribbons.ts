// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { alpha } from "./kit.js";
import { stage, TAU, pts, pt, lin, rnd, sm } from "./scene.js";

// Aurora as hanging light curtains: a meandering lower edge that is sharp and green, with thin upright rays climbing
// from it and dissolving into purple. Rays flicker in a travelling pattern; the ground is only a dark silhouette.
const T = 8;

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, loop } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));

  sh.push({ id: "sky", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: lin(-108, 100, col(0.13, 0.04, 75), col(0.19, 0.055, 55), col(0.34, 0.07, 0)) });
  for (let i = 0; i < 24; i++) {
    const id = "star" + i, r = i % 7 === 0 ? 2.8 : 1.5;
    sh.push({ id, type: "ellipse", parent: "window", x: -102 + rnd(i, 1) * 204, y: -102 + rnd(i, 2) * 160, width: r, height: r, fill: { color: "#ffffff" }, opacity: 0.6 });
    loop(id, "opacity", (ph) => 0.5 + 0.4 * s1(ph, 2 + (i % 3), rnd(i, 3)));
  }

  // Lower edge of each curtain. The near one is two overlapping folds with loose ends, so it cannot read as a hill.
  type Fold = { edge: (x: number) => number; x0: number; x1: number; lit: (x: number) => number };
  const bands: Array<{ folds: Fold[]; height: number; a: number; phase: number }> = [
    // far curtain: higher, smaller, fainter
    { height: 54, a: 0.55, phase: 0.45, folds: [{ edge: (x) => -44 + 9 * Math.sin((x + 8) / 31) + x * 0.1, x0: -116, x1: 112, lit: (x) => 0.3 + 0.7 * sm((60 - x) / 120) }] },
    { height: 92, a: 1, phase: 0, folds: [
      // behind: comes out of the fold and runs off to the right
      { edge: (x) => 8 + 15 * Math.sin((x + 2) / 30), x0: -40, x1: 114, lit: (x) => sm((x + 40) / 55) },
      // in front: enters from the left and curls up into the fold
      { edge: (x) => 43 + 6 * Math.sin(x / 19) - 24 * sm((x + 34) / 70), x0: -116, x1: 38, lit: (x) => sm((38 - x) / 40) },
    ] },
  ];
  /** One upright sliver of curtain: bottom follows the edge, top leans in toward the zenith. */
  const ray = (edge: (x: number) => number, x0: number, x1: number, h: number) => {
    const lean = -((x0 + x1) / 2) * 0.1;
    return [pt(x0, edge(x0)), pt(x1, edge(x1)), pt(x1 + lean, edge(x1) - h), pt(x0 + lean, edge(x0) - h)];
  };
  const glow = (top: number, bottom: number, a: number) => lin(top, bottom, [col(0.55, 0.19, 115, 0.01), 0], [col(0.6, 0.18, 110, 0.3 * a), 0.34], [col(0.72, 0.13, 5, 0.36 * a), 0.66], [col(0.87, 0.2, -42, 0.92 * a), 1]);

  bands.forEach((band, b) => {
    const { folds, height, a, phase } = band;
    for (const [layer, i] of [["veil", b * 2], ["rays", b * 2 + 1]] as const) {
      const id = "ribbon" + i, flow = id + "flow";
      g.push({ id, parent: "window", x: 0, y: 0 }, { id: flow, parent: id, x: 0, y: 0 });
      loop(id, "y", (ph) => 2.5 * s1(ph, 1, phase));
      loop(flow, "x", (ph) => (layer === "veil" ? 2.5 : 5) * s1(ph, 1, phase + (layer === "veil" ? 0 : 0.12)));
      if (layer === "veil") {
        // continuous soft body, slightly overlapping slices
        folds.forEach(({ edge, x0, x1, lit }, f) => {
          for (let k = 0, x = x0; x < x1; k++, x += 12) {
            const h = height * (0.62 + 0.16 * Math.sin(x / 23 + b * 2) + 0.14 * rnd(k, b + f));
            const y = edge(x + 6);
            sh.push({ id: `${id}slice${f}_${k}`, type: "polygon", parent: flow, x: 0, y: 0, points: ray(edge, x, x + 12.6, h), fill: glow(y - h, y, a * lit(x + 6) * 0.6) });
          }
        });
        continue;
      }
      const phases = 6;
      for (let p = 0; p < phases; p++) {
        g.push({ id: `${id}glimmer${p}`, parent: flow, x: 0, y: 0 });
        loop(`${id}glimmer${p}`, "opacity", (ph) => 0.62 + 0.38 * s1(ph, p % 2 ? 2 : 1, -p / phases + phase), 0.03);
      }
      folds.forEach(({ edge, x0, x1, lit }, f) => {
        for (let k = 0, x = x0 + 2; x < x1; k++, x += 6.2 + 3.7 * rnd(k, b + f + 5)) {
          const w = 1.6 + 2.6 * rnd(k, b + 7), h = height * (0.5 + 0.7 * rnd(k, b + f + 9) ** 1.5), drop = 5 * rnd(k, b + 3) - 2.5; // ragged feet
          const y = edge(x + w / 2) + drop;
          // neighbours share a glimmer group in clumps, so brightness travels along the curtain
          sh.push({ id: `${id}ray${f}_${k}`, type: "polygon", parent: `${id}glimmer${Math.floor(k / 2) % phases}`, x: 0, y: 0, points: ray((v) => edge(v) + drop, x, x + w, h), fill: glow(y - h, y, a * lit(x)) });
        }
        if (b === 0) return; // the far curtain is too faint for a crisp edge
        // the sharp lower hem, with a soft bloom under it
        const n = Math.ceil((x1 - x0) / 7);
        const hem = Array.from({ length: n + 1 }, (_, k) => { const x = x0 + ((x1 - x0) * k) / n; return pt(x, edge(x), 5); });
        const fade = (c: string, k: number) => ({ color: c, gradient: { type: "linear" as const, start: { x: x0, y: 0 }, end: { x: x1, y: 0 }, stops: [0, 0.25, 0.5, 0.75, 1].map((position) => ({ color: alpha(c, k * a * lit(x0 + (x1 - x0) * position)), position })) } });
        sh.push(
          { id: `${id}bloom${f}`, type: "polygon", parent: flow, x: 0, y: 0, closed: false, points: hem, stroke: { ...fade(col(0.85, 0.2, -42), 0.28), thickness: 6, cap: "round", join: "round" } },
          { id: `${id}hem${f}`, type: "polygon", parent: flow, x: 0, y: 0, closed: false, points: hem, stroke: { ...fade(col(0.95, 0.14, -38), 0.9), thickness: 1.4, cap: "round", join: "round" } },
        );
      });
    }
  });
  s.shootingStar("meteor", 88, -94, -62, 34, 0.55, 0.9);

  // ground: two low ridges and conifers, all in silhouette
  const ink = col(0.1, 0.025, 60);
  sh.push(
    { id: "range", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: col(0.17, 0.04, 45) }, points: [pt(-112, 72), pt(-78, 58, 8), pt(-50, 70, 6), pt(-16, 56, 9), pt(20, 74, 8), pt(54, 62, 7), pt(76, 70, 6), pt(112, 56), pt(112, 112), pt(-112, 112)] },
    { id: "shore-left", type: "polygon", parent: "window", x: 0, y: 0, fill: { color: ink }, points: [pt(-112, 76), pt(-68, 82, 16), pt(-22, 96, 20), pt(30, 90, 18), pt(74, 82, 16), pt(112, 72), pt(112, 112), pt(-112, 112)] },
  );
  const trees: Array<[number, number, number]> = [[-92, 80, 1.15], [-75, 83, 0.82], [-58, 87, 0.56], [90, 77, 1.3], [72, 83, 0.9], [46, 89, 0.5]];
  trees.forEach(([x, y, k], i) => {
    const id = "pine" + i;
    g.push({ id: id + "sway", parent: "window", x, y: y + 4 });
    sh.push({ id, type: "polygon", parent: id + "sway", x: 0, y: -4, fill: { color: ink }, points: pts([[0, -44], [6, -29], [3, -30], [10, -15], [5, -16], [13, 4], [-13, 4], [-5, -16], [-10, -15], [-3, -30], [-6, -29]].map(([a, b]) => [a * k, b * k] as [number, number]), 0.8) });
    loop(id + "sway", "rotation", (ph) => 1.1 * s1(ph, 1, -i * 0.13));
  });
  s.finish();
};
