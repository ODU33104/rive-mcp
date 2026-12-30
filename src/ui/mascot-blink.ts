// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { keyProbe } from "./sm.js";
import { type Curve, simulate, springFor, evalCurve, bakeTrack, durationFrames } from "../motion.js";
import type { TrackSpec, KeyframeSpec } from "../rivWriter.js";
import { buildMascotShapes } from "./mascot-shared.js";

// Trigger-type: one blink (close 0.09 s, hold at least two output frames, open 0.12 s) with a tiny head nod that starts 0.03 s later.
const MIX_MS = 60;
// Everything waits out the state mix so the eyes (1 in the idle pose) are not dragged by the blend weight; its end would leave a velocity kink.
const LEAD = 0.07;
const CLOSED = 0.075;
const HEAD_Y = -35;
const sm = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * t * (t * (6 * t - 15) + 10); };

// Samples fn at 240 Hz; velocity by central difference (fn is C1 and flat at both ends).
function sample(dur: number, fn: (t: number) => number): Curve {
  const hz = 240, n = Math.round(dur * hz), e = 1e-4;
  const values: number[] = [], velocities: number[] = [];
  for (let i = 0; i <= n; i++) { const t = i / hz; values.push(fn(t)); velocities.push((fn(t + e) - fn(t - e)) / (2 * e)); }
  return { hz, values, velocities };
}

export const build: UiBuilder = (ctx) => {
  const { scene, speed } = ctx;
  buildMascotShapes(scene, ctx.palette, ctx.theme);
  const o = { fps: 60, speed, tolerance: 0.0008 };
  const curves: Curve[] = [], tracks: TrackSpec[] = [];
  // The closed pose must span two output frames or fast playback skips it and the eye never shuts.
  const shut = Math.max(0.02, (2 * speed) / 60), open = 0.09 + shut;
  const lid = sample(LEAD + open + 0.12, (t0) => { const t = t0 - LEAD; return t < 0 ? 1 : t < 0.09 ? 1 - (1 - CLOSED) * sm(t / 0.09) : t < open ? CLOSED : t < open + 0.12 ? CLOSED + (1 - CLOSED) * sm((t - open) / 0.12) : 1; });
  // Head dips once and returns; the second target is set before the first is reached, so the dip stays small.
  const nod = simulate({ from: HEAD_Y, steps: [{ at: LEAD + 0.03, to: HEAD_Y + 2.6 }, { at: LEAD + 0.12, to: HEAD_Y }], spring: springFor({ overshoot: 0.05, settle: 0.34 }) });
  for (const e of ["eyesL", "eyesR"]) { curves.push(lid); tracks.push(bakeTrack(e, "scaleY", lid, o)); }
  curves.push(nod); tracks.push(bakeTrack("head", "y", nod, o));

  const hold = (target: string, property: TrackSpec["property"], value: number): TrackSpec => ({ target, property, keyframes: [{ frame: 0, value } as KeyframeSpec] });
  const idle = [hold("eyesL", "scaleY", 1), hold("eyesR", "scaleY", 1), hold("head", "y", HEAD_Y)];
  const dur = durationFrames(curves, o);
  scene.animations!.push(
    { name: "blink", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "blink2", fps: 60, duration: dur, loop: "oneShot", tracks },
    { name: "idle", fps: 60, duration: 1, loop: "oneShot", tracks: idle },
  );
  const mix = Math.round(MIX_MS / speed), play = { input: "play" };
  scene.stateMachine = {
    name: "Main", inputs: [{ name: "play", type: "trigger" }],
    states: [{ name: "idle", animation: "idle" }, { name: "blink", animation: "blink" }, { name: "blink2", animation: "blink2" }],
    transitions: [
      { from: "entry", to: "idle" },
      { from: "idle", to: "blink", durationMs: mix, easing: "ease-out", condition: play },
      { from: "blink", to: "blink2", durationMs: mix, easing: "ease-out", condition: play },
      { from: "blink2", to: "blink", durationMs: mix, easing: "ease-out", condition: play },
    ],
  };
  return keyProbe(scene, "blink", "eyesL", "scaleY", "play", mix);
};
