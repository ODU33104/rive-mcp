// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_verify のブラウザ不要部分: 静的グラフ解析、決定的な探索計画、
// ちらつき/異常値検出、レポート生成（動的探索はモック host で検証）。
import { readFileSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  parseStateMachines,
  analyzeGraph,
  planCases,
  detectFlicker,
  findNonFinite,
  verifyRiv,
} from "../dist/rivVerify.js";
import { readRiv } from "../dist/rivBinary.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("PASS", name);
};

// わざと壊したグラフ: 到達不能 + 行き止まり + 無条件自己遷移
const broken = [
  {
    artboard: "Main",
    name: "SM",
    inputs: [
      { name: "on", type: "bool", initial: false },
      { name: "level", type: "number", initial: Number.NaN },
    ],
    layers: [
      {
        name: "layer",
        states: [
          { index: 0, name: "Entry", type: "EntryState", terminal: true },
          { index: 1, name: "idle", type: "AnimationState", terminal: false },
          { index: 2, name: "orphan", type: "AnimationState", terminal: false },
          { index: 3, name: "loop", type: "AnimationState", terminal: false },
        ],
        transitions: [
          { source: 0, target: 1, hasCondition: false, hasExitTime: false, conditionInputs: [], conditionValues: [] },
          { source: 1, target: 3, hasCondition: true, hasExitTime: false, conditionInputs: ["level"], conditionValues: [50] },
          { source: 3, target: 3, hasCondition: false, hasExitTime: false, conditionInputs: [], conditionValues: [] },
        ],
      },
    ],
  },
];

check("broken graph is detected", () => {
  const rules = analyzeGraph(broken).map((f) => f.rule);
  assert.ok(rules.includes("unreachable-state"), rules.join(","));
  assert.ok(rules.includes("dead-end-state"), rules.join(","));
  assert.ok(rules.includes("unconditional-self-transition"), rules.join(","));
  assert.ok(rules.includes("non-finite-input"), rules.join(","));
});

check("plan is deterministic for same seed", () => {
  const sm = {
    artboard: "Main",
    name: "SM",
    inputs: [
      { name: "a", type: "bool", initial: false },
      { name: "b", type: "bool", initial: false },
      { name: "n", type: "number", initial: 0 },
      { name: "go", type: "trigger", initial: null },
    ],
    layers: [
      {
        name: "layer",
        states: [],
        transitions: [
          { source: 0, target: 1, hasCondition: true, hasExitTime: false, conditionInputs: ["n"], conditionValues: [50] },
        ],
      },
    ],
  };
  const p1 = planCases(sm, 42, 8);
  const p2 = planCases(sm, 42, 8);
  assert.deepEqual(p1, p2);
  assert.equal(p1.truncated, true);
  assert.ok(p1.truncationReason.includes("seed=42"));
  assert.equal(p1.cases.length, 8);
  // number 候補に閾値 50 の前後が入る
  const all = planCases(sm, 1, 1000);
  const ns = new Set(all.cases.map((c) => c.values.n));
  assert.ok(ns.has(49) && ns.has(50) && ns.has(51), [...ns].join(","));
});

check("flicker detection", () => {
  assert.equal(detectFlicker(["a", "b", "a", "b"]), true);
  assert.equal(detectFlicker(["a", "b", "c", "d"]), false);
  assert.equal(detectFlicker(["a", "a", "a", "a"]), false);
});

check("non-finite detection", () => {
  assert.deepEqual(findNonFinite({ x: [1, Number.NaN], y: Infinity }), ["x[1]", "y"]);
  assert.deepEqual(findNonFinite({ x: 1 }), []);
});

for (const sample of ["samples/vehicles.riv", "samples/showcase.riv"]) {
  const bytes = readFileSync(join(root, sample));
  const machines = parseStateMachines(readRiv(bytes, { tolerant: true }).objects);
  console.log(sample, "stateMachines:", machines.map((m) => `${m.name}(${m.inputs.length} inputs)`).join(", ") || "(none)");

  const outDir = mkdtempSync(join(tmpdir(), "riv-verify-test-"));
  // モック host: ブラウザ無しで動的探索の配線だけ検証する
  const mockHost = {
    async playStateMachine(_bytes, opts) {
      return {
        width: 480,
        height: 320,
        report: [
          { step: "init", statesChanged: ["idle"], inputs: [] },
          { step: 0, statesChanged: [], inputs: [] },
        ],
        frames: [Buffer.from("png-a").toString("base64"), Buffer.from("png-b").toString("base64"),
                 Buffer.from("png-a").toString("base64"), Buffer.from("png-b").toString("base64")],
      };
    },
    async perf() {
      return { width: 480, height: 320, frames: 60, fps: 60, jsMsPerFrame: 2, perFrame: {} };
    },
  };
  const report = await verifyRiv(mockHost, bytes, sample, {
    outDir,
    seed: 7,
    maxCases: 4,
    perfBudget: { minFps: 30, maxJsMsPerFrame: 16 },
    browserAvailable: true,
  });
  check(`${sample}: report generated`, () => {
    assert.ok(existsSync(join(outDir, "report.json")));
    assert.ok(existsSync(join(outDir, "report.html")));
    assert.equal(report.exploration.plannedCases, Math.min(4, report.exploration.totalCombinations));
    if (machines.length > 0) {
      assert.equal(report.dynamic.status, "executed");
      assert.ok(report.dynamic.results.some((r) => r.flicker), "mock flicker should be detected");
    }
  });

  // 同一入力・同一 seed でレポートが一致する（出力先パスを除く）
  const outDir2 = mkdtempSync(join(tmpdir(), "riv-verify-test-"));
  const report2 = await verifyRiv(mockHost, bytes, sample, {
    outDir: outDir2,
    seed: 7,
    maxCases: 4,
    perfBudget: { minFps: 30, maxJsMsPerFrame: 16 },
    browserAvailable: true,
  });
  check(`${sample}: deterministic report`, () => {
    const strip = (r) => JSON.stringify({ ...r, outputs: null });
    assert.equal(strip(report), strip(report2));
  });

  // ブラウザ無し（host=null）では動的探索を skipped と正直に報告する
  const skipped = await verifyRiv(null, bytes, sample, { seed: 7, maxCases: 2 });
  check(`${sample}: dynamic skipped without browser`, () => {
    assert.equal(skipped.dynamic.status, "skipped");
    assert.ok(skipped.findings.some((f) => f.rule === "dynamic-skipped"));
  });
}

console.log(`rivVerify: ${passed} checks passed`);
