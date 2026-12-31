// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, shadow, vgrad, alpha } from "./kit.js";
import { SPRING, simulate, bakeTrack, durationFrames } from "../motion.js";
import { pose, toggleSM } from "./sm.js";

type Bz = [number, number, number, number];
// Unlocking: the shackle springs up and settles back a little (y2 > 1). Locking: slow start, then it drops and stops dead (y2 = 1).
const OPEN_EASE: Bz = [0.3, 0, 0.3, 1.5], OPEN_MS = 280;
const SHUT_EASE: Bz = [0.5, 0, 0.7, 1], SHUT_MS = 180;
const BODY_Y = 18; // body group origin = case centre, so rotation pivots about the case
const CLICK_AT = 0.15; // the click lands when the shackle is seated

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const c = look(palette, theme);
  const ms = (n: number) => Math.round(n / speed);
  const input = "isLocked";

  // Everything hangs off "body" so the click dip / wobble moves the shackle and case together.
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 8, scaleX: 1.4, scaleY: 1.4 },
    { id: "body", parent: "stage", x: 0, y: BODY_Y },
    { id: "shackle", parent: "body", x: 16, y: -29 - BODY_Y },
    { id: "shackle-pivot", parent: "shackle", x: -40, y: 20, rotation: -28 },
    { id: "key-symbol", parent: "body", x: 0, y: 0 },
  );
  scene.shapes!.push(
    shadow({ id: "case-shadow", parent: "body", color: c.lo, width: 96, height: 74, y: 9, cornerRadius: 20, blur: 18 }),
    {
      id: "shackle-outline", type: "polygon", parent: "shackle-pivot", x: 0, y: 0, closed: false,
      points: [
        { x: 0, y: 0 },
        { x: 0, y: -28, cubic: { rotation: -90, inRotation: 90, inDistance: 0, outDistance: 13.3 } },
        { x: 24, y: -52, cubic: { rotation: 0, distance: 13.3 } },
        { x: 48, y: -28, cubic: { rotation: 90, inRotation: -90, inDistance: 13.3, outDistance: 0 } },
        { x: 48, y: -5 },
      ],
      stroke: { color: "#98A1B8", thickness: 13, cap: "round", join: "round" },
    },
    { id: "case", type: "rect", parent: "body", x: 0, y: 0, width: 96, height: 74, cornerRadius: 20, z: 1, fill: vgrad(c.hi, c.lo, 74) },
    { id: "case-rim", type: "rect", parent: "body", x: 0, y: 0, width: 89, height: 67, cornerRadius: 17, z: 1, stroke: { color: alpha("#ffffff", 0.3), thickness: 2.5 } },
    { id: "keyhole", type: "ellipse", parent: "key-symbol", x: 0, y: 10 - BODY_Y, width: 19, height: 19, fill: { color: "#FFFFFF" }, z: 2 },
    { id: "keyslot", type: "rect", parent: "key-symbol", x: 0, y: 23 - BODY_Y, width: 9, height: 20, cornerRadius: 3.5, fill: { color: "#FFFFFF" }, z: 2 },
  );

  // true = locked. The left leg stays anchored: shackle.x and pivot.x change by the same amount in opposite directions.
  const sy = (y: number) => y - BODY_Y;
  pose(scene, "shackle_off", [["shackle", "x", 16], ["shackle", "y", sy(-29)], ["shackle-pivot", "x", -40], ["shackle-pivot", "rotation", -28]]);
  pose(scene, "shackle_on", [["shackle", "x", 0], ["shackle", "y", sy(-17)], ["shackle-pivot", "x", -24], ["shackle-pivot", "rotation", 0]]);

  // Click flourish: locking dips and wobbles after the shackle seats; unlocking is a light hop.
  const o = { fps: 60, speed };
  const dipY = simulate({ from: 0, steps: [{ at: CLICK_AT, to: 5 }, { at: CLICK_AT + 0.07, to: 0 }], spring: SPRING.pop, hold: 0.05 });
  const wob = simulate({ from: 0, steps: [{ at: CLICK_AT, to: 6 }, { at: CLICK_AT + 0.05, to: 0 }], spring: SPRING.wobble, hold: 0.05 });
  const hop = simulate({ from: 0, steps: [{ at: 0, to: -3.5 }, { at: 0.08, to: 0 }], spring: SPRING.soft, hold: 0.05 });
  const still = simulate({ from: 0, steps: [{ at: 0, to: 0 }], spring: SPRING.soft });
  const durOn = durationFrames([dipY, wob], o), durOff = durationFrames([hop], o);
  const rest = [{ target: "body", property: "y" as const, keyframes: [{ frame: 0, value: 0 }] }, { target: "body", property: "rotation" as const, keyframes: [{ frame: 0, value: 0 }] }];
  scene.animations!.push(
    { name: "click_rest", fps: 60, duration: 1, loop: "oneShot", tracks: rest },
    { name: "click_on", fps: 60, duration: durOn, loop: "oneShot", tracks: [bakeTrack("body", "y", dipY, o), bakeTrack("body", "rotation", wob, o)] },
    { name: "click_off", fps: 60, duration: durOff, loop: "oneShot", tracks: [bakeTrack("body", "y", hop, o), bakeTrack("body", "rotation", still, o)] },
  );

  scene.stateMachine = toggleSM({
    input,
    layers: [
      { name: "Shackle", off: "shackle_off", on: "shackle_on", ms: ms(SHUT_MS), easing: SHUT_EASE, msOff: ms(OPEN_MS), easingOff: OPEN_EASE },
    ],
    decor: { name: "Click", rest: "click_rest", onPop: "click_on", offPop: "click_off", popMs: Math.round((Math.max(durOn, durOff) * 1000) / 60) },
    listeners: [{ target: "case", type: "click", actions: [{ input, value: "toggle" }] }],
  });
  const advance = 0.7 / speed;
  return {
    target: "shackle", property: "x",
    steps: [{ input, value: true, advance }, { input, value: false, advance }, { input, value: true, advance }],
    expected: [0, 16, 0],
    tolerance: 0.025,
  };
};
