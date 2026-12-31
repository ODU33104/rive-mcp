// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// アートボード内ローカル index を指すプロパティの一覧（削除時の詰め直し・使用判定・検査で共通）
import { loadDefs, type RivObject } from "./rivBinary.js";

const REF_PROPS: Array<[type: string, prop: string, target?: "interpolator" | "event"]> = [
  ["Component", "parentId"],
  ["KeyedObject", "objectId"],
  ["InterpolatingKeyFrame", "interpolatorId", "interpolator"],
  ["StateTransition", "interpolatorId", "interpolator"],
  ["LayoutComponentStyle", "interpolatorId", "interpolator"],
  ["StateMachineFireEvent", "eventId", "event"],
  ["ListenerFireEvent", "eventId", "event"],
  ["ListenerInputTypeEvent", "eventId", "event"],
  ["StateMachineListenerSingle", "eventId", "event"],
  ["StateMachineListener", "targetId"],
  ["ListenerAlignTarget", "targetId"],
  ["FocusActionTarget", "targetId"],
  ["TargetedConstraint", "targetId"],
  ["TargetEffect", "targetId"],
  ["TextTargetModifier", "targetId"],
  ["UserInput", "targetId"],
  ["ListenerInputChange", "nestedInputId"],
  ["StateMachineNestedInput", "nestedInputId"],
  ["StateMachineComponentNestedArtboard", "nestedArtboardId"],
  ["TransitionPropertyComponentComparator", "objectId"],
  ["Tendon", "boneId"],
  ["ClippingShape", "sourceId"],
  ["LayerMask", "sourceId"],
  ["ScriptInputComponent", "componentId"],
  ["ScriptedTransition", "activeComponentId"],
  ["DrawRules", "drawTargetId"],
  ["DrawTarget", "drawableId"],
  ["Joystick", "handleSourceId"],
  ["Solo", "activeComponentId"],
  ["LayoutComponent", "styleId"],
  ["TextValueRun", "styleId"],
  ["TextModifierRange", "runId"],
  ["ForcedEdge", "fromId"],
  ["ForcedEdge", "toId"],
  ["ScrollBarConstraint", "scrollConstraintId"],
  ["ScrollConstraint", "physicsId"],
  ["ScrollPhysics", "constraintId"],
];

export type RefTarget = "interpolator" | "event" | undefined;
let cache: Map<number, { name: string; target: RefTarget }> | null = null;

export function refKeys(): Map<number, { name: string; target: RefTarget }> {
  if (cache) return cache;
  cache = new Map();
  const types = loadDefs()!.types;
  for (const [type, prop, target] of REF_PROPS) {
    const def = types[type]?.properties?.[prop];
    if (def) cache.set(def.key, { name: prop, target });
  }
  return cache;
}

/** ランタイムがローカル index を振る順の、配列上の位置。DataBind 系は番号を消費しない */
export function localPositions(objects: RivObject[], start: number, end: number): number[] {
  const out: number[] = [];
  for (let i = start; i < end; i++) {
    const t = objects[i].typeName;
    if (t !== "DataBind" && t !== "DataBindContext") out.push(i);
  }
  return out;
}

export function isRefTarget(typeName: string, target: Exclude<RefTarget, undefined>): boolean {
  if (target === "interpolator") return typeName.endsWith("Interpolator");
  // 定義の extends は型名ではなく定義ファイルのパス（例: "event.json"）
  const types = loadDefs()!.types as Record<string, { extends?: string | null; file?: string } | undefined>;
  byFile ??= new Map(Object.entries(types).map(([name, t]) => [t!.file ?? "", name]));
  for (let t: string | undefined = typeName; t; t = byFile.get(types[t]?.extends ?? "-")) if (t === "Event") return true;
  return false;
}
let byFile: Map<string, string> | null = null;

/**
 * 入れ子アートボードを対象にしたリスナーの eventId は、入れ子の「中」のローカル index を指す。
 * その eventId を持つオブジェクトの位置 → 入れ子アートボードの番号
 */
function nestedEventOwners(objects: RivObject[], start: number, end: number): Map<number, number> {
  const out = new Map<number, number>();
  const locals = localPositions(objects, start, end);
  let nested: number | undefined;
  for (let i = start; i < end; i++) {
    const o = objects[i];
    if (o.typeName.startsWith("StateMachineListener")) {
      const target = objects[locals[(o.properties.targetId as number) ?? 0]];
      nested = target?.typeName.startsWith("NestedArtboard") ? ((target.properties.artboardId as number) ?? -1) : undefined;
    }
    if (nested !== undefined && (o.typeName === "StateMachineListenerSingle" || o.typeName === "ListenerInputTypeEvent")) out.set(i, nested);
  }
  return out;
}

/** 別のアートボードのリスナーから、abIndex 番目のアートボードの中のイベントを指している場所 */
export function eachOuterEventRef(objects: RivObject[], abIndex: number, visit: (raw: { key: number; value: unknown }) => void): void {
  const eventKeys = new Set([...refKeys()].filter(([, r]) => r.name === "eventId").map(([k]) => k));
  const starts = objects.flatMap((o, i) => (o.typeName === "Artboard" ? [i] : []));
  starts.forEach((start, ai) => {
    for (const [pos, nested] of nestedEventOwners(objects, start, starts[ai + 1] ?? objects.length)) {
      if (nested !== abIndex) continue;
      for (const raw of objects[pos].raw) if (eventKeys.has(raw.key) && typeof raw.value === "number") visit(raw);
    }
  });
}

/** ローカル index を値に持つすべての場所（KeyFrameId の value は、対象が参照プロパティの場合だけ） */
export function eachLocalRef(
  objects: RivObject[],
  start: number,
  end: number,
  visit: (owner: number, raw: { key: number; value: unknown }, ref: { name: string; target: RefTarget }) => void
): void {
  const refs = refKeys();
  const idValueKey = loadDefs()!.types.KeyFrameId?.properties?.value?.key;
  const outerEvents = nestedEventOwners(objects, start, end);
  let keyed: { name: string; target: RefTarget } | undefined;
  for (let i = start; i < end; i++) {
    const o = objects[i];
    if (o.typeName === "KeyedProperty") keyed = refs.get(o.properties.propertyKey as number);
    for (const raw of o.raw) {
      if (typeof raw.value !== "number") continue;
      const ref = refs.get(raw.key);
      if (ref?.name === "eventId" && outerEvents.has(i)) continue;
      if (ref) visit(i, raw, ref);
      else if (o.typeName === "KeyFrameId" && keyed && raw.key === idValueKey) visit(i, raw, keyed);
    }
  }
}

/**
 * 親をたどって輪になる場所。輪ごとに 1 つ、輪に入っているオブジェクトの配列上の位置を返す。
 * 公式ランタイムは輪を含むファイルを開くと戻ってこないことがある
 */
export function parentLoops(objects: RivObject[], start: number, end: number): number[] {
  const locals = localPositions(objects, start, end);
  const parentOf = (at: number) => objects[locals[at]].properties.parentId;
  const settled = new Set<number>([0]);
  const loops: number[] = [];
  for (let i = 1; i < locals.length; i++) {
    const path = new Set<number>();
    let at = i;
    while (!settled.has(at) && !path.has(at)) {
      path.add(at);
      const p = parentOf(at);
      if (typeof p !== "number" || p < 0 || p >= locals.length) break;
      at = p;
    }
    const next = parentOf(at);
    if (path.has(at) && !settled.has(at) && typeof next === "number" && path.has(next)) loops.push(locals[at]);
    for (const n of path) settled.add(n);
  }
  return loops;
}
