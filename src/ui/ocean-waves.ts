// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import type { ShapeSpec } from "../rivWriter.js";
import { type Curve, periodic, bakeTrack, durationFrames } from "../motion.js";

// Every track is a sum of integer-cycle sines, so the loop closes exactly. A 2nd harmonic breaks the pure
// single-sine look. x and y are a quarter cycle apart so each crest travels on a small circle (swell, not slide).
const T = 5;
const TAU = Math.PI * 2;
const wave = (ph: number, ampl: number, phase: number, h2 = 0.22, h3 = 0.1) =>
  ampl * (Math.sin(TAU * (ph + phase)) + h2 * Math.sin(TAU * 2 * (ph + phase)) + h3 * Math.sin(TAU * 3 * (ph + phase)));
type Pt = NonNullable<ShapeSpec["points"]>[number];
const cv = (x: number, y: number, rotation: number, distance: number): Pt => ({ x, y, cubic: { rotation, distance } });
const grad = (a: string, b: string, w: number, h: number): ShapeSpec["fill"] => ({ gradient: { type: "linear", start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed } = ctx;
  const { primary, primaryStrong: strong, primarySoft: soft } = palette;
  const cream = "#FFF1D7";
  const g = scene.groups!, sh = scene.shapes!;
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks: ReturnType<typeof bakeTrack>[] = [];
  const add = (target: string, prop: Parameters<typeof bakeTrack>[1], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  sh.push({ id: "backdrop", type: "rect", parent: "root", x: 0, y: 0, width: 224, height: 224, cornerRadius: 21, fill: grad("#132C4A", "#3D738E", 224, 224) });
  sh.push({ id: "sun", type: "ellipse", parent: "root", x: 49, y: -55, width: 51, height: 51, fill: { color: "#FFD5A0" }, opacity: 0.92 });
  add("sun", "scaleX", periodic(T, (ph) => 1.015 + 0.015 * Math.sin(TAU * ph)));
  add("sun", "scaleY", periodic(T, (ph) => 1.015 + 0.015 * Math.sin(TAU * ph)));

  // back layer is slowest/smallest, front layer largest (parallax); layers are a third of a cycle apart
  // Water extends past the panel and is clipped to it, so horizontal swell never exposes a cut edge.
  g.push({ id: "sea", parent: "root", x: 0, y: 0, clipBy: "sea-mask" });
  sh.push({ id: "sea-mask", type: "rect", parent: "root", x: 0, y: 0, width: 224, height: 224, cornerRadius: 21 });
  const AX = [3, 5, 8], AY = [1.5, 2.5, 4];
  for (let i = 0; i < 3; i++) {
    const y0 = 7 + i * 29, key = "wave" + i, col = [soft, primary, strong][i], col2 = ["#4C91A9", "#286B89", "#194B71"][i];
    g.push({ id: key, parent: "sea", x: 0, y: y0 });
    sh.push({ id: key + "water", type: "polygon", parent: key, x: 0, y: 0, fill: grad(col, col2, 202, 76),
      points: [{ x: -125, y: 3 }, cv(-101, 3, 0, 17), cv(-67, -14, 0, 20), cv(-23, 3, 0, 19), cv(24, -14, 0, 19), cv(67, 3, 0, 18), cv(101, -10, 0, 12), { x: 125, y: -10 }, { x: 125, y: 83 - i * 29 }, { x: -125, y: 83 - i * 29 }] });
    sh.push({ id: key + "crest", type: "polygon", parent: key, x: 0, y: 0, closed: false, stroke: { color: cream, thickness: 2, cap: "round", join: "round" },
      points: [cv(-88, -1, -20, 12), cv(-67, -14, 0, 12), cv(-39, -4, 20, 10)] });
    const p = i / 3;
    add(key, "x", periodic(T, (ph) => wave(ph, AX[i], p)));
    add(key, "y", periodic(T, (ph) => y0 + wave(ph, AY[i], p + 0.25)));
    // crest brightens as its wave rises
    add(key + "crest", "opacity", periodic(T, (ph) => 0.8 + 0.2 * Math.sin(TAU * (ph + p + 0.25))));
  }
  for (let i = 0; i < 4; i++) {
    const key = "reflection" + i, p = i * 0.17;
    sh.push({ id: key, type: "rect", parent: "root", x: 49, y: 19 + i * 9, width: 26 - i * 4, height: 2, cornerRadius: 1, fill: { color: cream }, opacity: 0.35 });
    add(key, "scaleX", periodic(T, (ph) => 1 + 0.3 * (Math.sin(TAU * (ph - p)) + 0.2 * Math.sin(TAU * 2 * (ph - p)))));
    add(key, "opacity", periodic(T, (ph) => 0.35 + 0.1 * Math.sin(TAU * (ph - p))));
  }
  scene.animations!.push({ name: "idle", fps: 60, duration: durationFrames(curves, o), loop: "loop", tracks });
};
