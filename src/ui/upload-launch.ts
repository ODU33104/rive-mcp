// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, soft, vgrad, orb, star } from "./kit.js";
import { springFor, simulate, follow, map, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type: the rocket crouches, lifts off and holds at its launched height (no return pop).
// A twin state lets the next play restart from the held pose through a short crossfade.
const CROSSFADE_MS = 70;
const SHIP_REST = 5, SHIP_UP = -24, FOOT = 43; // FOOT: fin tips, the scale origin
const T_LAUNCH = 0.16;
const LIFT = springFor({ overshoot: 0.1, settle: 0.34 });
const CROUCH = springFor({ overshoot: 0, settle: 0.18 });
const FAST = springFor({ settle: 0.28 }); // fades; stiffer springs read as a kink at the step onset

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
  const k = look(palette, theme);
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves: Curve[] = [];
  const add = (target: string, props: TrackSpec["property"][], c: Curve) => {
    curves.push(c);
    for (const p of props) tracks.push(bakeTrack(target, p, c, o));
  };
  const both: TrackSpec["property"][] = ["scaleX", "scaleY"];
  const pt = (x: number, y: number, radius = 0) => ({ x, y: y - FOOT, ...(radius ? { radius } : {}) });

  // --- shapes (figures kept from the old template; the body now scales about the fin tips) ---
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 6, scaleX: 1.45, scaleY: 1.45 });
  scene.shapes!.push(
    { id: "sky", type: "ellipse", parent: "stage", x: 0, y: -4, width: 150, height: 150, fill: vgrad(k.tint, k.tint2, 150) },
    { id: "pad-glow", type: "ellipse", parent: "stage", x: 0, y: 55, width: 96, height: 18, fill: soft(k.lo, 0.55, 48) },
  );
  for (const [i, [x, y, r]] of [[-52, -36, 6], [49, -50, 4.5], [54, 8, 5.5], [-56, 16, 3.5]].entries()) scene.shapes!.push({ ...star("star" + i, "stage", r, k.gold), x, y });
  scene.groups!.push(
    { id: "ship", parent: "stage", x: 0, y: SHIP_REST },
    { id: "ship-body", parent: "ship", x: 0, y: FOOT },
    { id: "flame", parent: "ship", x: 0, y: 33, scaleY: 0.08, opacity: 0 },
  );
  scene.shapes!.push(
    { id: "finL", parent: "ship-body", type: "polygon", x: 0, y: 0, fill: vgrad(k.pink, "#d6336c", 40, 25 - FOOT), points: [pt(-15, 8, 3), pt(-34, 27, 5), pt(-31, 43, 4), pt(-8, 30, 3)] },
    { id: "finR", parent: "ship-body", type: "polygon", x: 0, y: 0, fill: vgrad(k.pink, "#d6336c", 40, 25 - FOOT), points: [pt(15, 8, 3), pt(34, 27, 5), pt(31, 43, 4), pt(8, 30, 3)] },
    { id: "rocket", parent: "ship-body", type: "polygon", x: 0, y: 0, fill: { gradient: { type: "linear" as const, start: { x: -19, y: -FOOT }, end: { x: 19, y: -FOOT }, stops: [{ color: "#FFFFFF", position: 0.35 }, { color: "#C9D3F2", position: 1 }] } }, stroke: { color: k.lo, thickness: 2.5 }, points: [pt(0, -49, 7), pt(19, -18, 15), pt(19, 24, 8), pt(0, 34, 7), pt(-19, 24, 8), pt(-19, -18, 15)] },
    { id: "window", parent: "ship-body", type: "ellipse", x: 0, y: -11 - FOOT, width: 23, height: 23, fill: vgrad(k.hi, k.lo, 23), stroke: { color: k.lo, thickness: 3.5 } },
    { id: "glint", parent: "ship-body", type: "ellipse", x: -3, y: -15 - FOOT, width: 6, height: 6, fill: { color: "#FFFFFF" }, opacity: 0.75 },
    { id: "exhaust", parent: "flame", type: "polygon", x: 0, y: 0, fill: { color: "#FF8A1F" }, points: [{ x: -13, y: 0, radius: 4 }, { x: 13, y: 0, radius: 4 }, { x: 0, y: 36, radius: 6 }] },
    { id: "exhaust-core", parent: "flame", type: "polygon", x: 0, y: 0, fill: { color: "#FFE066" }, points: [{ x: -6, y: 0, radius: 2 }, { x: 6, y: 0, radius: 2 }, { x: 0, y: 19, radius: 4 }] },
  );

  // --- crouch (slow, loads the spring), then a fast lift that overshoots the launched height ---
  const y = simulate({ from: SHIP_REST, steps: [{ at: 0, to: SHIP_REST + 8 }, { at: T_LAUNCH, to: SHIP_UP }], spring: LIFT });
  add("ship", ["y"], y);

  // Crouch squash (about the feet), then speed-based stretch on lift.
  const crouch = simulate({ from: 1, steps: [{ at: 0, to: 0.84 }, { at: T_LAUNCH, to: 1 }], spring: CROUCH, hold: 0.6 });
  const along = follow(map(y, (_x, v) => 1 + 0.2 * Math.tanh((0.0006 * (Math.hypot(v, 60) - 60)) / 0.2)), springFor({ settle: 0.12 })); // hypot: no corner where the lift peaks
  const sy = mul(crouch, along);
  add("ship-body", ["scaleY"], sy);
  add("ship-body", ["scaleX"], map(sy, (s) => 1 - (s - 1) * 0.65));

  // Exhaust: lags the lift by 0.02s, grows and fades out over about 0.25s.
  const tf = T_LAUNCH + 0.02;
  const flame = simulate({ from: 0.08, steps: [{ at: tf, to: 1 }, { at: tf + 0.2, to: 0.08 }], spring: FAST });
  add("flame", ["scaleY"], flame);
  add("flame", ["opacity"], map(flame, (s) => Math.min(1, Math.max(0, (s - 0.08) / 0.92) * 1.6)));

  // --- idle: crouch-free rest pose, flame hidden ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    hold("ship", "y", SHIP_REST),
    ...both.map((p) => hold("ship-body", p, 1)),
    hold("flame", "scaleY", 0.08), hold("flame", "opacity", 0),
  ];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "launch", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "launch2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "launch", animation: "launch" }, { name: "launch2", animation: "launch2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "launch", durationMs: mix, easing: "ease-out", condition: play },
      { from: "launch", to: "launch2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "launch2", to: "launch", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "ship", property: "y", steps: [{ input: "play", advance: 1.2 / speed }], expected: [SHIP_UP], tolerance: 0.5 };
};
