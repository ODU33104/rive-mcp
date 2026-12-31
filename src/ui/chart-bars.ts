// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, vgrad } from "./kit.js";
import { SPRING, springFor, simulate, bakeTrack, durationFrames } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger type: bars grow left to right, stop on the grown pose, restart through a twin state.
const HEIGHTS = [36, 60, 48, 88];
const REST = 0.14; // idle bar height ratio: stubs keep the chart readable before it plays
const AXIS_LEAD = 0.05;
const BAR_STAGGER = 0.055;
const FAST = springFor({ settle: 0.28 }); // short fades without overshoot
const BULGE = springFor({ settle: 0.34 });
const CROSSFADE_MS = 70;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves = [] as ReturnType<typeof simulate>[];
  const add = (target: string, prop: TrackSpec["property"], c: ReturnType<typeof simulate>) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  // --- shapes: each bar scales about its base ---
  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.25, scaleY: 1.25 });
  panel(scene, { id: "card", parent: "stage", width: 180, height: 164, cornerRadius: 20, look: k, theme });
  scene.shapes!.push(
    { id: "title", parent: "stage", type: "rect", x: -42, y: -62, width: 62, height: 9, cornerRadius: 4.5, fill: { color: s.ink } },
    { id: "legend", parent: "stage", type: "ellipse", x: 66, y: -62, width: 11, height: 11, fill: { color: k.pink } },
  );
  for (let i = 0; i < 3; i++) scene.shapes!.push({ id: "grid" + i, parent: "stage", type: "rect", x: 0, y: -37 + i * 33, width: 148, height: 1.5, cornerRadius: 0.75, fill: { color: s.line } });
  HEIGHTS.forEach((h, i) => {
    const key = "bar" + i, last = i === 3;
    scene.groups!.push({ id: key, parent: "stage", x: -54 + i * 36, y: 58, scaleX: 1, scaleY: REST });
    scene.shapes!.push({ id: key + "fill", parent: key, type: "rect", x: 0, y: -h / 2, width: 25, height: h, cornerRadius: 8, fill: last ? vgrad(k.pink, k.hue(70), h, 0) : vgrad(k.hi, k.lo, h, 0) });
  });
  scene.shapes!.push({ id: "baseline", parent: "stage", type: "rect", x: 0, y: 61, width: 148, height: 3, cornerRadius: 1.5, fill: { color: s.line } });

  // --- bars: fast rise, overshoot, settle; taller bars take a little longer. Head bulge peaks with the overshoot ---
  HEIGHTS.forEach((h, i) => {
    const t0 = AXIS_LEAD + i * BAR_STAGGER;
    add("bar" + i, "scaleY", simulate({ from: REST, steps: [{ at: t0, to: 1 }], spring: springFor({ overshoot: 0.1, settle: 0.3 + 0.03 * (h / 76) }) }));
    add("bar" + i, "scaleX", simulate({ from: 1, steps: [{ at: t0 + 0.13, to: 1.05 }, { at: t0 + 0.2, to: 1 }], spring: BULGE }));
  });

  // --- idle: one-frame rest pose; every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [];
  for (let i = 0; i < HEIGHTS.length; i++) idle.push(hold("bar" + i, "scaleY", REST), hold("bar" + i, "scaleX", 1));
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "grow", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "grow2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "grow", animation: "grow" }, { name: "grow2", animation: "grow2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "grow", durationMs: mix, easing: "ease-out", condition: play },
      { from: "grow", to: "grow2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "grow2", to: "grow", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "bar0", property: "scaleY", steps: [{ input: "play", advance: 1.2 / speed }], expected: [1], tolerance: 0.12 };
};
