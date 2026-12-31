// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import type { ShapeSpec } from "../rivWriter.js";
import { soft, alpha } from "./kit.js";
import { stage, TAU, pt, rnd, wrap1, sm, type Pt, haloFill } from "./scene.js";

// A tilted solar system. The sun is the only light: every planet's shade turns to face it, and a planet is drawn
// behind the sun on the far half of its orbit, in front (and larger) on the near half.
const T = 12;
const TILT = 0.5;

export const build: UiBuilder = (ctx) => {
  const s = stage(ctx, T);
  const { g, sh, col, warm, loop, add } = s;
  const s1 = (ph: number, k = 1, p = 0) => Math.sin(TAU * (k * ph + p));

  sh.push({ id: "space", type: "rect", parent: "window", x: 0, y: 0, width: 216, height: 216, fill: { gradient: { type: "radial", start: { x: 0, y: 0 }, end: { x: 150, y: 0 }, stops: [{ color: col(0.34, 0.1), position: 0 }, { color: col(0.22, 0.08, 10), position: 0.55 }, { color: col(0.13, 0.045, 30), position: 1 }] } } });
  for (const [i, [x, y, d, dh]] of [[-54, -56, 150, 55], [62, 54, 140, -60]].entries()) {
    const id = "nebula" + i;
    sh.push({ id, type: "ellipse", parent: "window", x, y, width: d, height: d, fill: haloFill(col(0.62, 0.16, dh), 0.45, d / 2) });
    loop(id, "x", (ph) => x + 8 * s1(ph, 1, i * 0.5));
  }
  for (let i = 0; i < 26; i++) {
    const id = "star" + i, r = i % 7 === 0 ? 3.2 : 1.7;
    sh.push({ id, type: "ellipse", parent: "window", x: -102 + rnd(i, 1) * 204, y: -102 + rnd(i, 2) * 204, width: r, height: r, fill: { color: i % 5 === 0 ? warm(0.9, 0.09, 80) : "#E6ECFF" }, opacity: 0.6 });
    loop(id, "opacity", (ph) => 0.55 + 0.35 * s1(ph, 2 + (i % 4), rnd(i, 3)));
  }
  s.shootingStar("comet", -96, -40, 92, -52, 0.62, 1.2);

  // outer radius leaves room for the ring and moonlet inside the frame
  const R = [36, 54, 70];
  for (const [i, r] of R.entries()) sh.push({ id: "orbit" + i, type: "ellipse", parent: "window", x: 0, y: 0, width: r * 2, height: r * 2 * TILT, stroke: { color: col(0.82, 0.07, 0, 0.3 - i * 0.04), thickness: 1.2 } });

  // sun
  sh.push({ id: "sun-halo", type: "ellipse", parent: "window", x: 0, y: 0, width: 110, height: 110, fill: haloFill(warm(0.82, 0.16, 70), 0.9, 55), z: 100 });
  loop("sun-halo", ["scaleX", "scaleY"], (ph) => 1.04 + 0.09 * s1(ph, 3));
  g.push({ id: "sun-body", parent: "window", x: 0, y: 0 });
  sh.push({ id: "sun", type: "ellipse", parent: "sun-body", x: 0, y: 0, width: 34, height: 34, z: 101, fill: { gradient: { type: "radial", start: { x: -4, y: -5 }, end: { x: 20, y: -5 }, stops: [{ color: "#FFFDF0", position: 0 }, { color: warm(0.89, 0.15, 85), position: 0.55 }, { color: warm(0.72, 0.18, 45), position: 1 }] } } });
  loop("sun-body", ["scaleX", "scaleY"], (ph) => 1 + 0.035 * s1(ph, 6));

  // [size, turns per loop, start phase, light, mid, dark]
  const planets: Array<[number, number, number, string, string, string]> = [
    [14, 3, 0.1, warm(0.9, 0.1, 55), warm(0.7, 0.16, 35), warm(0.34, 0.1, 25)],
    [21, 2, 0.58, col(0.92, 0.07, -55), col(0.7, 0.14, -45), col(0.32, 0.1, -20)],
    [25, 1, 0.34, col(0.93, 0.06, 40), col(0.72, 0.14, 55), col(0.33, 0.11, 70)],
  ];
  planets.forEach(([d, turns, p0, hi, mid, lo], i) => {
    const id = "orbiting" + i, planet = id + "planet", lit = id + "lit", r = R[i];
    const a = (ph: number) => TAU * (turns * ph + p0);
    g.push({ id, parent: "window", x: 0, y: 0 }, { id: planet, parent: id, x: r, y: 0 });
    g.push({ id: lit, parent: planet, x: 0, y: 0 });
    loop(planet, "x", (ph) => r * Math.cos(a(ph)));
    loop(planet, "y", (ph) => r * TILT * Math.sin(a(ph)));
    loop(planet, ["scaleX", "scaleY"], (ph) => 1 + 0.17 * Math.sin(a(ph)));
    // angle of the planet seen from the sun, unwrapped so the baked rotation never flips
    const n = T * 240, values: number[] = [], velocities: number[] = [];
    let prev = 0;
    for (let k = 0; k <= n; k++) {
      const th = a(k / n);
      let deg = (Math.atan2(TILT * Math.sin(th), Math.cos(th)) * 180) / Math.PI;
      if (k) deg += 360 * Math.round((prev - deg) / 360);
      values.push(deg); velocities.push(k ? (deg - prev) * 240 : 0); prev = deg;
    }
    velocities[0] = velocities[n];
    add(lit, "rotation", { hz: 240, values, velocities }, 0.6);

    // two copies (behind / in front of the sun); only the one on the current half is opaque
    for (const [side, z] of [["back", 90 + i], ["front", 110 + i]] as const) {
      const group = id + side, turn = id + side + "turn";
      g.push({ id: group, parent: planet, x: 0, y: 0 }, { id: turn, parent: lit, x: 0, y: 0 });
      const shown = (ph: number) => { const v = Math.sin(a(ph)); return side === "front" ? sm((v + 0.06) / 0.03) : 1 - sm((v - 0.03) / 0.03); };
      loop(group, "opacity", shown, 0.01);
      loop(turn, "opacity", shown, 0.01);
      // the sun sits toward local -x, so the lit side is on the left of this gradient
      const body: ShapeSpec = { id: group + "body", type: "ellipse", parent: turn, x: 0, y: 0, width: d, height: d, z, fill: { gradient: { type: "radial", start: { x: -d * 0.3, y: 0 }, end: { x: d * 0.78, y: 0 }, stops: [{ color: hi, position: 0 }, { color: mid, position: 0.4 }, { color: lo, position: 1 }] } } };
      sh.push(body);
      if (i === 1) for (const [j, y] of [-d * 0.18, d * 0.2].entries()) sh.push({ id: group + "band" + j, type: "rect", parent: group, x: 0, y, width: d * 0.78, height: 2.4, cornerRadius: 1.2, fill: { color: alpha(hi, 0.3) }, z: z + 0.2 });
      if (i === 2) {
        const arc = (from: number, to: number): Pt[] => Array.from({ length: 13 }, (_, k) => { const t = from + ((to - from) * k) / 12, x = 22 * Math.cos(t), y = 7 * Math.sin(t), c = Math.cos(-0.34), n2 = Math.sin(-0.34); return pt(x * c - y * n2, x * n2 + y * c, 3); });
        const ring = { color: warm(0.93, 0.08, 85), thickness: 2.6, cap: "round" as const, join: "round" as const };
        sh.push(
          { id: group + "ringback", type: "polygon", parent: group, x: 0, y: 0, closed: false, points: arc(Math.PI, TAU), stroke: ring, z: z - 0.5 },
          { id: group + "ringfront", type: "polygon", parent: group, x: 0, y: 0, closed: false, points: arc(0, Math.PI), stroke: ring, z: z + 0.5 },
        );
      }
    }
    if (i === 2) {
      g.push({ id: "moonlet", parent: planet, x: 0, y: 0 });
      sh.push({ id: "moonlet-dot", type: "ellipse", parent: "moonlet", x: 0, y: 0, width: 6, height: 6, fill: { color: "#E8ECFF" }, z: 113 });
      loop("moonlet", "x", (ph) => 23 * Math.cos(TAU * 4 * ph));
      loop("moonlet", "y", (ph) => -16 * Math.sin(TAU * 4 * ph));
      loop("moonlet", "opacity", (ph) => (wrap1(4 * ph) < 0.5 ? 0.75 : 1));
    }
  });
  s.finish();
};
