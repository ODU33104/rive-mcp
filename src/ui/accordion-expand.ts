// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, vgrad } from "./kit.js";
import { pose, toggleSM } from "./sm.js";

const S_CLOSED = 0.02;
type Bezier = [number, number, number, number];

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const ms = (n: number) => Math.round(n / speed);
  const rect = (id: string, parent: string, x: number, y: number, width: number, height: number, cornerRadius: number, color: string) =>
    ({ type: "rect" as const, id, parent, x, y, width, height, cornerRadius, fill: { color } });
  const chevron = (id: string, parent: string, x: number, y: number, color: string) => ({
    type: "polygon" as const, id, parent, x, y, closed: false,
    points: [{ x: -6, y: -3 }, { x: 0, y: 3 }, { x: 6, y: -3 }],
    stroke: { color, thickness: 3.5, cap: "round" as const, join: "round" as const },
  });
  // Three stacked items make it read as an accordion even while closed; the lower two make room when the first opens.
  // "content" is only the panel surface (origin at its top edge); rows live in sibling groups so they fade without being squashed.
  scene.groups!.push(
    { id: "stage", parent: "root", x: 0, y: 6, scaleX: 1.2, scaleY: 1.2 },
    { id: "next", parent: "stage", x: 0, y: -15 },
    { id: "next2", parent: "stage", x: 0, y: 26 },
    { id: "head", parent: "stage", x: 0, y: -56 },
    { id: "chevron", parent: "stage", x: 62, y: -56, rotation: 0 },
    { id: "content", parent: "stage", x: 0, y: -34, scaleY: S_CLOSED, opacity: 0 },
    { id: "content1", parent: "stage", x: 0, y: -34 + 6, opacity: 0 },
    { id: "content2", parent: "stage", x: 0, y: -34 + 6, opacity: 0 },
  );
  for (const [i, id] of ["next", "next2"].entries()) {
    panel(scene, { id: id + "-card", parent: id, width: 168, height: 35, cornerRadius: 11, look: k, theme });
    scene.shapes!.push(
      rect(id + "-icon", id, -64, 0, 16, 16, 8, s.line),
      rect(id + "-line", id, -18 - i * 6, 0, 62 - i * 12, 7, 3.5, s.line),
      chevron(id + "-chevron", id, 62, 0, s.line),
    );
  }
  panel(scene, { id: "base", parent: "head", width: 168, height: 37, cornerRadius: 12, look: k, theme });
  scene.shapes!.push(
    { type: "ellipse" as const, id: "head-icon", parent: "head", x: -64, y: 0, width: 20, height: 20, fill: vgrad(k.hi, k.lo, 20) },
    rect("head-line", "head", -12, 0, 72, 8, 4, s.ink),
    chevron("chevron-mark", "chevron", 0, 0, k.main),
  );
  panel(scene, { id: "content-bg", parent: "content", y: 43, width: 168, height: 86, cornerRadius: 13, look: k, theme });
  // Rows 0-1 in the first group, row 2 in the second so the body text arrives after the heading rows.
  for (let i = 0; i < 3; i++) {
    const parent = i < 2 ? "content1" : "content2";
    const y = 19 + i * 24;
    scene.shapes!.push(
      { type: "ellipse" as const, id: "bullet" + i, parent, x: -62, y, width: 11, height: 11, fill: { color: [k.main, k.sky, k.pink][i] } },
      rect("text" + i, parent, -3 + i * 3, y, 96 - i * 12, 7, 3.5, s.line),
    );
  }
  pose(scene, "body_off", [["content", "scaleY", S_CLOSED], ["content", "opacity", 0]]);
  pose(scene, "body_on", [["content", "scaleY", 1], ["content", "opacity", 1]]);
  pose(scene, "chevron_off", [["chevron", "rotation", 0]]);
  pose(scene, "chevron_on", [["chevron", "rotation", 180]]);
  pose(scene, "c1_off", [["content1", "y", -34 + 6], ["content1", "opacity", 0]]);
  pose(scene, "c1_on", [["content1", "y", -34], ["content1", "opacity", 1]]);
  pose(scene, "c2_off", [["content2", "y", -34 + 6], ["content2", "opacity", 0]]);
  pose(scene, "c2_on", [["content2", "y", -34], ["content2", "opacity", 1]]);

  pose(scene, "below_off", [["next", "y", -15], ["next2", "y", 26], ["next2", "opacity", 1]]);
  pose(scene, "below_on", [["next", "y", 73], ["next2", "y", 100], ["next2", "opacity", 0]]);

  const OUT: Bezier = [0.4, 0, 0.6, 1]; // closing: no overshoot, so the panel never inverts
  scene.stateMachine = toggleSM({
    input: "isOpen",
    layers: [
      { name: "Body", off: "body_off", on: "body_on", ms: ms(300), easing: [0.3, 0.3, 0.3, 1.3], msOff: ms(220), easingOff: OUT },
      { name: "Below", off: "below_off", on: "below_on", ms: ms(300), easing: [0.3, 0.3, 0.3, 1.15], msOff: ms(220), easingOff: OUT },
      { name: "Chevron", off: "chevron_off", on: "chevron_on", ms: ms(260), easing: [0.3, 0, 0.3, 1.45], msOff: ms(220) },
      { name: "Content1", off: "c1_off", on: "c1_on", ms: ms(340), easing: [0.5, 0, 0.3, 1], msOff: ms(175), easingOff: OUT },
      { name: "Content2", off: "c2_off", on: "c2_on", ms: ms(400), easing: [0.6, 0, 0.3, 1], msOff: ms(175), easingOff: OUT },
    ],
  });
  return {
    target: "content", property: "scaleY",
    steps: [{ input: "isOpen", value: true, advance: 0.7 / speed }, { input: "isOpen", value: false, advance: 0.7 / speed }, { input: "isOpen", value: true, advance: 0.7 / speed }],
    expected: [1, S_CLOSED, 1], tolerance: 0.025,
  };
};
