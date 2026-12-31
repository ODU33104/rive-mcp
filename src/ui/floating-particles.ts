// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, soft, alpha } from "./kit.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// Each particle drifts on a Lissajous path made of integer-cycle sines, so the loop closes exactly. Larger (nearer)
// particles swing wider and slower; small (far) ones barely move, which reads as parallax. Harmonics above the
// fundamental use phases 0 or pi so they cross zero at the seam, which keeps the seam velocity matched after baking.
const T = 6;
const TAU = Math.PI * 2;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const c = look(palette, theme);
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks: ReturnType<typeof bakeTrack>[] = [];
  const add = (target: string, prop: Parameters<typeof bakeTrack>[1], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  scene.shapes!.push({ id: "atmosphere", type: "ellipse", parent: "root", x: 0, y: 0, width: 240, height: 240, fill: soft(c.main, theme === "dark" ? 0.2 : 0.14, 120) });
  const HX = [2, 2, 3, 2, 3, 2, 2, 3, 2];   // second x harmonic
  const HY = [3, 3, 2, 3, 2, 3, 3, 2, 3];   // second y harmonic
  const SPOTS = [[-62, -42], [-8, -68], [56, -48], [-28, -4], [30, 10], [70, 26], [-66, 40], [-8, 58], [46, 60]];
  for (let i = 0; i < 9; i++) {
    const key = "particle" + i, a = i * 2.39996323, [x0, y0] = SPOTS[i];
    // Three depths: the nearest are big with a wide glow, the farthest small dots.
    const size = 5 + (i % 4) * 2, color = [c.main, c.pink, c.sky, c.gold][i % 4], d = 11 + (i % 4) * 7;
    scene.groups!.push({ id: key, parent: "root", x: x0, y: y0, opacity: 0.65 });
    scene.shapes!.push(
      { id: key + "-glow", type: "ellipse", parent: key, x: 0, y: 0, width: d * 2.2, height: d * 2.2, fill: soft(color, 0.55, d * 1.1) },
      { id: key + "-core", type: "ellipse", parent: key, x: 0, y: 0, width: d, height: d, fill: { color } },
      { id: key + "-glint", type: "ellipse", parent: key, x: -d * 0.16, y: -d * 0.18, width: d * 0.3, height: d * 0.3, fill: { color: alpha("#ffffff", 0.75) } },
    );
    const amp = 4 + (size - 5) * 1.3;        // 4 .. 8 for small, up to ~8 + second harmonic for the nearest
    const a2 = amp * 0.45;
    const px = (i * 0.137) % 1, py = (i * 0.291 + 0.3) % 1;
    const sx = i % 2 ? Math.PI : 0, sy = i % 3 ? 0 : Math.PI;
    // fundamental length varies per particle: near ones (big) use 1 cycle, others 1 too but with a different phase/mix
    add(key, "x", periodic(T, (ph) => x0 + amp * Math.sin(TAU * (ph + px)) + a2 * Math.sin(TAU * HX[i] * ph + sx)));
    add(key, "y", periodic(T, (ph) => y0 + amp * Math.cos(TAU * (ph + py)) + a2 * Math.sin(TAU * HY[i] * ph + sy)));
    const k = 1 + (i % 3), po = (i * 0.37) % 1;
    add(key, "opacity", periodic(T, (ph) => 0.82 + 0.18 * Math.sin(TAU * k * (ph + po))));
    const ks = 1 + (i % 2);
    add(key, "scaleX", periodic(T, (ph) => 1 + 0.1 * Math.sin(TAU * ks * (ph + po + 0.2))));
    add(key, "scaleY", periodic(T, (ph) => 1 + 0.1 * Math.sin(TAU * ks * (ph + po + 0.2))));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
