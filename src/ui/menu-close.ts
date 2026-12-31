// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel } from "./kit.js";
import { SPRING, simulate, bakeTrack, durationFrames } from "../motion.js";
import { pose, toggleSM } from "./sm.js";

const D = 20; // distance of the outer bars from the center
type Bz = [number, number, number, number];
// Slight overshoot past 45 degrees; bars are rigid so no stretching, only timing differs per bar.
const TOP_EASE: Bz = [0.3, 0, 0.3, 1.45], TOP_BACK: Bz = [0.3, 0, 0.3, 1.12];
const BOT_EASE: Bz = [0.5, 0, 0.3, 1.45], BOT_BACK: Bz = [0.45, 0, 0.3, 1.12];
const MID_EASE: Bz = [0.2, 0.15, 0.5, 1], MID_BACK: Bz = [0.6, 0, 0.3, 1]; // back: lazy start so the middle bar reappears last

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const ms = (n: number) => Math.round(n / speed);

  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: -4, scaleX: 1.5, scaleY: 1.5 },
    { id: "squeeze", parent: "stage", x: 0, y: 0 },
    { id: "top", parent: "squeeze", x: 0, y: -D },
    { id: "bottom", parent: "squeeze", x: 0, y: D },
  );
  const bar = (id: string, parent: string, color: string) =>
    ({ id, type: "rect" as const, parent, x: 0, y: 0, width: 64, height: 10, cornerRadius: 5, fill: { color } });
  panel(scene, { id: "face", parent: "squeeze", width: 118, height: 118, cornerRadius: 30, look: k, theme });
  scene.shapes!.push(bar("upper", "top", s.ink), bar("middle", "squeeze", k.main), bar("lower", "bottom", s.ink));

  pose(scene, "top_off", [["top", "y", -D], ["top", "rotation", 0]]);
  pose(scene, "top_on", [["top", "y", 0], ["top", "rotation", 45]]);
  pose(scene, "bot_off", [["bottom", "y", D], ["bottom", "rotation", 0]]);
  pose(scene, "bot_on", [["bottom", "y", 0], ["bottom", "rotation", -45]]);
  pose(scene, "mid_off", [["middle", "scaleX", 1], ["middle", "opacity", 1]]);
  pose(scene, "mid_on", [["middle", "scaleX", 0], ["middle", "opacity", 0]]);

  // Small press of the whole card on both toggles.
  const o = { fps: 60, speed };
  const press = (to: number) => simulate({ from: 1, steps: [{ at: 0, to }, { at: 0.07, to: 1 }], spring: SPRING.pop });
  const mk = (name: string, to: number) => {
    const c = press(to);
    return { name, fps: 60, duration: durationFrames([c], o), loop: "oneShot" as const, tracks: [bakeTrack("squeeze", "scaleX", c, o), bakeTrack("squeeze", "scaleY", c, o)] };
  };
  const on = mk("squeeze_on", 0.94), off = mk("squeeze_off", 0.95);
  const kf = (target: string, property: "scaleX" | "scaleY") => ({ target, property, keyframes: [{ frame: 0, value: 1 }] });
  scene.animations!.push(
    { name: "squeeze_rest", fps: 60, duration: 1, loop: "oneShot", tracks: [kf("squeeze", "scaleX"), kf("squeeze", "scaleY")] },
    on, off,
  );

  scene.stateMachine = toggleSM({
    input: "isOpen",
    layers: [
      { name: "Top", off: "top_off", on: "top_on", ms: ms(260), easing: TOP_EASE, msOff: ms(235), easingOff: TOP_BACK },
      { name: "Bottom", off: "bot_off", on: "bot_on", ms: ms(300), easing: BOT_EASE, msOff: ms(255), easingOff: BOT_BACK },
      { name: "Middle", off: "mid_off", on: "mid_on", ms: ms(160), easing: MID_EASE, msOff: ms(200), easingOff: MID_BACK },
    ],
    decor: { name: "Squeeze", rest: "squeeze_rest", onPop: "squeeze_on", offPop: "squeeze_off", popMs: Math.round((Math.max(on.duration, off.duration) * 1000) / 60) },
    listeners: [{ target: "face", type: "click", actions: [{ input: "isOpen", value: "toggle" }] }],
  });
  const adv = 0.7 / speed;
  return {
    target: "top", property: "y",
    steps: [{ input: "isOpen", value: true, advance: adv }, { input: "isOpen", value: false, advance: adv }, { input: "isOpen", value: true, advance: adv }],
    expected: [0, -D, 0], tolerance: 0.025,
  };
};
