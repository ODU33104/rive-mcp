// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";
import { Kit, bun, petal } from "./kit.js";

// Frog prince whose croak swells up until it lifts him off the ground.
export function buildChar(scene: SceneSpec, pal: Record<string, string>, speed: number, theme: "light" | "dark"): void {
  const k = new Kit(scene, { pal, theme, speed, seed: "#6DBE6A", line: "#5F9A58", frames: 342, size: 1.02 });
  const m = k.m;
  const skin = k.coat("#B4E59A", 0.85), shade = k.coat("#8DD084", 0.95), pale = k.coat("#FBFBDD", 0.4), pale2 = k.coat("#E6F2B8", 0.6);
  const swell = m.pose([[126, 0], [146, 0.28], [152, 0.24], [170, 0.62], [176, 0.58], [196, 1], [238, 1], [250, -0.12, "in"], [264, 0]]);
  const lift = m.sum(m.pose([[186, 0], [214, -17], [234, -17], [250, 0, "in"]]), m.gate(m.wave(6, 2), m.window(204, 238)));
  const land = m.pose([[242, 0], [252, -0.12, "out"], [266, 0.05], [280, 0]]);
  const crownY = m.pose([[242, 0], [254, -20, "out"], [270, 0, "in"], [277, -4], [284, 0]]);

  k.shadow(170, lift);
  k.animate("jump", "y", lift);
  k.squash("rig", m.sum(land, m.wave(4, 0.01)));
  k.animate("rig", "rotation", m.gate(m.wave(6, 3.4, 0.2), m.window(200, 240)));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const leg = k.group(`leg${side}`, "rig", s * 66, -28);
    k.part(`thigh${side}`, leg, bun(58, 54, { low: 0.2 }), k.soft(skin, shade, 54), {});
    const f = k.group(`foot${side}`, leg, s * 4, 20);
    for (const t of [-1, 0, 1]) k.part(`toe${side}${t}`, f, bun(17, 14), shade, { x: s * 6 + t * 13, y: Math.abs(t) * -1 });
    k.animate(leg, "y", m.scale(lift, -0.35));
    k.animate(f, "rotation", m.sum(m.scale(lift, s * -1.6), m.gate(m.wave(24, 8), m.window(200, 238))));
  }
  k.part("body", "rig", bun(136, 82, { low: 0.3, bottom: 0.74 }), k.soft(skin, shade, 82), { y: -42 });
  k.mark("belly", "rig", bun(92, 66, { bottom: 0.7 }), k.soft(pale, pale2, 66), { y: -37 });

  const head = k.group("head", "rig", 0, -56);
  k.animate(head, "y", m.sum(m.wave(4, 1.4, -0.1), m.scale(swell, -5), m.scale(land, -26)));
  k.animate(head, "rotation", m.pose([[0, 0], [22, 0], [36, -4], [76, -4], [90, 4], [116, 4], [128, 0]]));
  for (const [side, s] of [["L", -1], ["R", 1]] as const) k.part(`brow${side}`, head, bun(62, 60), skin, { x: s * 46, y: -76 });
  k.part("headShape", head, bun(176, 100, { low: 0.14, top: 0.66, bottom: 0.64 }), k.soft(skin, shade, 100, 0.6), { y: -40 });
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    k.mark(`rim${side}`, head, bun(44, 46), pale, { x: s * 46, y: -76 });
    k.haze(`cheek${side}`, head, s * 62, -30, 32, 20, "#FF8FA0", 0.62);
    k.mark(`nostril${side}`, head, bun(3.6, 4.6), k.coat("#6FA863", 0.9), { x: s * 6, y: -48 });
  }
  k.eyes(head, { dx: 45, y: -75, w: 24, h: 29, blinks: [28, 82, 120, 300], happy: [[202, 246]] });
  k.stroke("lips", head, [[-40, -36], [-22, -29], [0, -27], [22, -29], [40, -36]], "#5C7A4E", 2.6);

  const sac = k.group("sac", "rig", 0, -80);
  k.animate(sac, "y", m.scale(swell, 4));
  k.part("sacShape", sac, bun(84, 58, { low: 0.1 }), k.soft(pale, pale2, 58, 0.3), { y: 30, outline: false, edge: true });
  k.mark("sacShine", sac, bun(18, 9), "#FFFFFF", { x: -20, y: 14, rotation: -28 });
  k.animate(sac, "scaleX", m.sum(m.pose([[0, -0.5]]), m.scale(swell, 1.0), m.gate(m.wave(29, 0.02), m.window(196, 238))));
  k.animate(sac, "scaleY", m.sum(m.pose([[0, -0.8]]), m.scale(swell, 1.08)));
  k.toggle(sac, 0, [[128, 249]]);
  for (const [side, s] of [["L", -1], ["R", 1]] as const) {
    const arm = k.group(`arm${side}`, "rig", s * 30, -34);
    k.part(`armShape${side}`, arm, petal(23, 36, { belly: 0.65, tip: 1, base: 0.9 }), skin, { rotation: 180 + s * 10, outline: false, edge: true });
    k.animate(arm, "rotation", m.sum(m.scale(swell, s * -58), m.gate(m.wave(24, 8), m.window(204, 238))));
  }
  const crown = k.group("crown", head, 0, -88, { rotation: -6 });
  k.animate(crown, "y", crownY);
  k.animate(crown, "rotation", m.sum(m.scale(crownY, 0.9), m.wave(2, 2)));
  k.front(() => k.part("crownShape", crown, [[-21, 0], [-25, -24], [-11, -13], [0, -29], [11, -13], [25, -24], [21, 0]].map(([x, y]) => ({ x, y, radius: 3 })), k.soft("#FFE07A", "#FFC34F", 29, 0.4), { outlineColor: "#C8913A" }));
  k.mark("gem", crown, bun(8, 9), "#FF8FA8", { y: -7 });
  k.finish();
}
