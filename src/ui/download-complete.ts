// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, orb, sparks, ripple } from "./kit.js";
import { SPRING, springFor, simulate, map, squash, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type: the arrow drops into the tray, then a check badge takes its place and the pose holds.
// A twin state lets the next play restart from the held pose through a short crossfade.
const CROSSFADE_MS = 70;
const ARROW_TOP = -24, ARROW_LAND = -5, TRAY_Y = 25, TIP = 28;
const FALL = springFor({ overshoot: 0.11, settle: 0.3 });
const FAST = springFor({ settle: 0.28 }); // fades; stiffer springs read as a kink at the step onset
const DRAW = springFor({ settle: 0.26 });
const BADGE_POP = springFor({ overshoot: 0.085, settle: 0.36 });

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
  const pt = (x: number, y: number, radius = 0) => ({ x, y, ...(radius ? { radius } : {}) });

  // --- shapes (figures kept from the old template; the arrow now scales about its tip) ---
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.45, scaleY: 1.45 },
    { id: "tray", parent: "stage", x: 0, y: TRAY_Y },
    { id: "arrow", parent: "stage", x: 0, y: ARROW_TOP },
    { id: "arrow-body", parent: "arrow", x: 0, y: TIP },
    { id: "badge", parent: "stage", x: 0, y: 0, scaleX: 0.05, scaleY: 0.05, opacity: 0 },
  );
  scene.shapes!.push({ id: "plate", parent: "stage", type: "ellipse", x: 0, y: -3, width: 128, height: 128, fill: { color: k.tint } });
  // Keyed after the arrow lands (below); pushed here so it sits behind the badge.
  const wave = { d: 104, color: k.main, grow: 1.38, thickness: 4 };
  scene.shapes!.push(
    { id: "tray-line", parent: "tray", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-52, -12), pt(-52, 10, 9), pt(52, 10, 9), pt(52, -12)], stroke: { color: k.lo, thickness: 11, cap: "round", join: "round" } },
    { id: "stem", parent: "arrow-body", type: "polygon", x: 0, y: 0, closed: false, points: [pt(0, -30 - TIP), pt(0, 24 - TIP)], stroke: { color: k.main, thickness: 14, cap: "round", join: "round" } },
    { id: "arrowhead", parent: "arrow-body", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-21, 7 - TIP), pt(0, 28 - TIP), pt(21, 7 - TIP)], stroke: { color: k.main, thickness: 14, cap: "round", join: "round" } },
  );
  orb(scene, { id: "disc", parent: "badge", d: 104, look: k });
  scene.shapes!.push({ id: "check", parent: "badge", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-24, 1), pt(-7, 18), pt(25, -18)], stroke: { color: k.on, thickness: 12, cap: "round", join: "round", trim: { start: 0, end: 1 } } });

  // --- wind-up (lift), heavy fall past the tray floor, settle ---
  const y = simulate({ from: ARROW_TOP, steps: [{ at: 0, to: ARROW_TOP - 5 }, { at: 0.08, to: ARROW_LAND }], spring: FALL });
  add("arrow", ["y"], y);
  let tL = 0.3;
  for (let i = 0; i < y.values.length; i++) if (i / y.hz > 0.1 && y.values[i] >= ARROW_LAND) { tL = i / y.hz; break; }

  // Stretch while falling (speed based), then a squash on contact; volume kept by a mirrored scaleX.
  const { along } = squash(y, { stretch: 0.0006, max: 0.12, smooth: springFor({ settle: 0.12 }) });
  const landing = simulate({ from: 1, steps: [{ at: tL - 0.005, to: 0.8 }, { at: tL + 0.06, to: 1 }], spring: SPRING.pop });
  const sy = mul(along, landing);
  add("arrow-body", ["scaleY"], sy);
  add("arrow-body", ["scaleX"], map(sy, (s, v) => 1 - (s - 1) * 0.65));

  // Tray: lags the arrow and sinks on the hit.
  add("tray", ["y"], simulate({ from: TRAY_Y, steps: [{ at: tL + 0.03, to: TRAY_Y + 3.5 }, { at: tL + 0.08, to: TRAY_Y }], spring: SPRING.pop }));

  // Completion: arrow fades, check draws, badge pops (all start after the landing).
  const t1 = tL + 0.1;
  add("arrow", ["opacity"], simulate({ from: 1, steps: [{ at: t1, to: 0 }], spring: FAST }));
  const badgeScale = simulate({ from: 0.05, steps: [{ at: t1, to: 1 }], spring: BADGE_POP });
  add("badge", both, badgeScale);
  add("badge", ["opacity"], simulate({ from: 0, steps: [{ at: t1, to: 1 }], spring: FAST }));
  add("check", ["trimEnd"], simulate({ from: 0, steps: [{ at: t1 + 0.06, to: 1 }], spring: DRAW }));

  add("tray", ["opacity"], simulate({ from: 1, steps: [{ at: t1, to: 0 }], spring: FAST }));
  const ring = ripple(scene, { id: "done-ripple", parent: "stage", at: t1 + 0.04, speed, ...wave });
  const fx = sparks(scene, { prefix: "sp", parent: "stage", n: 8, from: 46, to: 78, size: 9, colors: [k.gold, k.main, k.pink, k.gold], at: t1 + 0.06, speed });
  tracks.push(...ring.tracks, ...fx.tracks); curves.push(...ring.curves, ...fx.curves);

  // --- idle: arrow raised, nothing else shown ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    hold("arrow", "y", ARROW_TOP), hold("arrow", "opacity", 1),
    ...both.map((p) => hold("arrow-body", p, 1)),
    hold("tray", "y", TRAY_Y), hold("tray", "opacity", 1),
    ...ring.rest, ...fx.rest,
    ...both.map((p) => hold("badge", p, 0.05)), hold("badge", "opacity", 0),
    hold("check", "trimEnd", 0),
  ];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "complete", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "complete2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "complete", animation: "complete" }, { name: "complete2", animation: "complete2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "complete", durationMs: mix, easing: "ease-out", condition: play },
      { from: "complete", to: "complete2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "complete2", to: "complete", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "arrow", property: "y", steps: [{ input: "play", advance: 1.2 / speed }], expected: [ARROW_LAND], tolerance: 0.5 };
};
