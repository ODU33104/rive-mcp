// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, vgrad, soft } from "./kit.js";
import { SPRING, springFor, simulate, bakeTrack, durationFrames } from "../motion.js";
import { evalCurve } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger type: parcel drops into the basket, cart absorbs it, parcel fades out; stops on that pose and restarts through a twin state.
const Y0 = -62, Y1 = -25; // parcel start / landing height (same as the old template)
const HALF_H = 13; // half the box height: the squash pivots on the box bottom
const FALL_AT = 0.03; // fade-in head start
const FAST = springFor({ settle: 0.28 });
const CROSSFADE_MS = 70;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), sf = surface(k, theme);
  const metal = theme === "dark" ? "#C3C9DA" : "#4B536B";
  const o = { fps: 60, speed };
  const tracks: TrackSpec[] = [];
  const curves: Curve[] = [];
  const add = (target: string, prop: TrackSpec["property"], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };
  const pt = (x: number, y: number, radius = 0) => ({ x, y, ...(radius ? { radius } : {}) });
  const line = (id: string, x: number, y: number, points: ReturnType<typeof pt>[], color: string, thickness: number) =>
    ({ id, parent: "cart", type: "polygon" as const, x, y, points, closed: false, stroke: { color, thickness, cap: "round" as const, join: "round" as const } });

  // --- shapes ---
  scene.groups!.push({ id: "stage", parent: "root", x: -4, y: 10, scaleX: 1.5, scaleY: 1.5 });
  scene.shapes!.push({ id: "floor", parent: "stage", type: "ellipse", x: 8, y: 36, width: 104, height: 12, fill: soft(k.lo, 0.35, 52) });
  scene.groups!.push({ id: "cart", parent: "stage", x: 0, y: 0 }, { id: "parcel", parent: "stage", x: 0, y: Y0, opacity: 0 }, { id: "badge", parent: "stage", x: 46, y: -36, opacity: 0, scaleX: 0.4, scaleY: 0.4 });
  scene.shapes!.push(
    line("handle", -39, -27, [pt(-16, -9), pt(0, -9), pt(13, 41, 4), pt(70, 41)], metal, 7),
    { id: "basket", parent: "cart", type: "polygon", x: 0, y: 0, points: [pt(-33, -24, 6), pt(53, -24, 6), pt(41, 12, 8), pt(-21, 12, 8)], fill: vgrad(k.hi, k.lo, 36) },
  );
  for (const x of [-14, 10, 33]) scene.shapes!.push(line("slot" + x, x, -6, [pt(0, -9), pt(0, 9)], "#ffffff", 5));
  for (const x of [-17, 35]) scene.shapes!.push({ id: "wheel" + x, parent: "cart", type: "ellipse", x, y: 27, width: 15, height: 15, fill: { color: sf.top }, stroke: { color: metal, thickness: 5 } });
  scene.shapes!.push(
    { id: "box", parent: "parcel", type: "rect", x: 0, y: 0, width: 31, height: 26, cornerRadius: 6, fill: vgrad("#FFD666", "#F0A020", 26) },
    { id: "tape", parent: "parcel", type: "rect", x: 0, y: 0, width: 7, height: 26, cornerRadius: 1, fill: { color: "#FFF1C2" } },
    { id: "badge-dot", parent: "badge", type: "ellipse", x: 0, y: 0, width: 28, height: 28, fill: { color: k.pink }, stroke: { color: "#ffffff", thickness: 3 } },
    { id: "badge-h", parent: "badge", type: "rect", x: 0, y: 0, width: 13, height: 4, cornerRadius: 2, fill: { color: "#ffffff" } },
    { id: "badge-v", parent: "badge", type: "rect", x: 0, y: 0, width: 4, height: 13, cornerRadius: 2, fill: { color: "#ffffff" } },
  );

  // --- parcel fall: parabola (gravity) into a quintic that brakes to rest, so velocity and acceleration stay continuous ---
  const TAU = 0.14, BRAKE = 0.07, ACC = 2400, T1 = FALL_AT + TAU;
  const p1 = Y0 + 0.5 * ACC * TAU * TAU, v1 = ACC * TAU;
  const quint = (u: number) => { // quintic Hermite from (p1, v1, ACC) to (Y1, 0, 0) over BRAKE
    const h = BRAKE, d0 = p1, d1 = v1 * h, d2 = ACC * h * h;
    const c3 = -10 * d0 - 6 * d1 - 1.5 * d2 + 10 * Y1, c4 = 15 * d0 + 8 * d1 + 1.5 * d2 - 15 * Y1, c5 = -6 * d0 - 3 * d1 - 0.5 * d2 + 6 * Y1;
    return { p: d0 + d1 * u + 0.5 * d2 * u * u + c3 * u ** 3 + c4 * u ** 4 + c5 * u ** 5,
             v: (d1 + d2 * u + 3 * c3 * u * u + 4 * c4 * u ** 3 + 5 * c5 * u ** 4) / h };
  };
  const fallAt = (t: number) => {
    if (t <= FALL_AT) return { p: Y0, v: 0 };
    if (t <= T1) { const x = t - FALL_AT; return { p: Y0 + 0.5 * ACC * x * x, v: ACC * x }; }
    if (t < T1 + BRAKE) return quint((t - T1) / BRAKE);
    return { p: Y1, v: 0 };
  };
  const tLand = T1 + 0.04;
  const hit = simulate({ from: 0, steps: [{ at: tLand, to: -0.3 }, { at: tLand + 0.035, to: 0 }], spring: springFor({ overshoot: 0.05, settle: 0.3 }), hold: 0.3 });
  const n = hit.values.length + 48; // pad so the baked tail ends at rest
  const sy = (t: number) => 1 + 0.1 * Math.max(0, fallAt(t).v) / v1 + evalCurve(hit, t).p;
  const sample = (f: (t: number) => number): Curve => {
    const values: number[] = [], velocities: number[] = [], e = 1 / 3840;
    for (let i = 0; i < n; i++) { const t = i / 240; values.push(f(t)); velocities.push((f(t + e) - f(t - e)) / (2 * e)); }
    return { hz: 240, values, velocities };
  };
  const fine = { ...o, tolerance: 0.0008 };
  for (const [p, f] of [["scaleY", sy], ["scaleX", (t: number) => 2 - sy(t)]] as const) { const c = sample(f); curves.push(c); tracks.push(bakeTrack("parcel", p, c, fine)); }
  add("parcel", "y", sample((t) => fallAt(t).p + HALF_H * (1 - sy(t))));
  add("parcel", "opacity", simulate({ from: 0, steps: [{ at: 0, to: 1 }, { at: tLand + 0.1, to: 0 }], spring: FAST }));

  // --- cart takes the hit slightly after landing: sink, bounce back, small tilt ---
  const tc = tLand + 0.025;
  add("cart", "y", simulate({ from: 0, steps: [{ at: tc, to: 3.5 }, { at: tc + 0.06, to: 0 }], spring: SPRING.pop }));
  add("cart", "rotation", simulate({ from: 0, steps: [{ at: tc, to: 1.6 }, { at: tc + 0.07, to: 0 }], spring: SPRING.soft }));

  // --- the count badge pops once the parcel is in, and stays as the aftertaste ---
  const badge = simulate({ from: 0.4, steps: [{ at: tLand + 0.08, to: 1 }], spring: SPRING.pop });
  add("badge", "scaleX", badge);
  add("badge", "scaleY", badge);
  add("badge", "opacity", simulate({ from: 0, steps: [{ at: tLand + 0.08, to: 1 }], spring: FAST }));

  // --- idle: one-frame rest pose ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [hold("parcel", "y", Y0), hold("parcel", "opacity", 0), hold("parcel", "scaleX", 1), hold("parcel", "scaleY", 1), hold("cart", "y", 0), hold("cart", "rotation", 0), hold("badge", "scaleX", 0.4), hold("badge", "scaleY", 0.4), hold("badge", "opacity", 0)];
  const dur = durationFrames(curves, o);
  // First in the list so galleries show the finished "added" picture; the state machine never uses it.
  const preview: TrackSpec[] = [hold("parcel", "y", Y1 - 6), hold("parcel", "opacity", 1), hold("parcel", "scaleX", 1), hold("parcel", "scaleY", 1), hold("cart", "y", 0), hold("cart", "rotation", 0), hold("badge", "scaleX", 1), hold("badge", "scaleY", 1), hold("badge", "opacity", 1)];
  scene.animations!.push(
    { name: "preview", fps: 60, duration: 1, loop: "oneShot", tracks: preview },
    { name: "add", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "add2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "add", animation: "add" }, { name: "add2", animation: "add2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "add", durationMs: mix, easing: "ease-out", condition: play },
      { from: "add", to: "add2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "add2", to: "add", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return { target: "parcel", property: "y", steps: [{ input: "play", advance: 1.2 / speed }], expected: [Y1], tolerance: 0.5 };
};

