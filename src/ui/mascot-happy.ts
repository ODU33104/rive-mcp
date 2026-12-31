// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { keyProbe } from "./sm.js";
import { type Curve, SPRING, springFor, simulate, follow, map, squash, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";
import { REST, buildMascotShapes, eyeDrop, eyeSwap } from "./mascot-shared.js";

// Trigger-type: crouch (anticipation) -> jump with stretch -> landing squash -> springs settle.
// The body is the lead; head, ears and tail are springs chasing it, so they trail and flap after it.
const MIX_MS = 40;
const LEAD = 0.04;           // wait out the state mix so the pose blend does not add a velocity kink
const GROUND = 5;            // y of the "mascot" group at rest
const FEET = 79;             // feet offset from the group origin; scale is compensated so they stay on the ground
const HEAD_Y = -35;

// Combines curves sample by sample (all share 240 Hz); velocity by central difference.
function combine(cs: Curve[], fn: (v: number[]) => number): Curve {
  const hz = 240, n = Math.max(...cs.map((c) => c.values.length)) - 1, e = 1e-4;
  const at = (t: number) => fn(cs.map((c) => evalCurve(c, t).p));
  const values: number[] = [], velocities: number[] = [];
  for (let i = 0; i <= n; i++) { const t = i / hz; values.push(at(t)); velocities.push((at(t + e) - at(t - e)) / (2 * e)); }
  return { hz, values, velocities };
}

export const build: UiBuilder = (ctx) => {
  const { scene, speed } = ctx;
  buildMascotShapes(scene, ctx.palette, ctx.theme, 0.92); // smaller than its siblings: the jump needs headroom
  const o = { fps: 60, speed, tolerance: 0.0015 };
  const curves: Curve[] = [], tracks: TrackSpec[] = [];
  const add = (target: string, prop: TrackSpec["property"], c: Curve) => { curves.push(c); tracks.push(bakeTrack(target, prop, c, o)); };

  // Body height: crouch 0.09 s, launch, hang, drop; the drop target is the ground so the spring dips a little on landing.
  const t0 = LEAD;
  const lift = simulate({ from: GROUND, steps: [{ at: t0, to: GROUND + 3.5 }, { at: t0 + 0.08, to: GROUND - 24 }, { at: t0 + 0.19, to: GROUND }], spring: springFor({ overshoot: 0.1, settle: 0.23 }) });
  const { along } = squash(lift, { stretch: 0.0012, max: 0.12, smooth: springFor({ settle: 0.18 }) });
  // Crouch and landing squash share one spring so there is no second discontinuity.
  const press = simulate({ from: 1, steps: [{ at: t0, to: 0.93 }, { at: t0 + 0.08, to: 1 }, { at: t0 + 0.25, to: 0.84 }, { at: t0 + 0.31, to: 1 }], spring: springFor({ overshoot: 0.06, settle: 0.28 }) });
  const sy = combine([along, press], ([a, p]) => a * p);
  const sx = map(sy, (s) => 2 - s);
  add("mascot", "scaleY", sy);
  add("mascot", "scaleX", sx);
  // Feet stay planted whatever the scale does.
  const y = combine([lift, sy], ([h, s]) => h + FEET * (1 - s));
  add("mascot", "y", y);

  const rel = map(lift, (x) => x - GROUND);
  const headLag = follow(rel, SPRING.soft, { gain: 0.14, delay: 0.04 });
  add("head", "y", map(headLag, (x) => HEAD_Y + x));
  const headScale = map(headLag, (x) => 1 - 0.005 * x);
  add("head", "scaleX", headScale);
  add("head", "scaleY", headScale);
  const flap = springFor({ overshoot: 0.35, settle: 0.6 });
  const from = (c: Curve, rest: number) => map(c, (x) => rest + x);
  add("earL", "rotation", from(follow(rel, flap, { gain: 0.42, delay: 0.03 }), -REST.ear));
  add("earR", "rotation", from(follow(rel, flap, { gain: -0.42, delay: 0.05 }), REST.ear));
  add("tail", "rotation", from(follow(rel, springFor({ overshoot: 0.4, settle: 0.7 }), { gain: 0.7, delay: 0.07 }), REST.tail));

  // The eyes shut into smiles and the mouth opens with the jump, and both return at the end; no overshoot keeps 0..1.
  const FADE = springFor({ settle: 0.2 });
  const on = (to: number, rest: number, tIn: number, tOut: number) => simulate({ from: rest, steps: [{ at: tIn, to }, { at: tOut, to: rest }], spring: FADE });
  const lid = on(0.12, 1, t0 + 0.03, t0 + 0.95);
  for (const e of ["eyesL", "eyesR"]) { add(e, "scaleY", lid); add(e, "y", eyeDrop(lid)); }
  tracks.push(...eyeSwap(lid, "eyeJoy", speed));
  const jaw = on(1, 0.02, t0 + 0.05, t0 + 0.95);
  add("jaw", "scaleY", jaw);
  add("jaw", "opacity", map(jaw, (v) => Math.min(1, Math.max(0, (v - 0.02) * 5))));

  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle: TrackSpec[] = [
    hold("mascot", "y", GROUND), hold("mascot", "scaleX", 1), hold("mascot", "scaleY", 1),
    hold("head", "y", HEAD_Y), hold("head", "scaleX", 1), hold("head", "scaleY", 1),
    hold("earL", "rotation", -REST.ear), hold("earR", "rotation", REST.ear), hold("tail", "rotation", REST.tail),
    ...["eyesL", "eyesR"].flatMap((e) => [hold(e, "scaleY", 1), hold(e, "y", REST.eyeY), hold(e, "opacity", 1)]),
    hold("eyeJoyL", "opacity", 0), hold("eyeJoyR", "opacity", 0), hold("jaw", "scaleY", 0.02), hold("jaw", "opacity", 0),
  ];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "happy", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "happy2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );
  const mix = Math.round(MIX_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "happy", animation: "happy" }, { name: "happy2", animation: "happy2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "happy", durationMs: mix, easing: "ease-out", condition: play },
      { from: "happy", to: "happy2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "happy2", to: "happy", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return keyProbe(scene, "happy", "mascot", "y", "play", mix);
};
