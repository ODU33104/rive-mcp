// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { keyProbe } from "./sm.js";
import { SPRING, springFor, simulate, follow, map, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { Curve } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";

// Trigger-type: a head-shake that stops on its rest pose; restarts through a twin state (see success-check.ts).
const CROSSFADE_MS = 70;
const FAST = springFor({ settle: 0.28 }); // no overshoot: trim must stay within 0..1
const SHAKE = springFor({ overshoot: 0.4, settle: 0.46 });
const LAG = springFor({ overshoot: 0.1, settle: 0.3 });
const KICK = 12, SHAKE_AT = 0.12, KICK_MS = 0.045;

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

  // --- shapes (figures kept from the old template) ---
  scene.groups!.push({ id: "error-badge", parent: "root", x: 0, y: 0 });
  scene.shapes!.push(
    { id: "halo", parent: "error-badge", type: "ellipse", x: 0, y: 0, width: 124, height: 124, fill: { color: palette.primarySoft } },
    { id: "disc", parent: "error-badge", type: "ellipse", x: 0, y: 0, width: 94, height: 94, fill: { color: palette.primaryStrong } },
  );
  for (const [i, sign] of [-1, 1].entries()) {
    scene.shapes!.push({ id: "cross" + i, parent: "error-badge", type: "polygon", x: 0, y: 0, closed: false, points: [{ x: -18, y: -18 * sign }, { x: 18, y: 18 * sign }],
      stroke: { color: "#FFFFFF", thickness: 9, cap: "round", trim: { start: 0, end: 1 } } });
  }

  // --- shake: pop (1 -> 0.92 -> 1.06 -> 1), then a quick kick left released into a damped wobble ---
  add("error-badge", both, simulate({ from: 1, steps: [{ at: 0, to: 0.92 }, { at: 0.07, to: 1.06 }, { at: 0.15, to: 1 }], spring: SPRING.pop }));
  const x = simulate({ from: 0, steps: [{ at: SHAKE_AT, to: -KICK }, { at: SHAKE_AT + KICK_MS, to: 0 }], spring: SHAKE });
  add("error-badge", ["x"], x);
  // Head turns with the shake, a beat late.
  add("error-badge", ["rotation"], follow(x, LAG, { gain: 0.4, delay: 0.03 }));
  // Halo trails the badge: relative offset = lagged x minus x, so its world position lags by 0.04 s.
  const lag = follow(x, LAG, { delay: 0.04 });
  const n = Math.max(lag.values.length, x.values.length);
  const rel: Curve = { hz: x.hz, values: [], velocities: [] };
  for (let i = 0; i < n; i++) {
    const t = i / x.hz, a = evalCurve(lag, t), b = evalCurve(x, t);
    rel.values.push(a.p - b.p); rel.velocities.push(a.v - b.v);
  }
  add("halo", ["x"], rel);
  // Strokes draw in one after the other, no overshoot.
  add("cross0", ["trimEnd"], simulate({ from: 0, steps: [{ at: 0.05, to: 1 }], spring: FAST }));
  add("cross1", ["trimEnd"], simulate({ from: 0, steps: [{ at: 0.13, to: 1 }], spring: FAST }));

  // --- idle: one-frame rest pose; every animated property is keyed ---
  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    ...both.map((p) => hold("error-badge", p, 1)), hold("error-badge", "x", 0), hold("error-badge", "rotation", 0),
    hold("halo", "x", 0), hold("cross0", "trimEnd", 1), hold("cross1", "trimEnd", 1),
  ];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "error", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "error2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );

  const mix = Math.round(CROSSFADE_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "error", animation: "error" }, { name: "error2", animation: "error2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "error", durationMs: mix, easing: "ease-out", condition: play },
      { from: "error", to: "error2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "error2", to: "error", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return keyProbe(scene, "error", "error-badge", "x", "play", mix);
};
