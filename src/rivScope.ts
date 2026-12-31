// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 「ここだけ変えてよい」という範囲の外が、編集の前後で1画素も変わっていないことを描画で確かめる。
import { readRiv } from "./rivBinary.js";
import { candidateValues, parseStateMachines, planCases, type VerifyStateMachine } from "./rivVerify.js";
import type { RiveHost, ScopeJob, ScopeJobResult } from "./riveHost.js";

export interface EditScope {
  artboard?: string;
  /** 変わってよいアニメーション。状態機械では、これを再生する状態が範囲内になる */
  animations?: string[];
  /** 秒。範囲内のアニメーションのうち、変わってよい区間 */
  time?: number[];
  /** アートボード座標の [x, y, 幅, 高さ] */
  region?: number[];
}

export interface ScopeChange {
  where: string;
  time: number;
  pixels: number;
}

export interface ScopeReport {
  pass: boolean;
  outsideFrames: number;
  outsideChanged: number;
  insideFrames: number;
  insideChanged: number;
  changes: ScopeChange[];
  notChecked: string[];
  diffImage: string | null;
}

interface AnimationInfo {
  artboard: string;
  name: string;
  seconds: number;
  keyTimes: number[];
}

const EVEN_SAMPLES = 60;
const MAX_KEY_SAMPLES = 120;
const MAX_CASES = 24;

function listAnimations(bytes: Uint8Array): { artboards: string[]; animations: AnimationInfo[]; machines: VerifyStateMachine[]; driven: string[] } {
  const { objects } = readRiv(bytes, { tolerant: true });
  const artboards: string[] = [];
  const animations: AnimationInfo[] = [];
  let current: AnimationInfo | null = null;
  let fps = 60;
  for (const o of objects) {
    const p = o.properties;
    if (o.typeName === "Artboard") {
      artboards.push((p.name as string) ?? "");
      current = null;
    } else if (o.typeName === "LinearAnimation") {
      fps = (p.fps as number) || 60;
      current = { artboard: artboards.at(-1) ?? "", name: (p.name as string) ?? "", seconds: ((p.duration as number) ?? 60) / fps, keyTimes: [] };
      animations.push(current);
    } else if (o.typeName === "StateMachine") {
      current = null;
    } else if (current && o.typeName.startsWith("KeyFrame")) {
      current.keyTimes.push(((p.frame as number) ?? 0) / fps);
    }
  }
  const driven: string[] = [];
  if (objects.some((o) => o.typeName.startsWith("StateMachineListener"))) driven.push("pointer listeners");
  if (objects.some((o) => o.typeName === "ViewModel")) driven.push("ViewModel values other than the defaults");
  return { artboards, animations, machines: parseStateMachines(objects), driven };
}

function sampleTimes(infos: AnimationInfo[], time?: number[]): number[] {
  const seconds = Math.max(...infos.map((i) => i.seconds));
  const times = new Set<number>();
  for (let i = 0; i <= EVEN_SAMPLES; i++) times.add((seconds * i) / EVEN_SAMPLES);
  const keys = [...new Set(infos.flatMap((i) => i.keyTimes))].sort((a, b) => a - b);
  const every = Math.max(1, Math.ceil(keys.length / MAX_KEY_SAMPLES));
  keys.forEach((t, i) => { if (i % every === 0) times.add(t); });
  for (const t of time ?? []) if (t <= seconds) times.add(t);
  return [...times].sort((a, b) => a - b);
}

/** 入力を1つずつ動かす場面を先に置く。全部のトリガーを引く組み合わせだけだと、範囲内の状態を必ず通ってしまう */
function machineCases(sm: VerifyStateMachine): { cases: Array<Record<string, boolean | number | "fire">>; truncated: boolean } {
  const cases: Array<Record<string, boolean | number | "fire">> = [{}];
  const candidates = candidateValues(sm);
  sm.inputs.forEach((input, i) => {
    for (const v of candidates[i]) if (v !== input.initial) cases.push({ [input.name]: v });
  });
  if (sm.inputs.length > 1) cases.push(...planCases(sm, 1, MAX_CASES).cases.map((c) => c.values));
  return { cases: cases.slice(0, MAX_CASES), truncated: cases.length > MAX_CASES };
}

function validate(scope: EditScope, before: ReturnType<typeof listAnimations>): void {
  const { artboard, animations, time, region } = scope;
  if (!animations && !time && !region) throw new Error("scope needs at least one of animations, time or region");
  if (artboard !== undefined && !before.artboards.includes(artboard)) {
    throw new Error(`scope.artboard '${artboard}' not found. Available: ${before.artboards.join(", ")}`);
  }
  const names = before.animations.filter((a) => artboard === undefined || a.artboard === artboard).map((a) => a.name);
  const missing = (animations ?? []).filter((n) => !names.includes(n));
  if (missing.length > 0) throw new Error(`scope.animations not found: ${missing.join(", ")}. Available: ${[...new Set(names)].join(", ")}`);
  if (time && !(time.length === 2 && time[0] >= 0 && time[1] >= time[0])) throw new Error("scope.time must be [from, to] in seconds");
  if (region && !(region.length === 4 && region[2] > 0 && region[3] > 0)) throw new Error("scope.region must be [x, y, width, height]");
}

export async function compareScope(host: RiveHost, before: Uint8Array, after: Uint8Array, scope: EditScope): Promise<ScopeReport> {
  const a = listAnimations(before);
  const b = listAnimations(after);
  validate(scope, a);

  const report: ScopeReport = {
    pass: true, outsideFrames: 0, outsideChanged: 0, insideFrames: 0, insideChanged: 0, changes: [], notChecked: [], diffImage: null,
  };
  const names = (x: typeof a) => JSON.stringify([
    x.artboards, x.animations.map((n) => [n.artboard, n.name]), x.machines.map((m) => [m.artboard, m.name, m.inputs.map((i) => [i.name, i.type])]),
  ]);
  if (names(a) !== names(b)) {
    // 名前や並びが変わると同じ場面どうしを比べられず、アプリ側の呼び出しも壊れる
    report.pass = false;
    report.changes.push({ where: "the list of artboards, animations, state machines or inputs", time: 0, pixels: 0 });
    return report;
  }

  const labels: string[] = [];
  const jobs: ScopeJob[] = [];
  const allowedOn = (artboard: string) => scope.artboard === undefined || scope.artboard === artboard;
  const unique = (list: string[], name: string) => name !== "" && list.filter((x) => x === name).length === 1;
  for (const artboard of new Set(a.artboards)) {
    if (!unique(a.artboards, artboard)) {
      report.notChecked.push(`artboards ${artboard === "" ? "without a name" : `named "${artboard}" more than once`}`);
      continue;
    }
    const own = a.animations.filter((x) => x.artboard === artboard);
    const inScope = (name: string) => allowedOn(artboard) && (scope.animations?.includes(name) ?? true);
    for (const info of own) {
      const label = `${artboard} / ${info.name || "(unnamed animation)"}`;
      if (!unique(own.map((x) => x.name), info.name)) {
        report.notChecked.push(`${label} (name is missing or used twice)`);
        continue;
      }
      const other = b.animations.find((x) => x.artboard === artboard && x.name === info.name)!;
      labels.push(label);
      jobs.push({
        artboard, animation: info.name,
        times: sampleTimes([info, other], scope.time),
        allowed: inScope(info.name) ? "all" : [],
        allowedTime: scope.time as [number, number] | undefined,
      });
    }
    for (const sm of a.machines.filter((m) => m.artboard === artboard)) {
      const label = `${artboard} / ${sm.name}`;
      // 時間だけの指定では、状態機械のどのコマが範囲内か決められない。アニメーション側の比較で示す
      if (!scope.animations && scope.time && allowedOn(artboard)) {
        report.notChecked.push(`${label} (a time range alone does not map to state machine playback; its animations were compared directly)`);
        continue;
      }
      const { cases, truncated } = machineCases(sm);
      if (truncated) report.notChecked.push(`${label}: input combinations beyond the first ${MAX_CASES}`);
      for (const values of cases) {
        labels.push(`${label} ${JSON.stringify(values)}`);
        jobs.push({
          artboard, stateMachine: sm.name,
          inputs: Object.entries(values).map(([name, value]) => ({ name, value: value === "fire" ? true : value })),
          allowed: !allowedOn(artboard) ? [] : scope.animations ?? "all",
        });
      }
    }
    if (own.length === 0 && !a.machines.some((m) => m.artboard === artboard)) {
      labels.push(artboard);
      jobs.push({ artboard, times: [0], allowed: allowedOn(artboard) && !scope.animations ? "all" : [] });
    }
  }
  if (a.driven.length > 0) report.notChecked.push(...a.driven);

  const results: ScopeJobResult[] = await host.scopeCompare(Buffer.from(before), Buffer.from(after), { jobs, region: scope.region });
  let worst = 0;
  results.forEach((r, i) => {
    report.outsideFrames += r.outsideFrames;
    report.outsideChanged += r.outsideChanged;
    report.insideFrames += r.insideFrames;
    report.insideChanged += r.insideChanged;
    if (!r.worst) return;
    report.changes.push({ where: labels[i], time: r.worst.time, pixels: r.worst.pixels });
    if (r.worst.pixels > worst && r.worst.image) {
      worst = r.worst.pixels;
      report.diffImage = r.worst.image;
    }
  });
  report.changes.sort((x, y) => y.pixels - x.pixels);
  report.pass = report.changes.length === 0;
  return report;
}

export function formatScope(r: ScopeReport): string {
  const lines: string[] = [];
  if (!r.pass) {
    lines.push(`WARNING: the drawing changed outside the scope (${r.outsideChanged} of ${r.outsideFrames} frames).`);
    for (const c of r.changes.slice(0, 8)) {
      lines.push(c.pixels > 0 ? `- ${c.where}: ${c.pixels} px at ${c.time.toFixed(2)}s` : `- ${c.where}`);
    }
    if (r.changes.length > 8) lines.push(`- and ${r.changes.length - 8} more`);
    if (r.diffImage) lines.push("The image shows the largest change in red.");
  } else if (r.outsideFrames === 0) {
    lines.push("Scope: there was nothing outside the scope to compare, so nothing is guaranteed.");
  } else {
    lines.push(`Scope kept: ${r.outsideFrames} frames outside the scope are pixel-identical.`);
  }
  lines.push(`Inside the scope: ${r.insideChanged} of ${r.insideFrames} frames changed.`);
  if (r.notChecked.length > 0) lines.push(`Not compared: ${r.notChecked.join("; ")}.`);
  return lines.join("\n");
}
