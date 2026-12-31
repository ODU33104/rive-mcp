// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, sparks, ripple, alpha } from "./kit.js";
import { SPRING, springFor, simulate, follow, map, bakeTrack, durationFrames, type Curve } from "../motion.js";
import type { TrackSpec } from "../rivWriter.js";
import { pose, toggleSM } from "./sm.js";

const FILL_EASE: [number, number, number, number] = [0.25, 0.1, 0.25, 1]; // ease-out: the fill must not overshoot (opacity)
const FILL_MS = 200;
const OFF_SCALE = 0.92;
const BURST_N = 8, BURST_STAGGER = 0.015, R0 = 90, R1 = 118; // dashes start outside the heart even at its 1.22 peak

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);
  const o = { fps: 60, speed };
    const pt = (x: number, y: number, radius = 0) => ({ x, y, ...(radius ? { radius } : {}) });
  // Cubic outline: a polygon with corner radii showed flat facets on the lobes.
  const smooth = (x: number, y: number, rotation: number, inDistance: number, outDistance: number, inRotation?: number) =>
    ({ x, y, cubic: { rotation, inDistance, outDistance, ...(inRotation === undefined ? {} : { inRotation }) } });
  const points = [
    smooth(0, -23, -58, 15, 15, -122), smooth(25, -39, 0, 13, 13), smooth(49, -14, 90, 14, 17),
    smooth(0, 42, -142, 31, 31, -38), smooth(-49, -14, -90, 17, 14), smooth(-25, -39, 0, 13, 13),
  ];

  // heart (fill pose) > heart-pop (bounce on toggle) > shapes
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.65, scaleY: 1.65 }, { id: "heart", parent: "stage", x: 0, y: 0 }, { id: "heart-pop", parent: "heart", x: 0, y: 0 });
  const wave = ripple(scene, { id: "wave", parent: "root", d: 150, color: k.hi, grow: 1.5, at: 0.06, speed, thickness: 6 });
  scene.shapes!.push(
    shadow({ id: "heart-shadow", parent: "heart-pop", color: k.lo, width: 0, height: 0, y: 7, points }),
    { id: "heart-hit", type: "polygon", parent: "heart-pop", x: 0, y: 0, points, fill: { color: k.card }, stroke: { color: k.main, thickness: 9, join: "round" } },
    { id: "heart-selected", type: "polygon", parent: "heart-pop", x: 0, y: 0, points, fill: vgrad(k.hi, k.lo, 80) },
    { id: "heart-light", type: "polygon", parent: "heart-pop", x: -21, y: -20, closed: false, points: [pt(-11, 3, 0), pt(-7, -7, 7), pt(5, -9, 0)], stroke: { color: alpha("#ffffff", 0.85), thickness: 6, cap: "round", join: "round" } },
  );
  const fx = sparks(scene, { prefix: "sp", parent: "root", n: 8, from: 66, to: 112, size: 12, colors: [k.gold, k.pink, k.sky, k.gold], at: 0.1, speed, phase: 0 });

  // Liked pose first: galleries show the first animation.
  pose(scene, "fill_on", [["heart", "scaleX", 1], ["heart", "scaleY", 1], ["heart-selected", "opacity", 1], ["heart-light", "opacity", 1]]);
  pose(scene, "fill_off", [["heart", "scaleX", OFF_SCALE], ["heart", "scaleY", OFF_SCALE], ["heart-selected", "opacity", 0], ["heart-light", "opacity", 0]]);

  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value }] });

  // Pop: deep wind-up, big bounce, settle. Heart is soft, so the peak is a bit taller than wide (volume feel).
  const bounce = (steps: Array<{ at: number; to: number }>, spring = SPRING.pop) => simulate({ from: 1, steps, spring });
  const tall = (sx: Curve) => map(sx, (x) => x * (1 + 0.05 * (Math.max(0, x - 1) / 0.22) ** 2));
  const onX = bounce([{ at: 0, to: 0.82 }, { at: 0.05, to: 1.3 }, { at: 0.18, to: 0.97 }, { at: 0.3, to: 1 }], springFor({ overshoot: 0.1, settle: 0.36 }));
  const onY = tall(onX);
  const offX = bounce([{ at: 0, to: 0.9 }, { at: 0.08, to: 1 }], springFor({ settle: 0.34 }));
  const popDur = durationFrames([onX, onY, offX], o);
  scene.animations!.push(
    { name: "pop_rest", fps: 60, duration: 1, loop: "oneShot", tracks: [hold("heart-pop", "scaleX", 1), hold("heart-pop", "scaleY", 1)] },
    { name: "pop_on", fps: 60, duration: popDur, loop: "oneShot", tracks: [bakeTrack("heart-pop", "scaleX", onX, o), bakeTrack("heart-pop", "scaleY", onY, o)] },
    { name: "pop_off", fps: 60, duration: popDur, loop: "oneShot", tracks: [bakeTrack("heart-pop", "scaleX", offX, o), bakeTrack("heart-pop", "scaleY", offX, o)] },
  );

  // Burst: short round-capped dashes shoot outward (trim end leads, trim start follows), staggered. Trim keeps the
  // motion off x/y and ends empty (start == end), which is also the rest state, so the pop returns without a jump.
  const FAST = springFor({ settle: 0.28 });
  const rest: TrackSpec[] = [], burst: TrackSpec[] = [], curves: Curve[] = [];
  for (let i = 0; i < BURST_N; i++) {
    const a = ((i + 0.5) * 2 * Math.PI) / BURST_N - Math.PI / 2, t0 = 0.08 + i * BURST_STAGGER;
    scene.shapes!.push({ id: `bd${i}`, type: "polygon", parent: "root", x: 0, y: 0, closed: false,
      points: [{ x: R0 * Math.cos(a), y: R0 * Math.sin(a) }, { x: R1 * Math.cos(a), y: R1 * Math.sin(a) }],
      stroke: { color: i % 2 ? k.main : k.gold, thickness: 7, cap: "round", join: "round", trim: { start: 0, end: 0 } }, opacity: 0 });
    const head = simulate({ from: 0, steps: [{ at: t0, to: 1 }], spring: FAST });
    const tail = simulate({ from: 0, steps: [{ at: t0 + 0.06, to: 1 }], spring: FAST });
    // Opacity hides the round cap left at the tip once start == end == 1.
    const fade = simulate({ from: 0, steps: [{ at: t0, to: 1 }, { at: t0 + 0.14, to: 0 }], spring: FAST });
    curves.push(head, tail, fade);
    burst.push(bakeTrack(`bd${i}`, "trimEnd", head, o), bakeTrack(`bd${i}`, "trimStart", tail, o), bakeTrack(`bd${i}`, "opacity", fade, o));
    rest.push(hold(`bd${i}`, "trimEnd", 0), hold(`bd${i}`, "trimStart", 0), hold(`bd${i}`, "opacity", 0));
  }
  burst.push(...wave.tracks, ...fx.tracks); rest.push(...wave.rest, ...fx.rest); curves.push(...wave.curves, ...fx.curves);
  const burstDur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "burst_rest", fps: 60, duration: 1, loop: "oneShot", tracks: rest },
    { name: "burst_on", fps: 60, duration: burstDur, loop: "oneShot", tracks: burst },
    { name: "burst_off", fps: 60, duration: 1, loop: "oneShot", tracks: rest },
  );
  void follow;

  scene.stateMachine = toggleSM({
    input: "liked",
    layers: [{ name: "Fill", off: "fill_off", on: "fill_on", ms: ms(FILL_MS), easing: FILL_EASE }],
    decor: [
      { name: "Pop", rest: "pop_rest", onPop: "pop_on", offPop: "pop_off", popMs: Math.round((popDur * 1000) / 60), mixMs: ms(100) },
      { name: "Burst", rest: "burst_rest", onPop: "burst_on", offPop: "burst_off", popMs: Math.round((burstDur * 1000) / 60) },
    ],
    listeners: [{ target: "heart-hit", type: "click", actions: [{ input: "liked", value: "toggle" }] }],
  });
  return {
    target: "heart", property: "scaleX",
    steps: [{ input: "liked", value: true, advance: 0.7 / speed }, { input: "liked", value: false, advance: 0.7 / speed }, { input: "liked", value: true, advance: 0.7 / speed }],
    expected: [1, OFF_SCALE, 1], tolerance: 0.025,
  };
};
