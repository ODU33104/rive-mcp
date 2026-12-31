// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, shadow, vgrad, sparks, alpha } from "./kit.js";
import { springFor, simulate, map, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type: the mark dips slightly, springs up past full size and squashes wider on landing; the ribbons, wordmark
// and tagline follow in a short stagger. The final pose holds; a twin state restarts from it through a quick crossfade.
const CROSSFADE_MS = 70;
const START = 0.6;                                   // scale everything pops from
const POP = springFor({ overshoot: 0.1, settle: 0.34 });
const FAST = springFor({ settle: 0.28 });            // opacity without overshoot; stiffer springs read as a kink at onset
const LIFT = springFor({ settle: 0.32 });

const mul = (a: Curve, b: Curve): Curve => {
  const n = Math.max(a.values.length, b.values.length), values: number[] = [], velocities: number[] = [];
  for (let i = 0; i < n; i++) {
    const A = evalCurve(a, i / a.hz), B = evalCurve(b, i / a.hz);
    values.push(A.p * B.p); velocities.push(A.p * B.v + A.v * B.p);
  }
  return { hz: a.hz, values, velocities };
};

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves: Curve[] = [];
  const add = (target: string, props: TrackSpec["property"][], c: Curve) => {
    curves.push(c);
    for (const p of props) tracks.push(bakeTrack(target, p, c, o));
  };
  const both: TrackSpec["property"][] = ["scaleX", "scaleY"];
  const pt = (x: number, y: number, radius = 0) => ({ x, y, ...(radius ? { radius } : {}) });

  // --- shapes ---
  const hex = [pt(0, -49, 11), pt(44, -24, 12), pt(44, 24, 12), pt(0, 49, 11), pt(-44, 24, 12), pt(-44, -24, 12)];
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: -16, scaleX: 1.3, scaleY: 1.3 }, { id: "symbol", parent: "stage", x: 0, y: 0 });
  scene.shapes!.push(
    shadow({ id: "mark-shadow", parent: "symbol", color: k.lo, width: 0, height: 0, y: 8, points: hex, blur: 16 }),
    { id: "mark", parent: "symbol", type: "polygon", x: 0, y: 0, points: hex, fill: vgrad(k.hi, k.lo, 98) },
    { id: "ribbonA", parent: "symbol", type: "polygon", x: 0, y: 0, points: [pt(-24, 14, 4), pt(-4, -27, 5), pt(15, -27, 4), pt(-6, 14, 4)], fill: { color: "#FFFFFF" } },
    { id: "ribbonB", parent: "symbol", type: "polygon", x: 0, y: 0, points: [pt(-6, 14, 4), pt(15, -27, 4), pt(27, -5, 4), pt(5, 31, 4)], fill: { color: alpha("#FFFFFF", 0.65) } },
    { id: "wordmark", parent: "stage", type: "rect", x: 0, y: 69, width: 96, height: 11, cornerRadius: 5.5, fill: { color: sf.ink } },
    { id: "tagline", parent: "stage", type: "rect", x: 0, y: 87, width: 60, height: 7, cornerRadius: 3.5, fill: { color: sf.line } },
  );

  // --- reveal ---
  // Mark: 4% wind-up dip, then spring to 1; a wider-than-tall bump rides the landing (hit near the end of the rise).
  const tPop = 0.07;
  const s = simulate({ from: START, steps: [{ at: 0, to: START - 0.04 * (1 - START) * 4 }, { at: tPop, to: 1 }], spring: POP });
  add("symbol", ["scaleY"], s);
  const bump = simulate({ from: 0, steps: [{ at: tPop + 0.1, to: 1 }, { at: tPop + 0.2, to: 0 }], spring: springFor({ settle: 0.3 }) });
  add("symbol", ["scaleX"], mul(s, map(bump, (b) => 1 + 0.04 * b)));
  add("symbol", ["opacity"], simulate({ from: 0, steps: [{ at: tPop - 0.03, to: 1 }], spring: FAST }));
  add("symbol", ["y"], simulate({ from: 10, steps: [{ at: tPop - 0.03, to: 0 }], spring: LIFT }));

  // Followers: each part starts a beat later than the previous one (scale, fade, lift).
  const parts: Array<[string, number, number, number]> = [["ribbonA", 0, 0.06, 6], ["ribbonB", 0, 0.11, 6], ["wordmark", 69, 0.16, 8], ["tagline", 87, 0.21, 8]];
  for (const [id, y0, t, lift] of parts) {
    add(id, both, simulate({ from: START, steps: [{ at: t, to: 1 }], spring: POP }));
    add(id, ["opacity"], simulate({ from: 0, steps: [{ at: t, to: 1 }], spring: FAST }));
    add(id, ["y"], simulate({ from: y0 + lift, steps: [{ at: t, to: y0 }], spring: LIFT }));
  }

  // A short glint burst as the mark lands.
  const fx = sparks(scene, { prefix: "sp", parent: "stage", n: 6, from: 48, to: 82, size: 10, colors: [k.gold, k.pink, k.sky], at: 0.2, speed, phase: 0 });
  tracks.push(...fx.tracks); curves.push(...fx.curves);

  // --- idle: everything hidden and small; every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    ...both.map((p) => hold("symbol", p, START)), hold("symbol", "opacity", 0), hold("symbol", "y", 10),
  ];
  for (const [id, y0, , lift] of parts) idle.push(...both.map((p) => hold(id, p, START)), hold(id, "opacity", 0), hold(id, "y", y0 + lift));
  idle.push(...fx.rest);
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "reveal", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "reveal2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "reveal", animation: "reveal" }, { name: "reveal2", animation: "reveal2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "reveal", durationMs: mix, easing: "ease-out", condition: play },
      { from: "reveal", to: "reveal2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "reveal2", to: "reveal", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "symbol", property: "scaleX", steps: [{ input: "play", advance: 1.2 / speed }], expected: [1], tolerance: 0.02 };
};
