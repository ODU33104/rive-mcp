// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import type { UiBuilder } from "./types.js";
import { buildChar } from "../chars/jellyfish.js";

// The drawing and its motion live in src/chars/jellyfish.ts.
export const build: UiBuilder = ({ scene, palette, speed, theme }) => buildChar(scene, palette, speed, theme);
