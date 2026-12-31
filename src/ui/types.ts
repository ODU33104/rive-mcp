// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { SceneSpec } from "../rivWriter.js";

// Lives here (not in templates.ts) so ui modules can import it without a cycle.
export interface BehaviorProbe {
  target: string;
  property: "x" | "y" | "rotation" | "scaleX" | "scaleY";
  steps: Array<{ input: string; value?: boolean | number; advance: number }>;
  expected: number[];
  tolerance?: number;
}
export interface UiCtx {
  id: string;
  scene: SceneSpec;
  palette: Record<string, string>;
  speed: number;
  theme: "light" | "dark";
  width: number;
  height: number;
  /** Authored 60fps frame count scaled by speed (same rule as the built-in templates). */
  frames: (n: number) => number;
}
export type UiBuilder = (ctx: UiCtx) => BehaviorProbe | void;
