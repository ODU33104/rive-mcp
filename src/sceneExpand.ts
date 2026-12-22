// 場面 JSON の便利な書き方を、createRiv が組み立てる前に素の shape / track へ展開する。
import type { SceneSpec } from "./rivWriter.js";
import { expandHlapi } from "./hlapi.js";
import { expandSmooth } from "./scenePoints.js";

export function expandScene(spec: SceneSpec): void {
  expandHlapi(spec);
  expandSmooth(spec);
}
