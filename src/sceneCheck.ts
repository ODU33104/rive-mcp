// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 展開後の場面を調べる。数値でない値はエラーで止め、絵や動きが意図どおりにならない書き方は警告にする。
import type { ArtboardSpec, SceneSpec, SMLayerSpec, StateMachineSpec } from "./rivWriter.js";

const NUMERIC = new Set(("x y z width height rotation scaleX scaleY scale opacity cornerRadius thickness radius distance inDistance outDistance inRotation "
  + "frame duration fps durationMs exitTimeMs strength offsetX offsetY position pathX pathY fontSize length").split(" "));
// 同じ綴りで文字列も取る場所（stroke.position は "inside" など、layouts の幅は "fill" など）と、中身を見ない場所
const SKIP = new Set(["stroke.position"]);
const OPAQUE = new Set(["layouts", "viewModel", "viewModels", "viewModelInstance", "viewModelInstances", "dataEnums", "imports", "particles", "generators", "presets", "bytes"]);

function checkNumbers(value: unknown, path: string, parentKey: string): void {
  if (Array.isArray(value)) return value.forEach((v, i) => checkNumbers(v, `${path}[${i}]`, parentKey));
  if (!value || typeof value !== "object" || ArrayBuffer.isView(value)) return;
  const id = (value as { id?: unknown }).id;
  for (const [key, child] of Object.entries(value)) {
    if (OPAQUE.has(key)) continue;
    const where = path ? `${path}.${key}` : key;
    // 数字の文字列（"80"）は今までどおり数として読む
    if (NUMERIC.has(key) && !SKIP.has(`${parentKey}.${key}`) && child !== undefined && child !== null) {
      const ok = typeof child === "number" ? Number.isFinite(child) : typeof child === "string" && child.trim() !== "" && Number.isFinite(Number(child));
      if (!ok) throw new Error(`${where}${typeof id === "string" ? ` ('${id}')` : ""} must be a number, got ${JSON.stringify(child) ?? String(child)}`);
    } else checkNumbers(child, where, key);
  }
}

function checkLayer(layer: SMLayerSpec, label: string, warnings: string[]): void {
  const reached = new Set<string>(["entry", "any"]);
  for (let size = 0; size !== reached.size;) {
    size = reached.size;
    for (const t of layer.transitions ?? []) if (reached.has(t.from)) reached.add(t.to);
  }
  for (const s of layer.states ?? []) if (!reached.has(s.name)) warnings.push(`${label}: state '${s.name}' can never be reached — no transition leads to it from entry`);
}

function checkArtboard(ab: Partial<ArtboardSpec>, prefix: string, warnings: string[]): void {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const list of [ab.shapes, ab.groups, ab.bones, ab.images, ab.texts, ab.nested]) {
    for (const { id } of (list ?? []) as Array<{ id?: string }>) {
      if (id === undefined) continue;
      if (seen.has(id)) repeated.add(id);
      seen.add(id);
    }
  }
  for (const id of repeated) warnings.push(`${prefix}id '${id}' is used more than once — tracks, parents and listeners can only find one of them`);

  const machines: StateMachineSpec[] = !ab.stateMachine ? [] : Array.isArray(ab.stateMachine) ? ab.stateMachine : [ab.stateMachine];
  // 塗りも線も無い図形は、型抜き・道筋・当たり判定に使われていれば意図したもの
  const used = new Set<string | undefined>();
  for (const o of [...(ab.shapes ?? []), ...(ab.groups ?? []), ...(ab.images ?? [])]) used.add(o.clipBy).add(o.mask?.source);
  for (const t of ab.texts ?? []) used.add(t.followPath?.path);
  for (const c of (ab.constraints ?? []) as unknown as Array<Record<string, string>>) used.add(c.path).add(c.target).add(c.item);
  for (const m of machines) for (const l of m.listeners ?? []) used.add(l.target);
  for (const s of ab.shapes ?? []) {
    if (!s.fill && !s.stroke && !used.has(s.id)) warnings.push(`${prefix}shape '${s.id}' has no fill and no stroke, so nothing is drawn`);
  }

  for (const a of ab.animations ?? []) {
    const late = new Map<string, number>();
    for (const t of a.tracks ?? []) for (const k of t.keyframes ?? []) {
      if (k.frame > a.duration) late.set(`${t.target}.${t.property}`, Math.max(k.frame, late.get(`${t.target}.${t.property}`) ?? 0));
    }
    const [first] = late;
    if (first) warnings.push(`${prefix}animation '${a.name}': ${first[0]} has a keyframe at frame ${first[1]}, after the end (duration ${a.duration})${late.size > 1 ? `, and ${late.size - 1} more track(s) do too` : ""}`);
  }

  for (const m of machines) {
    const layers: SMLayerSpec[] = m.layers ?? [{ states: m.states ?? [], transitions: m.transitions ?? [] }];
    layers.forEach((l, i) => checkLayer(l, `${prefix}state machine '${m.name}'${layers.length > 1 ? ` layer '${l.name ?? i + 1}'` : ""}`, warnings));
  }
}

/** 数値でない値は例外、それ以外の疑わしい書き方は警告の配列で返す */
export function checkScene(spec: SceneSpec): string[] {
  checkNumbers(spec, "", "");
  const warnings: string[] = [];
  checkArtboard(spec as Partial<ArtboardSpec>, "", warnings);
  for (const ab of spec.artboards ?? []) checkArtboard(ab, `artboard '${ab.name}': `, warnings);
  return warnings;
}
