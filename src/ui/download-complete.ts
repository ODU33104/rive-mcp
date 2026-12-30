// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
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
  const { scene, palette, speed } = ctx;
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves: Curve[] = [];
  const add = (target: string, props: TrackSpec["property"][], c: Curve) => {
    curves.push(c);
    for (const p of props) tracks.push(bakeTrack(target, p, c, o));
  };
  const both: TrackSpec["property"][] = ["scaleX", "scaleY"];
  const { primary, primaryStrong: strong } = palette;
  const grad = (a: string, b: string, w: number, h: number) => ({ gradient: { type: "linear" as const, start: { x: -w / 2, y: -h / 2 }, end: { x: w / 2, y: h / 2 }, stops: [{ color: a, position: 0 }, { color: b, position: 1 }] } });
  const pt = (x: number, y: number, radius = 0) => ({ x, y, ...(radius ? { radius } : {}) });

  // --- shapes (figures kept from the old template; the arrow now scales about its tip) ---
  scene.groups!.push(
    { id: "tray", parent: "root", x: 0, y: TRAY_Y },
    { id: "arrow", parent: "root", x: 0, y: ARROW_TOP },
    { id: "arrow-body", parent: "arrow", x: 0, y: TIP },
    { id: "badge", parent: "root", x: 0, y: -12, scaleX: 0.05, scaleY: 0.05, opacity: 0 },
  );
  scene.shapes!.push(
    { id: "tray-line", parent: "tray", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-52, -12), pt(-52, 10, 9), pt(52, 10, 9), pt(52, -12)], stroke: { color: strong, thickness: 8, cap: "round", join: "round" } },
    { id: "stem", parent: "arrow-body", type: "polygon", x: 0, y: 0, closed: false, points: [pt(0, -30 - TIP), pt(0, 24 - TIP)], stroke: { color: primary, thickness: 9, cap: "round", join: "round" } },
    { id: "arrowhead", parent: "arrow-body", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-21, 7 - TIP), pt(0, 28 - TIP), pt(21, 7 - TIP)], stroke: { color: primary, thickness: 9, cap: "round", join: "round" } },
    { id: "disc", parent: "badge", type: "ellipse", x: 0, y: 0, width: 56, height: 56, fill: grad(primary, strong, 56, 56) },
    { id: "check", parent: "badge", type: "polygon", x: 0, y: 0, closed: false, points: [pt(-12, 0), pt(-3, 9), pt(14, -11)], stroke: { color: "#FFFFFF", thickness: 5.5, cap: "round", join: "round", trim: { start: 0, end: 1 } } },
  );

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

  // --- idle: arrow raised, nothing else shown ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    hold("arrow", "y", ARROW_TOP), hold("arrow", "opacity", 1),
    ...both.map((p) => hold("arrow-body", p, 1)),
    hold("tray", "y", TRAY_Y),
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
