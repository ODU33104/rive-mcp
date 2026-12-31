// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// setKeyframes: 編集を重ねてもフレーム順・1 フレーム 1 キー・補間器の参照が保たれる
import assert from "node:assert/strict";
import { createRiv } from "../dist/rivWriter.js";
import { editRiv, removeAtPositions } from "../dist/rivEdit.js";
import { readRiv, writeRawRiv } from "../dist/rivBinary.js";
import { localPositions } from "../dist/rivRefs.js";

const rect = (id, x) => ({ type: "rect", id, x, y: 50, width: 20, height: 20, fill: { color: "#3366FF" } });
const base = createRiv({
  artboard: { name: "A", width: 100, height: 100 },
  shapes: [rect("a", 20), rect("b", 70)],
  animations: [{
    name: "move", fps: 60, durationFrames: 60, loop: "loop",
    tracks: [
      { target: "a", property: "x", keyframes: [{ frame: 0, value: 20 }, { frame: 30, value: 40 }, { frame: 60, value: 20 }] },
      { target: "a", property: "y", keyframes: [{ frame: 0, value: 50 }, { frame: 60, value: 60 }] },
      { target: "b", property: "x", keyframes: [{ frame: 0, value: 70, easing: "ease-in" }, { frame: 60, value: 80 }] },
    ],
  }],
}).bytes;

// [対象, propertyKey] ごとのキー列。補間器はローカル番号から実物の曲線へ引き直す
function tracks(bytes) {
  const { objects, error } = readRiv(bytes);
  assert.ok(!error, error);
  const start = objects.findIndex((o) => o.typeName === "Artboard");
  const locals = localPositions(objects, start, objects.length).map((i) => objects[i]);
  const out = {};
  let target, list;
  for (const o of objects) {
    const p = o.properties;
    if (o.typeName === "KeyedObject") target = locals[p.objectId]?.properties.name;
    else if (o.typeName === "KeyedProperty") {
      const key = `${target}.${p.propertyKey}`;
      assert.ok(!out[key], `${key} のトラックが 2 つある`);
      list = out[key] = [];
    } else if (o.typeName.startsWith("KeyFrame")) {
      const curve = p.interpolationType === 2 ? locals[p.interpolatorId] : null;
      if (curve) assert.equal(curve.typeName, "CubicEaseInterpolator");
      const round = (n) => Math.round((n ?? 0) * 1000) / 1000;
      list.push([p.frame ?? 0, round(p.value), curve ? ["x1", "y1", "x2", "y2"].map((k) => round(curve.properties[k])).join() : p.interpolationType === 0 ? "hold" : "linear"]);
    }
  }
  return out;
}
const X = 13, Y = 14;
const edit = (bytes, name, property, mode, ...keyframes) =>
  editRiv(bytes, [{ op: "setKeyframes", name, animation: "move", property, mode, keyframes }]).bytes;
const frames = (t) => t.map((k) => k[0]);
const before = tracks(base);

let t = tracks(edit(base, "a", "x", "add", { frame: 45, value: 5 }, { frame: 10, value: 1 }));
assert.deepEqual(frames(t[`a.${X}`]), [0, 10, 30, 45, 60]);
t = tracks(edit(base, "a", "x", "add", { frame: 30, value: 99 }));
assert.deepEqual(t[`a.${X}`].map((k) => k.slice(0, 2)), [[0, 20], [30, 99], [60, 20]]);
console.log("PASS add はフレーム順に入り、同じフレームは置き換わる");

const c1 = [0.1, 0.2, 0.3, 0.4], c2 = [0.5, 0.1, 0.6, 0.9];
let b = edit(base, "a", "x", "replace", { frame: 60, value: 3 }, { frame: 0, value: 1, easing: c1 }, { frame: 20, value: 2, easing: c2 });
b = edit(b, "a", "x", "add", { frame: 40, value: 7, easing: c1 }, { frame: 50, value: 8, easing: [0.9, 0, 0.1, 1] });
b = edit(b, "b", "y", "add", { frame: 0, value: 50, easing: c2 }, { frame: 60, value: 40 });
t = tracks(b);
assert.deepEqual(t[`a.${X}`], [[0, 1, c1.join()], [20, 2, c2.join()], [40, 7, c1.join()], [50, 8, "0.9,0,0.1,1"], [60, 3, "linear"]]);
assert.deepEqual(t[`b.${Y}`], [[0, 50, c2.join()], [60, 40, "linear"]]);
assert.deepEqual([t[`a.${Y}`], t[`b.${X}`]], [before[`a.${Y}`], before[`b.${X}`]], "触っていないトラックと曲線");
t = tracks(edit(b, "a", "x", "replace", { frame: 0, value: 9 }));
assert.deepEqual(t[`a.${X}`], [[0, 9, "linear"]]);
console.log("PASS 曲線つきの編集を重ねても、列と参照が崩れない");

// 公式エディタの書き出しと同じ、1 つの KeyedObject が複数の KeyedProperty を持つ形
const dump = readRiv(base);
const second = dump.objects.findIndex((o, i) => o.typeName === "KeyedObject" && dump.objects[i + 1].raw.some((r) => r.value === Y));
const start = dump.objects.findIndex((o) => o.typeName === "Artboard");
const objects = removeAtPositions(dump.objects, start, dump.objects.length, new Set([second]));
const shared = writeRawRiv({ major: dump.major, minor: dump.minor, fileId: dump.fileId, objects });
assert.deepEqual(tracks(shared), before, "作った入力");
t = tracks(edit(shared, "a", "y", "replace", { frame: 0, value: 1 }, { frame: 60, value: 2 }));
assert.deepEqual(t, { ...before, [`a.${Y}`]: [[0, 1, "linear"], [60, 2, "linear"]] });
for (const [property, key] of [["x", X], ["y", Y]]) {
  t = tracks(edit(shared, "a", property, "remove", { frame: 0 }, { frame: 30 }, { frame: 60 }));
  const rest = { ...before };
  delete rest[`a.${key}`];
  assert.deepEqual(t, rest, `${property} を空にしても隣の動きは残る`);
}
console.log("PASS 1 対象に複数の動きを持つ形でも、対象の動きだけを直す");

assert.throws(() => edit(base, "a", "x", "replace", { frame: 5, value: 1 }, { frame: 5, value: 2 }), /same frame twice/);
console.log("PASS 同じフレームの二重指定は断る");
