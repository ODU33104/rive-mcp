// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, soft } from "./kit.js";
import { SPRING, follow, map, squash, bakeTrack, durationFrames, type Curve } from "../motion.js";
import { pose, toggleSM, easeCurve } from "./sm.js";

const X = 27; // knob travel; the rail is 112 wide, so +-27 plus overshoot stays inside
// Negative y1 = wind-up away from the target, y2 > 1 = overshoot past it (measured with ui-dev, see report).
const KNOB_EASE: [number, number, number, number] = [0.3, -0.15, 0.35, 1.1];
const KNOB_MS = 260;

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);

  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.6, scaleY: 1.6 }, { id: "knob", parent: "stage", x: X, y: 0 }, { id: "knob-squash", parent: "knob", x: 0, y: 0 });
  const rect = { type: "rect" as const, parent: "stage" };
  scene.shapes!.push(
    shadow({ id: "track-glow", parent: "stage", color: k.main, width: 112, height: 52, y: 8, cornerRadius: 26, blur: 16 }),
    { ...rect, id: "track", x: 0, y: 0, width: 112, height: 60, cornerRadius: 30, fill: { color: k.neutral } },
    { ...rect, id: "track-active", x: 0, y: 0, width: 112, height: 60, cornerRadius: 30, fill: vgrad(k.hi, k.lo, 60) },
    { type: "ellipse", id: "knob-shadow", parent: "stage", x: X, y: 2, width: 54, height: 54, fill: soft("#101522", 1, 27), opacity: 0.22 },
    { type: "ellipse", id: "knob-disc", parent: "knob-squash", x: 0, y: 0, width: 48, height: 48, fill: vgrad("#ffffff", "#eef0f7", 48) },
    { type: "ellipse", id: "knob-glint", parent: "knob-squash", x: 0, y: 0, width: 14, height: 14, fill: { color: k.main } },
  );

  // Poses: each layer moves one thing with its own timing, all from the same bool.
  // On poses first: galleries show the first animation.
  pose(scene, "knob_on", [["knob", "x", X]]);
  pose(scene, "track_on", [["track-active", "opacity", 1], ["track-glow", "opacity", 1]]);
  pose(scene, "knob_off", [["knob", "x", -X]]);
  pose(scene, "track_off", [["track-active", "opacity", 0], ["track-glow", "opacity", 0]]);
  pose(scene, "shadow_off", [["knob-shadow", "x", -X]]);
  pose(scene, "shadow_on", [["knob-shadow", "x", X]]);

  // Flourish: derived from the knob's own path, so it always matches the pose layer's motion.
  const o = { fps: 60, speed };
  const GLINT = [0, 0], SH_Y = 2, SH_A = 0.22;
  const flourish = (from: number, to: number) => {
    const lead = easeCurve(from, to, KNOB_EASE, KNOB_MS / 1000);
    // Weight the speed by sin^2 over the move so every derived channel starts and ends exactly at rest.
    const N = lead.values.length - 1;
    const w = (i: number) => Math.sin((Math.PI * i) / N) ** 2;
    const v = lead.velocities.map((x, i) => x * w(i));
    const vmax = Math.max(...v.map(Math.abs));
    const { along } = squash({ ...lead, velocities: v }, { stretch: 0.0003, max: 0.06 });
    const ring = follow(along, SPRING.pop); // rings around 1 after landing: a small squash
    const sx = ring, sy = map(ring, (a) => 1 / a);
    const withV = { ...lead, values: v, velocities: v }; // map() reads velocities; values carry the weighted speed
    const energy = map(withV, (x) => Math.min(1, (x / vmax) ** 2));
    const lag = (k: number) => follow(map(withV, (x) => k * x), SPRING.soft, { delay: 0.04 });
    const gx = map(lag(-0.006), (x) => GLINT[0] + x), gy = map(lag(-0.0015), (x) => GLINT[1] + x);
    const shY = follow(map(energy, (e) => SH_Y + 2 * e), SPRING.soft), shA = follow(map(energy, (e) => SH_A + 0.12 * e), SPRING.soft);
    const curves: Curve[] = [sx, sy, gx, gy, shY, shA];
    return {
      duration: durationFrames(curves, o),
      tracks: [
        bakeTrack("knob-squash", "scaleX", sx, o), bakeTrack("knob-squash", "scaleY", sy, o),
        bakeTrack("knob-glint", "x", gx, o), bakeTrack("knob-glint", "y", gy, o),
        bakeTrack("knob-shadow", "y", shY, o), bakeTrack("knob-shadow", "opacity", shA, o),
      ],
    };
  };
  const on = flourish(-X, X), off = flourish(X, -X);
  const kf = (target: string, property: Parameters<typeof pose>[2][number][1], v: number) => ({ target, property, keyframes: [{ frame: 0, value: v }] });
  scene.animations!.push(
    {
      name: "decor_rest", fps: 60, duration: 1, loop: "oneShot",
      tracks: [kf("knob-squash", "scaleX", 1), kf("knob-squash", "scaleY", 1), kf("knob-glint", "x", GLINT[0]), kf("knob-glint", "y", GLINT[1]), kf("knob-shadow", "y", SH_Y), kf("knob-shadow", "opacity", SH_A)],
    },
    { name: "decor_on", fps: 60, duration: on.duration, loop: "oneShot", tracks: on.tracks },
    { name: "decor_off", fps: 60, duration: off.duration, loop: "oneShot", tracks: off.tracks },
  );

  scene.stateMachine = toggleSM({
    layers: [
      { name: "Knob", off: "knob_off", on: "knob_on", ms: ms(KNOB_MS), easing: KNOB_EASE },
      { name: "Track", off: "track_off", on: "track_on", ms: ms(200), easing: [0.2, 0, 0.1, 1] },
      { name: "Shadow", off: "shadow_off", on: "shadow_on", ms: ms(320), easing: [0.25, 0, 0.2, 1.1] },
    ],
    decor: { rest: "decor_rest", onPop: "decor_on", offPop: "decor_off", popMs: Math.round((Math.max(on.duration, off.duration) * 1000) / 60) },
    listeners: [{ target: "track", type: "click", actions: [{ input: "isOn", value: "toggle" }] }],
  });
  return {
    target: "knob", property: "x",
    steps: [{ input: "isOn", value: true, advance: 0.6 / speed }, { input: "isOn", value: false, advance: 0.6 / speed }],
    expected: [X, -X],
  };
};
