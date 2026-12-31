// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
// The fox of mascot-idle, posed without a timeline, for the trigger templates mascot-happy and mascot-blink.
import type { SceneSpec, TrackSpec } from "../rivWriter.js";
import { type Curve, map } from "../motion.js";
import { drawFox, foxKit } from "../chars/fox.js";

/** Resting values the timelines have to come back to. */
export const REST = { ear: 17, tail: 38, eyeY: 5 };

export function buildMascotShapes(scene: SceneSpec, palette: Record<string, string>, theme: "light" | "dark", size?: number): void {
  const k = foxKit(scene, palette, 1, theme, size);
  k.shadow(150);
  drawFox(k, "act");
  k.still();
}

/** The eye groups pivot above the eyes, so a closing eye has to come down to where its lash is drawn. */
export const eyeDrop = (lid: Curve): Curve => map(lid, (s) => REST.eyeY + 9 * (1 - s));

/** Swaps the open eyes for the drawn lashes while the lid curve is below `at`. */
export function eyeSwap(lid: Curve, lash: "eyeJoy" | "eyeRest", speed: number, at = 0.5): TrackSpec[] {
  const frame = (i: number) => Math.round(((i / lid.hz) * 60) / speed);
  const from = frame(lid.values.findIndex((v) => v < at)), to = Math.max(from + 1, frame(lid.values.map((v) => v < at).lastIndexOf(true)));
  const swap = (target: string, rest: number): TrackSpec => ({ target, property: "opacity", keyframes: [{ frame: 0, value: rest }, { frame: from, value: 1 - rest, easing: "hold" }, { frame: to, value: rest, easing: "hold" }] });
  return ["L", "R"].flatMap((side) => [swap(`eyes${side}`, 1), swap(`${lash}${side}`, 0)]);
}
