// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// riv_verify のブラウザ不要部分: 静的グラフ解析、決定的な探索計画、
// ちらつき/異常値検出、レポート生成（動的探索はモック host で検証）。
import { readFileSync, readdirSync, existsSync, mkdtempSync } from "node:fs";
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
import { loadDefs, readRiv, writeRawRiv } from "../dist/rivBinary.js";
import { isRefTarget } from "../dist/rivRefs.js";
import { lintRiv } from "../dist/rivLint.js";
import { createRiv } from "../dist/rivWriter.js";
import { removeAtPositions } from "../dist/rivEdit.js";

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

check("a layer with one looping state is not a dead end", () => {
  const loop = structuredClone(broken);
  for (const sm of loop) for (const l of sm.layers) { l.states = l.states.filter((s, i, all) => s.terminal || s === all.find((x) => !x.terminal)); l.transitions = []; }
  assert.ok(!analyzeGraph(loop).some((f) => f.rule === "dead-end-state"));
});

check("a state that Any State can leave is not a dead end", () => {
  const any = structuredClone(broken);
  const layer = any[0].layers[0];
  const t = { hasCondition: true, hasExitTime: false, conditionInputs: ["on"], conditionValues: [] };
  layer.states = [...layer.states.slice(0, 3), { index: 3, name: "Any", type: "AnyState", terminal: true }];
  const deadEnds = () => analyzeGraph(any).filter((f) => f.rule === "dead-end-state").map((f) => f.target);
  layer.transitions = [{ ...t, source: 0, target: 1 }, { ...t, source: 3, target: 2 }, { ...t, source: 2, target: 1 }];
  assert.deepEqual(deadEnds(), []);
  layer.transitions = [{ ...t, source: 0, target: 1 }, { ...t, source: 3, target: 1 }, { ...t, source: 2, target: 1 }];
  assert.deepEqual(deadEnds(), ["idle"]);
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

// 公式エディタが書き出した .riv をエラーにしない（v0.17.0 までは全ファイルが不合格だった）
const official = [...readdirSync(join(root, "samples/ref")).filter((f) => f.endsWith(".riv")).map((f) => `samples/ref/${f}`), "samples/vehicles.riv"];
check(`official editor files have no errors (${official.length})`, () => {
  assert.ok(official.length >= 11);
  for (const file of official) {
    const bytes = readFileSync(join(root, file));
    const errors = [...lintRiv(bytes), ...analyzeGraph(parseStateMachines(readRiv(bytes, { tolerant: true }).objects))].filter((f) => f.severity === "error");
    assert.deepEqual(errors.map((f) => `${file}: ${f.rule} ${f.message}`), []);
  }
});

const scene = {
  artboards: [{ name: "A", width: 100, height: 100, shapes: [
    { id: "g", type: "ellipse", x: 50, y: 50, width: 20, height: 20, fill: { color: "#ff0000" } },
    { id: "h", type: "ellipse", x: 20, y: 50, width: 20, height: 20, fill: { color: "#00ff00" } },
  ] }],
};
const withParents = (edit) => {
  const dump = readRiv(createRiv(scene).bytes);
  const shapes = dump.objects.filter((o) => o.typeName === "Shape");
  const start = dump.objects.findIndex((o) => o.typeName === "Artboard");
  const setParent = (o, id) => { o.raw.find((p) => p.key === 5).value = id; };
  edit(shapes, (o) => dump.objects.indexOf(o) - start, setParent);
  return lintRiv(writeRawRiv(dump)).filter((f) => f.rule === "invalid-parent-order");
};
check("parent loops are errors, parents listed later are not", () => {
  assert.equal(withParents(([a], id, set) => set(a, id(a))).length, 1);
  assert.equal(withParents(([a, b], id, set) => { set(a, id(b)); set(b, id(a)); }).length, 1);
  assert.equal(withParents(([a, b], id, set) => set(a, id(b))).length, 0);
});

check("Event subtypes are valid event targets", () => {
  for (const t of ["Event", "OpenUrlEvent", "AudioEvent"]) assert.ok(isRefTarget(t, "event"), t);
  assert.ok(!isRefTarget("Node", "event"));
});

check("a listener on a nested artboard keeps pointing at the event inside it", () => {
  const key = (type, prop) => loadDefs().types[type].properties[prop].key;
  const obj = (typeName, props = {}) => ({ typeName, properties: { ...props }, raw: Object.entries(props).map(([k, value]) => ({
    key: k === "targetId" ? key("StateMachineListener", k) : k === "eventId" ? key("StateMachineListenerSingle", k) : key("NestedArtboard", k), value })) });
  const build = () => [
    obj("Backboard"),
    obj("Artboard"), obj("Node"), obj("NestedArtboard", { artboardId: 1 }), obj("StateMachineListenerSingle", { targetId: 2, eventId: 2 }),
    obj("Artboard"), obj("Node"), obj("Event"),
  ];
  const read = (o) => o.find((x) => x.typeName === "StateMachineListenerSingle").raw.map((p) => p.value);
  // 親の Node を消す: 対象の番号だけ詰まり、入れ子の中のイベント番号は変わらない
  assert.deepEqual(read(removeAtPositions(build(), 1, 5, new Set([2]))), [1, 2]);
  // 入れ子の Node を消す: 親のリスナーのイベント番号が詰まる
  assert.deepEqual(read(removeAtPositions(build(), 5, 8, new Set([6]))), [2, 1]);
});

check("an unused duplicate state is a warning, a lost state is an error", () => {
  const st = (index, name, type = "AnimationState") => ({ index, name, type, terminal: type !== "AnimationState" });
  const go = (names) => analyzeGraph([{ artboard: "A", name: "SM", inputs: [], layers: [{ name: "L",
    states: [st(0, "Entry", "EntryState"), ...names.map((n, i) => st(i + 1, n))],
    transitions: [{ source: 0, target: 1, hasCondition: false, hasExitTime: false, conditionInputs: [], conditionValues: [] }] }] }])
    .find((f) => f.rule === "unreachable-state").severity;
  assert.equal(go(["gold", "gold"]), "warning");
  assert.equal(go(["gold", "silver"]), "error");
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
    // 状態機械が無いファイルでは no-state-machine だけを出し、同じことを 2 回言わない
    const rules = skipped.findings.map((f) => f.rule);
    assert.equal(rules.includes("dynamic-skipped"), skipped.stateMachines.length > 0, rules.join(","));
    assert.equal(rules.includes("no-state-machine"), skipped.stateMachines.length === 0, rules.join(","));
  });
}

console.log(`rivVerify: ${passed} checks passed`);
