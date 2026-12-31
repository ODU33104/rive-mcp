// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { look, surface, panel, shadow, vgrad, alpha } from "./kit.js";
import { pose, toggleSM } from "./sm.js";

const DY = 16; // hidden rows sit this far below their resting place
type Bezier = [number, number, number, number];

export const build: UiBuilder = (ctx) => {
  const { scene, palette, speed, theme } = ctx;
  const k = look(palette, theme), s = surface(k, theme);
  const ms = (n: number) => Math.round(n / speed);
  const rect = (id: string, x: number, y: number, width: number, height: number, cornerRadius: number, extra: Record<string, unknown> = {}) =>
    ({ type: "rect" as const, id, parent: "root", x, y, width, height, cornerRadius, ...extra });

  scene.groups!.push({ id: "stage", parent: "root", x: 0, y: 0, scaleX: 1.3, scaleY: 1.3 });
  panel(scene, { id: "screen", parent: "stage", width: 172, height: 160, cornerRadius: 22, look: k, theme });
  // Pale slots stay behind, so the closed state still reads as a screen waiting for its content.
  scene.shapes!.push(
    rect("slot-title", -34, -55, 72, 14, 7, { parent: "stage", fill: { color: k.tint } }),
    rect("slot-card", 0, 0, 146, 64, 17, { parent: "stage", fill: { color: k.tint } }),
    rect("slot-tile1", -38, 52, 70, 26, 10, { parent: "stage", fill: { color: k.tint } }),
    rect("slot-tile2", 38, 52, 70, 26, 10, { parent: "stage", fill: { color: k.tint } }),
  );
  scene.groups!.push({ id: "toolbar", parent: "stage", x: 0, y: -55 }, { id: "card", parent: "stage", x: 0, y: 0 }, { id: "line", parent: "stage", x: 0, y: 52 });
  scene.shapes!.push(
    rect("toolbar-title", -34, 0, 72, 14, 7, { parent: "toolbar", fill: { color: s.ink } }),
    rect("toolbar-pill", 55, 0, 36, 18, 9, { parent: "toolbar", fill: { color: k.gold } }),
    rect("tile1", -38, 0, 70, 26, 10, { parent: "line", fill: { color: k.pink } }),
    rect("tile1-text", -30, 0, 34, 7, 3.5, { parent: "line", fill: { color: "#FFFFFF" } }),
    { type: "ellipse" as const, id: "tile1-dot", parent: "line", x: -60, y: 0, width: 13, height: 13, fill: { color: "#FFFFFF" } },
    rect("tile2", 38, 0, 70, 26, 10, { parent: "line", fill: { color: k.mint } }),
    rect("tile2-text", 46, 0, 34, 7, 3.5, { parent: "line", fill: { color: "#FFFFFF" } }),
    { type: "ellipse" as const, id: "tile2-dot", parent: "line", x: 16, y: 0, width: 13, height: 13, fill: { color: "#FFFFFF" } },
    { ...shadow({ id: "card-shadow", parent: "card", color: k.lo, width: 146, height: 64, y: 6, cornerRadius: 17, blur: 16 }) },
    rect("card-face", 0, 0, 146, 64, 17, { parent: "card", fill: vgrad(k.hi, k.lo, 64) }),
    { type: "ellipse" as const, id: "icon", parent: "card", x: -45, y: 0, width: 36, height: 36, fill: { color: "#FFFFFF" } },
    { type: "polygon" as const, id: "icon-mark", parent: "card", x: -45, y: 0, points: [{ x: -9, y: 8, radius: 2 }, { x: -2, y: -4, radius: 2 }, { x: 2, y: 2, radius: 1 }, { x: 5, y: -2, radius: 2 }, { x: 10, y: 8, radius: 2 }], fill: { color: k.main } },
    rect("title", 20, -9, 66, 10, 5, { parent: "card", fill: { color: "#FFFFFF" } }),
    rect("sub", 11, 11, 48, 7, 3.5, { parent: "card", fill: { color: alpha("#FFFFFF", 0.7) } }),
  );

  // Three rows rise in sequence; later rows have longer durations and a flatter start so they visibly lag.
  const rows: Array<{ name: string; target: string; y: number; ms: number; ease: Bezier }> = [
    { name: "Toolbar", target: "toolbar", y: -55, ms: 290, ease: [0.2, 0.6, 0.3, 1.12] },
    { name: "Card", target: "card", y: 0, ms: 350, ease: [0.35, 0.2, 0.3, 1.1] },
    { name: "Line", target: "line", y: 52, ms: 410, ease: [0.5, 0, 0.3, 1.08] },
  ];
  const OUT_EASE: Bezier = [0.45, 0, 0.6, 1]; // quick ease-in exit, no overshoot
  for (const r of rows) {
    const key = r.name.toLowerCase();
    // Shown pose first: galleries show the first animation.
    pose(scene, `${key}_on`, [[r.target, "y", r.y], [r.target, "opacity", 1]]);
    pose(scene, `${key}_off`, [[r.target, "y", r.y + DY], [r.target, "opacity", 0]]);
  }

  scene.stateMachine = toggleSM({
    input: "isOpen",
    layers: rows.map((r) => ({
      name: r.name, off: `${r.name.toLowerCase()}_off`, on: `${r.name.toLowerCase()}_on`,
      ms: ms(r.ms), easing: r.ease, msOff: ms(Math.round(r.ms * 0.65)), easingOff: OUT_EASE,
    })),
  });

  return {
    target: "card", property: "y",
    steps: [{ input: "isOpen", value: true, advance: 0.7 / speed }, { input: "isOpen", value: false, advance: 0.7 / speed }, { input: "isOpen", value: true, advance: 0.7 / speed }],
    expected: [0, DY, 0], tolerance: 0.5,
  };
};
