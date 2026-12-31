// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_verify: 状態機械を上限付きで探索し、到達状態・遷移・代表フレームと
// 検出結果を HTML / JSON レポートにまとめる。静的解析はブラウザ不要で、
// 動的探索は公式ランタイム（RiveHost）がある場合のみ実行する。
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { readRiv, isLayerStateType, type RivObject } from "./rivBinary.js";
import { lintRiv } from "./rivLint.js";
import { decodeDataBinding } from "./dataBinding.js";
import type { RiveHost } from "./riveHost.js";
import { detectBrowser } from "./browserSetup.js";

export type VerifySeverity = "error" | "warning" | "info";

export interface VerifyFinding {
  severity: VerifySeverity;
  rule: string;
  message: string;
  target?: string;
}

export interface VerifyInput {
  name: string;
  type: "bool" | "number" | "trigger";
  initial: boolean | number | null;
}

export interface VerifyState {
  index: number;
  name: string;
  type: string;
  terminal: boolean;
}

export interface VerifyTransition {
  source: number;
  target: number;
  hasCondition: boolean;
  hasExitTime: boolean;
  conditionInputs: string[];
  conditionValues: number[];
}

export interface VerifyLayer {
  name: string;
  states: VerifyState[];
  transitions: VerifyTransition[];
}

export interface VerifyStateMachine {
  artboard: string;
  name: string;
  inputs: VerifyInput[];
  layers: VerifyLayer[];
}

export interface VerifyCase {
  id: number;
  values: Record<string, boolean | number | "fire">;
}

export interface VerifyOptions {
  artboard?: string;
  stateMachine?: string;
  seed?: number;
  maxCases?: number;
  outDir?: string;
  strict?: boolean;
  requireDynamic?: boolean;
  width?: number;
  perfBudget?: { minFps?: number; maxJsMsPerFrame?: number };
  /** テスト用: ブラウザ検出を上書きする（モック host 併用時） */
  browserAvailable?: boolean;
}

export interface VerifyCaseResult {
  caseId: number;
  values: VerifyCase["values"];
  observedStates: string[];
  frameFile?: string;
  flicker: boolean;
  error?: string;
}

export interface VerifyReport {
  tool: "riv_verify";
  file: string;
  seed: number;
  pass: boolean;
  strict: boolean;
  exploration: {
    stateMachine: string | null;
    artboard: string | null;
    totalCombinations: number;
    plannedCases: number;
    executedCases: number;
    truncated: boolean;
    truncationReason: string | null;
    cases: VerifyCase[];
  };
  stateMachines: VerifyStateMachine[];
  viewModels: Array<{ name: string; properties: Array<{ name: string; kind: string }> }>;
  dynamic: {
    status: "executed" | "skipped";
    reason: string | null;
    observedStates: string[];
    results: VerifyCaseResult[];
    perf: { fps: number; jsMsPerFrame: number; budget: VerifyOptions["perfBudget"] | null } | null;
  };
  lint: { errorCount: number; warningCount: number; infoCount: number };
  findings: VerifyFinding[];
  summary: { errors: number; warnings: number; infos: number };
  outputs: { json: string; html: string; framesDir: string } | null;
}

// ---- 静的グラフ -----------------------------------------------------------

export function parseStateMachines(objects: RivObject[]): VerifyStateMachine[] {
  const machines: VerifyStateMachine[] = [];
  let artboard = "";
  let animNames: string[] = [];
  let sm: VerifyStateMachine | null = null;
  let declaringInputs = false;
  let layer: VerifyLayer | null = null;
  let currentState: number | null = null;
  let lastTransition: VerifyTransition | null = null;

  for (const o of objects) {
    const p = o.properties;
    if (o.typeName === "Artboard") {
      artboard = (p.name as string) ?? artboard;
      animNames = [];
      sm = null;
      layer = null;
      continue;
    }
    if (o.typeName === "LinearAnimation") {
      animNames.push((p.name as string) ?? `animation${animNames.length}`);
      continue;
    }
    if (o.typeName === "StateMachine") {
      sm = { artboard, name: (p.name as string) ?? "StateMachine", inputs: [], layers: [] };
      machines.push(sm);
      declaringInputs = true;
      layer = null;
      currentState = null;
      lastTransition = null;
      continue;
    }
    if (!sm) continue;
    if (declaringInputs && ["StateMachineBool", "StateMachineNumber", "StateMachineTrigger"].includes(o.typeName)) {
      const type = o.typeName === "StateMachineBool" ? "bool" : o.typeName === "StateMachineNumber" ? "number" : "trigger";
      const raw = p.value;
      sm.inputs.push({
        name: (p.name as string) ?? `input${sm.inputs.length}`,
        type,
        initial: type === "trigger" ? null : typeof raw === "boolean" || typeof raw === "number" ? raw : type === "bool" ? false : 0,
      });
      continue;
    }
    if (o.typeName === "StateMachineLayer") {
      declaringInputs = false;
      layer = { name: (p.name as string) ?? `layer${sm.layers.length}`, states: [], transitions: [] };
      sm.layers.push(layer);
      currentState = null;
      lastTransition = null;
      continue;
    }
    if (!layer) continue;
    if (isLayerStateType(o.typeName)) {
      const index = layer.states.length;
      const terminal = ["EntryState", "AnyState", "ExitState"].includes(o.typeName);
      let name: string;
      if (terminal) name = o.typeName.replace("State", "");
      else if (o.typeName === "AnimationState" && typeof p.animationId === "number") {
        name = animNames[p.animationId] ?? `state#${index}`;
      } else name = `state#${index}`;
      layer.states.push({ index, name, type: o.typeName, terminal });
      currentState = index;
      continue;
    }
    if (o.typeName === "StateTransition" && currentState !== null && typeof p.stateToId === "number") {
      lastTransition = {
        source: currentState,
        target: p.stateToId,
        hasCondition: false,
        hasExitTime: p.exitTime !== undefined,
        conditionInputs: [],
        conditionValues: [],
      };
      layer.transitions.push(lastTransition);
      continue;
    }
    if (/^Transition.*Condition$/.test(o.typeName) && lastTransition) {
      lastTransition.hasCondition = true;
      if (typeof p.inputId === "number" && sm.inputs[p.inputId]) {
        lastTransition.conditionInputs.push(sm.inputs[p.inputId].name);
      }
      if (typeof p.value === "number") lastTransition.conditionValues.push(p.value);
    }
  }
  return machines;
}

export function analyzeGraph(machines: VerifyStateMachine[]): VerifyFinding[] {
  const findings: VerifyFinding[] = [];
  for (const sm of machines) {
    for (const input of sm.inputs) {
      if (typeof input.initial === "number" && !Number.isFinite(input.initial)) {
        findings.push({
          severity: "error",
          rule: "non-finite-input",
          target: input.name,
          message: `StateMachine "${sm.name}": the initial value of input "${input.name}" is not a finite number (${input.initial})`,
        });
      }
    }
    for (const layer of sm.layers) {
      const incoming = new Map<number, number>();
      const outgoing = new Map<number, number>();
      for (const t of layer.transitions) {
        incoming.set(t.target, (incoming.get(t.target) ?? 0) + 1);
        outgoing.set(t.source, (outgoing.get(t.source) ?? 0) + 1);
        if (t.source === t.target && !t.hasCondition && !t.hasExitTime) {
          findings.push({
            severity: "error",
            rule: "unconditional-self-transition",
            target: layer.states[t.source]?.name,
            message: `StateMachine "${sm.name}" / layer "${layer.name}": state "${layer.states[t.source]?.name ?? t.source}" goes back to itself with no condition or exit time and may loop forever`,
          });
        }
        if (!layer.states[t.target]) {
          findings.push({
            severity: "error",
            rule: "broken-transition-target",
            message: `StateMachine "${sm.name}" / layer "${layer.name}": a transition leads to state #${t.target}, which is not there`,
          });
        }
      }
      const leavesByAny = (from: number) => layer.transitions.some((t) => layer.states[t.source]?.type === "AnyState" && t.target !== from);
      for (const state of layer.states) {
        if (state.terminal) continue;
        if ((incoming.get(state.index) ?? 0) === 0) {
          // 同じアニメーションの状態に別の経路で届くなら、見た目は失われない（エディタに残った重複）
          const duplicate = layer.states.some(
            (other) => other !== state && other.type === "AnimationState" && other.name === state.name && (incoming.get(other.index) ?? 0) > 0
          );
          findings.push({
            severity: state.type === "AnimationState" && duplicate ? "warning" : "error",
            rule: "unreachable-state",
            target: state.name,
            message: `StateMachine "${sm.name}" / layer "${layer.name}": no transition leads to state "${state.name}"`,
          });
        }
        // 動きが 1 つしかない層（ただのループ）には、出る遷移が無くて当たり前。Any State から別の状態へ移れるなら行き止まりではない
        if ((outgoing.get(state.index) ?? 0) === 0 && layer.states.filter((s) => !s.terminal).length > 1 && !leavesByAny(state.index)) {
          findings.push({
            severity: "warning",
            rule: "dead-end-state",
            target: state.name,
            message: `StateMachine "${sm.name}" / layer "${layer.name}": no transition leaves state "${state.name}" (dead end)`,
          });
        }
      }
    }
  }
  return findings;
}

// ---- 決定的な探索計画 -----------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function candidateValues(sm: VerifyStateMachine): Array<Array<boolean | number | "fire">> {
  const thresholds = new Map<string, number[]>();
  for (const layer of sm.layers) {
    for (const t of layer.transitions) {
      t.conditionInputs.forEach((name, i) => {
        const v = t.conditionValues[i] ?? t.conditionValues[0];
        if (typeof v === "number" && Number.isFinite(v)) {
          thresholds.set(name, [...(thresholds.get(name) ?? []), v]);
        }
      });
    }
  }
  return sm.inputs.map((input) => {
    if (input.type === "bool") return [false, true];
    if (input.type === "trigger") return ["fire" as const];
    const values = new Set<number>([0, 1]);
    if (typeof input.initial === "number" && Number.isFinite(input.initial)) values.add(input.initial);
    for (const v of thresholds.get(input.name) ?? []) {
      values.add(v - 1);
      values.add(v);
      values.add(v + 1);
    }
    return [...values].sort((a, b) => a - b);
  });
}

export function planCases(
  sm: VerifyStateMachine | null,
  seed: number,
  maxCases: number
): { cases: VerifyCase[]; totalCombinations: number; truncated: boolean; truncationReason: string | null } {
  if (!sm || sm.inputs.length === 0) {
    return { cases: [{ id: 0, values: {} }], totalCombinations: 1, truncated: false, truncationReason: null };
  }
  const candidates = candidateValues(sm);
  const totalCombinations = candidates.reduce((n, c) => n * c.length, 1);
  const cap = Math.max(1, Math.floor(maxCases));
  const all: Array<Record<string, boolean | number | "fire">> = [];
  const walk = (i: number, acc: Record<string, boolean | number | "fire">) => {
    if (all.length >= Math.max(cap * 4, cap)) return; // 標本抽出に十分な分だけ列挙する
    if (i === sm.inputs.length) {
      all.push({ ...acc });
      return;
    }
    for (const v of candidates[i]) {
      acc[sm.inputs[i].name] = v;
      walk(i + 1, acc);
    }
    delete acc[sm.inputs[i].name];
  };
  walk(0, {});

  let picked = all;
  let truncated = false;
  let truncationReason: string | null = null;
  if (totalCombinations > cap) {
    truncated = true;
    truncationReason = `${totalCombinations} input combinations exceed the limit of ${cap}, so a fixed sample was taken with seed=${seed}`;
    const rand = mulberry32(seed);
    const pool = [...all];
    picked = [];
    while (picked.length < cap && pool.length > 0) {
      picked.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    }
  }
  picked.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return {
    cases: picked.map((values, id) => ({ id, values })),
    totalCombinations,
    truncated,
    truncationReason,
  };
}

// ---- ちらつき / 異常値（純粋関数） ----------------------------------------

export function detectFlicker(hashes: string[]): boolean {
  // A B A B のように2つの絵が交互に繰り返す場合だけをちらつきとする
  for (let i = 0; i + 3 < hashes.length; i++) {
    if (hashes[i] === hashes[i + 2] && hashes[i + 1] === hashes[i + 3] && hashes[i] !== hashes[i + 1]) {
      return true;
    }
  }
  return false;
}

export function findNonFinite(value: unknown, path = ""): string[] {
  if (typeof value === "number") return Number.isFinite(value) ? [] : [path || "(root)"];
  if (Array.isArray(value)) return value.flatMap((v, i) => findNonFinite(v, `${path}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
      findNonFinite(v, path ? `${path}.${k}` : k)
    );
  }
  return [];
}

// ---- レポート -------------------------------------------------------------

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderReportHtml(report: VerifyReport): string {
  const rows = report.findings
    .map((f) => `<tr><td>${esc(f.severity)}</td><td>${esc(f.rule)}</td><td>${esc(f.message)}</td></tr>`)
    .join("\n");
  const frames = report.dynamic.results
    .filter((r) => r.frameFile)
    .map(
      (r) =>
        `<figure><img src="${esc(r.frameFile!)}" alt="case ${r.caseId}"><figcaption>case ${r.caseId}: ${esc(
          JSON.stringify(r.values)
        )}<br>${esc(r.observedStates.join(", ") || "(no state change)")}</figcaption></figure>`
    )
    .join("\n");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>riv_verify: ${esc(basename(report.file))}</title>
<style>body{font-family:system-ui,sans-serif;margin:2rem;line-height:1.5}table{border-collapse:collapse}td,th{border:1px solid #ccc;padding:.4rem .6rem;text-align:left}figure{display:inline-block;margin:.5rem;vertical-align:top}img{max-width:320px;border:1px solid #ccc}.pass{color:#137333}.fail{color:#b3261e}</style>
</head><body>
<h1>riv_verify: ${esc(basename(report.file))}</h1>
<p class="${report.pass ? "pass" : "fail"}"><strong>${report.pass ? "PASS" : "FAIL"}</strong>
(errors ${report.summary.errors} / warnings ${report.summary.warnings} / info ${report.summary.infos})</p>
<p>seed=${report.seed} / state machine: ${esc(report.exploration.stateMachine ?? "(none)")} /
planned cases: ${report.exploration.plannedCases} of ${report.exploration.totalCombinations} combinations /
executed: ${report.exploration.executedCases} / dynamic: ${esc(report.dynamic.status)}${
    report.dynamic.reason ? ` (${esc(report.dynamic.reason)})` : ""
  }</p>
${report.exploration.truncationReason ? `<p>${esc(report.exploration.truncationReason)}</p>` : ""}
<h2>Findings</h2>
<table><tr><th>severity</th><th>rule</th><th>message</th></tr>
${rows || '<tr><td colspan="3">(none)</td></tr>'}
</table>
<h2>Representative frames</h2>
${frames || "<p>(no frames captured)</p>"}
</body></html>
`;
}

// ---- 本体 -----------------------------------------------------------------

export async function verifyRiv(
  host: RiveHost | null,
  bytes: Buffer,
  fileLabel: string,
  opts: VerifyOptions = {}
): Promise<VerifyReport> {
  const seed = opts.seed ?? 1;
  const maxCases = opts.maxCases ?? 64;
  const strict = opts.strict ?? false;
  let dump: ReturnType<typeof readRiv>;
  try {
    dump = readRiv(bytes, { tolerant: true });
  } catch (e) {
    throw new Error(`This file cannot be read as .riv (${e instanceof Error ? e.message : String(e)})`);
  }
  const machines = parseStateMachines(dump.objects);
  const sm =
    machines.find(
      (m) =>
        (!opts.stateMachine || m.name === opts.stateMachine) &&
        (!opts.artboard || m.artboard === opts.artboard)
    ) ?? null;

  const findings: VerifyFinding[] = [];
  if (dump.error) findings.push({ severity: "error", rule: "parse-error", message: dump.error });
  findings.push(...analyzeGraph(machines));
  if (machines.length === 0) {
    findings.push({
      severity: "warning",
      rule: "no-state-machine",
      message: "The file has no state machine. Only the static checks and lint were run",
    });
  } else if (!sm) {
    findings.push({
      severity: "error",
      rule: "state-machine-not-found",
      message: `State machine not found: ${opts.stateMachine ?? ""} ${opts.artboard ?? ""}`.trim(),
    });
  }

  let viewModels: VerifyReport["viewModels"] = [];
  try {
    const db = decodeDataBinding(dump);
    if (db) {
      viewModels = db.viewModels.map((vm) => ({
        name: vm.name,
        properties: vm.properties.map((p) => ({ name: p.name, kind: p.kind })),
      }));
      for (const inst of db.viewModelInstances) {
        for (const v of inst.values) {
          if (typeof v.value === "number" && !Number.isFinite(v.value)) {
            findings.push({
              severity: "error",
              rule: "non-finite-viewmodel-value",
              target: v.propertyName,
              message: `ViewModel "${inst.viewModelName}": "${v.propertyName ?? v.localPropertyIndex}" is not a finite number (${v.value})`,
            });
          }
        }
      }
      if (viewModels.length > 0) {
        findings.push({
          severity: "info",
          rule: "viewmodel-not-driven",
          message:
            "ViewModel properties were only checked statically. The dynamic run drives state machine inputs, not ViewModels",
        });
      }
    }
  } catch {
    // データバインディング解析失敗は本体の判定を止めない
  }

  const lint = lintRiv(bytes);
  const lintSummary = {
    errorCount: lint.filter((f) => f.severity === "error").length,
    warningCount: lint.filter((f) => f.severity === "warning").length,
    infoCount: lint.filter((f) => f.severity === "info").length,
  };
  const lintErrorsByRule = new Map<string, { count: number; message: string; target?: string }>();
  for (const f of lint.filter((x) => x.severity === "error")) {
    const g = lintErrorsByRule.get(f.rule) ?? { count: 0, message: f.message, target: f.target };
    g.count++;
    lintErrorsByRule.set(f.rule, g);
  }
  for (const [rule, g] of lintErrorsByRule) {
    findings.push({
      severity: "error",
      rule: `lint:${rule}`,
      target: g.target,
      message: g.count > 1 ? `${g.message} (and ${g.count - 1} more, ${g.count} in total)` : g.message,
    });
  }

  const plan = planCases(sm, seed, maxCases);
  const outDir = opts.outDir ?? null;
  const framesDir = outDir ? join(outDir, "frames") : "";
  if (outDir) mkdirSync(framesDir, { recursive: true });

  const results: VerifyCaseResult[] = [];
  const observed = new Set<string>();
  let dynamicStatus: "executed" | "skipped" = "skipped";
  let dynamicReason: string | null = machines.length === 0 ? "the file has no state machine" : !sm ? "the state machine was not found" : host ? null : "no browser is available to run the official runtime";
  let perf: VerifyReport["dynamic"]["perf"] = null;

  if (host && sm && !(opts.browserAvailable ?? detectBrowser().found)) {
    dynamicReason = "no Chromium-based browser was found";
  } else if (host && sm) {
    try {
      const seenSignatures = new Set<string>();
      for (const c of plan.cases) {
        const steps: Array<{ input?: string; value?: boolean | number; advance?: number; capture?: boolean }> = [];
        for (const input of sm.inputs) {
          const v = c.values[input.name];
          if (v === "fire") steps.push({ input: input.name, advance: 0.25 });
          else if (v !== undefined) steps.push({ input: input.name, value: v, advance: 0.25 });
        }
        steps.push({ advance: 0.5, capture: true });
        for (let i = 0; i < 3; i++) steps.push({ advance: 1 / 30, capture: true });
        try {
          const result = await host.playStateMachine(bytes, {
            artboard: sm.artboard || undefined,
            stateMachine: sm.name,
            steps,
            width: opts.width ?? 480,
          });
          const states = new Set<string>();
          for (const entry of result.report) {
            const changed = entry.statesChanged as string[] | undefined;
            for (const s of changed ?? []) states.add(s);
            for (const bad of findNonFinite(entry.inputs ?? null, "inputs")) {
              findings.push({
                severity: "error",
                rule: "non-finite-runtime-value",
                message: `case ${c.id}: a value is not a finite number at runtime: ${bad}`,
              });
            }
          }
          for (const s of states) observed.add(s);
          const hashes = result.frames.map((f) => createHash("sha256").update(f).digest("hex"));
          const flicker = detectFlicker(hashes);
          if (flicker) {
            findings.push({
              severity: "warning",
              rule: "flicker",
              message: `case ${c.id}: two pictures keep alternating while nothing should move (possible flicker)`,
            });
          }
          let frameFile: string | undefined;
          const signature = [...states].sort().join("|") || "(none)";
          if (outDir && result.frames[0] && !seenSignatures.has(signature)) {
            seenSignatures.add(signature);
            frameFile = `frames/case-${c.id}.png`;
            writeFileSync(join(outDir, frameFile), Buffer.from(result.frames[0], "base64"));
          }
          results.push({ caseId: c.id, values: c.values, observedStates: [...states].sort(), frameFile, flicker });
        } catch (e) {
          const message = e instanceof Error ? e.message : String(e);
          results.push({ caseId: c.id, values: c.values, observedStates: [], flicker: false, error: message });
          findings.push({
            severity: "error",
            rule: "runtime-error",
            message: `case ${c.id} failed to run: ${message.split("\n")[0]}`,
          });
        }
      }
      dynamicStatus = "executed";
      if (opts.perfBudget) {
        const run = await host.perf(bytes, {
          artboard: sm.artboard || undefined,
          stateMachine: sm.name,
          seconds: 1,
        });
        perf = { fps: run.fps, jsMsPerFrame: run.jsMsPerFrame, budget: opts.perfBudget };
        if (opts.perfBudget.minFps !== undefined && run.fps < opts.perfBudget.minFps) {
          findings.push({
            severity: "error",
            rule: "perf-budget",
            message: `fps ${run.fps} is below the budget of ${opts.perfBudget.minFps} (an estimate on this machine)`,
          });
        }
        if (
          opts.perfBudget.maxJsMsPerFrame !== undefined &&
          run.jsMsPerFrame > opts.perfBudget.maxJsMsPerFrame
        ) {
          findings.push({
            severity: "error",
            rule: "perf-budget",
            message: `JS takes ${run.jsMsPerFrame}ms per frame, over the budget of ${opts.perfBudget.maxJsMsPerFrame}ms (an estimate on this machine)`,
          });
        }
      }
    } catch (e) {
      dynamicStatus = "skipped";
      dynamicReason = e instanceof Error ? e.message.split("\n")[0] : String(e);
    }
  }

  // 状態機械が無い・見つからないことは上で報告済みなので、必須のときだけ重ねて出す
  if (dynamicStatus === "skipped" && (sm || opts.requireDynamic)) {
    findings.push({
      severity: opts.requireDynamic ? "error" : "warning",
      rule: "dynamic-skipped",
      message: `The dynamic run was skipped: ${dynamicReason ?? "unknown reason"}`,
    });
  }

  const summary = {
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
    infos: findings.filter((f) => f.severity === "info").length,
  };
  const report: VerifyReport = {
    tool: "riv_verify",
    file: fileLabel,
    seed,
    pass: summary.errors === 0 && (!strict || summary.warnings === 0),
    strict,
    exploration: {
      stateMachine: sm?.name ?? null,
      artboard: sm?.artboard ?? null,
      totalCombinations: plan.totalCombinations,
      plannedCases: plan.cases.length,
      executedCases: results.length,
      truncated: plan.truncated,
      truncationReason: plan.truncationReason,
      cases: plan.cases,
    },
    stateMachines: machines,
    viewModels,
    dynamic: {
      status: dynamicStatus,
      reason: dynamicReason,
      observedStates: [...observed].sort(),
      results,
      perf,
    },
    lint: lintSummary,
    findings,
    summary,
    outputs: null,
  };

  if (outDir) {
    const jsonPath = join(outDir, "report.json");
    const htmlPath = join(outDir, "report.html");
    report.outputs = { json: jsonPath, html: htmlPath, framesDir };
    writeFileSync(jsonPath, JSON.stringify(report, null, 2) + "\n");
    writeFileSync(htmlPath, renderReportHtml(report));
  }
  return report;
}

export function defaultVerifyOutDir(absRivPath: string): string {
  const base = basename(absRivPath, extname(absRivPath));
  return join(absRivPath, "..", `${base}.verify`);
}
