// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Broken files must be reported without opening a browser, and healthy files must not be.
import { readFileSync } from "node:fs";
import { lintRiv } from "../dist/rivLint.js";
import { brokenFiles, healthy, unseenFiles } from "../benchmark/cases.mjs";

const RULE = {
  truncated: /parse-error|broken-reference/, "tail-missing": /parse-error/, "bad-magic": /throws/, "zeroed-bytes": /stray-bytes/,
  "parent-loop": /invalid-parent-order/, "nan-position": /non-finite-value/, "nan-key": /non-finite-value/, "infinite-scale": /non-finite-value/,
};
// Only opening the file shows these: `riv_verify` reports them when the runtime refuses to load.
const RUNTIME_ONLY = new Set(["future-major", "lost-state"]);
const errorsOf = (bytes) => {
  try {
    return lintRiv(new Uint8Array(bytes)).filter((f) => f.severity === "error").map((f) => f.rule);
  } catch {
    return ["throws"];
  }
};

let checked = 0, bad = 0;
const expect = (ok, text) => { checked++; if (!ok) { bad++; console.log(`FAIL ${text}`); } };
for (const c of [...brokenFiles(), ...unseenFiles()]) {
  if (RUNTIME_ONLY.has(c.kind)) continue;
  const rules = errorsOf(c.bytes).join(",");
  expect((RULE[c.kind] ?? /broken-reference/).test(rules), `${c.id}: ${c.what}, reported: ${rules || "nothing"}`);
}
for (const path of healthy) {
  const rules = errorsOf(readFileSync(path));
  expect(!rules.length, `${path} is healthy but was reported: ${rules}`);
}
console.log(bad ? `integrity: ${bad} of ${checked} failed` : `integrity: OK (${checked} files)`);
process.exit(bad ? 1 : 0);
