// optimizeRefs.mjs 用: ひな形を1件ずつ作って最適化し、参照の壊れを調べる
import { parentPort } from "node:worker_threads";
import { createRiv } from "../dist/rivWriter.js";
import { buildTemplate, customizationSchema } from "../dist/templates.js";
import { optimizeRiv } from "../dist/rivOptimize.js";
import { readRiv } from "../dist/rivBinary.js";
import { lintRiv } from "../dist/rivLint.js";

const REF_RULES = new Set(["broken-reference", "wrong-reference-type", "invalid-parent-order", "parse-error"]);
const refErrors = (bytes) => lintRiv(bytes).filter((f) => REF_RULES.has(f.rule)).map((f) => f.message);
// 指す先の型と中身（範囲内の別物を指す壊れ方も捕まえる）
const easings = (objects) => {
  const start = objects.findIndex((o) => o.typeName === "Artboard");
  return objects
    .filter((o) => typeof o.properties.interpolatorId === "number")
    .map((o) => {
      const t = objects[start + o.properties.interpolatorId];
      return `${o.typeName}:${t?.typeName}:${[t?.properties.x1, t?.properties.y1, t?.properties.x2, t?.properties.y2]}`;
    });
};
// 大きいキャラクターは時間がかかるので、間引きありの確認は小さいものだけ
const THIN_LIMIT = 300_000;

parentPort.on("message", (id) => {
  const raw = createRiv(buildTemplate(id, customizationSchema.parse({})).scene);
  const bytes = raw.bytes ?? raw;
  const out = optimizeRiv(bytes, { thinKeyframes: false }).bytes;
  const variants = bytes.length < THIN_LIMIT ? [out, optimizeRiv(bytes).bytes] : [out];
  const problems = variants.flatMap(refErrors);
  const objects = readRiv(out).objects;
  if (easings(objects).join("|") !== easings(readRiv(bytes).objects).join("|")) problems.push("easing targets changed");
  const sm = objects.find((o) => o.typeName === "StateMachine")?.properties.name;
  parentPort.postMessage({ id, sm, variants, problems, sample: id === "toggle-switch" ? bytes : undefined });
});
