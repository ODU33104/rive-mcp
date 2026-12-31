// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 場面 JSON の便利な書き方を、createRiv が組み立てる前に素の shape / track へ展開する。
import type { SceneSpec } from "./rivWriter.js";
import { expandHlapi } from "./hlapi.js";
import { expandSmooth } from "./scenePoints.js";
import { expandMorph } from "./sceneMorph.js";
import { expandDots } from "./sceneDots.js";
import { expandGenerators } from "./sceneGenerators.js";
import { expandSimplify } from "./sceneSimplify.js";

export function expandScene(spec: SceneSpec): void {
  expandGenerators(spec);
  expandHlapi(spec);
  expandDots(spec);
  expandMorph(spec); // smooth を自分で解くので expandSmooth より先
  expandSmooth(spec);
  expandSimplify(spec); // 全部のトラックが出そろってから
}
