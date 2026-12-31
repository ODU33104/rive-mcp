// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "rive-license-test-"));
const write = (path, data) => {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
};
const read = (path) => readFileSync(join(root, path), "utf8");
const run = (mode) => spawnSync(process.execPath, [join(root, "scripts/license-policy.mjs"), mode], { encoding: "utf8" });
const ok = (mode) => {
  const result = run(mode);
  assert.equal(result.status, 0, result.stderr);
  return result;
};
const fail = (mode, pattern) => {
  const result = run(mode);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, pattern);
};

try {
  write("AGENTS.md", "# agents\n");
  write("NOTICE.md", "# notice\n");
  write("CONTRIBUTING.md", "# contributing\n");
  write("LICENSE", "fixture license\n");
  write("package.json", JSON.stringify({ license: "FSL-1.1-MIT" }));
  const original = "#!/usr/bin/env node\r\nexport const thing = 1;\r\n";
  write("src/cli.ts", original);
  mkdirSync(join(root, "scripts"), { recursive: true });
  copyFileSync(fileURLToPath(new URL("../scripts/license-policy.mjs", import.meta.url)), join(root, "scripts/license-policy.mjs"));

  fail("--check", /missing or out of sync|missing SPDX header/);
  ok("--fix");
  ok("--check");
  const withHeader = read("src/cli.ts");
  assert.ok(withHeader.startsWith("#!/usr/bin/env node\r\n// Copyright (c) 2026 ODU33104\r\n// SPDX-License-Identifier: FSL-1.1-MIT\r\n"));
  assert.ok(withHeader.endsWith("export const thing = 1;\r\n"));
  ok("--fix");
  assert.equal(read("src/cli.ts"), withHeader, "fix must be idempotent");

  write("CLAUDE.md", "drift");
  fail("--check", /CLAUDE\.md/);
  ok("--fix");
  write("src/foreign.ts", "// Copyright (c) third party\nexport {};\n");
  fail("--fix", /unknown copyright\/SPDX/);
  assert.match(read("src/foreign.ts"), /third party/);
  rmSync(join(root, "src/foreign.ts"));

  fail("--fingerprints", /Usage/);
  console.log("LICENSE_POLICY_PASS");
} finally {
  rmSync(root, { recursive: true, force: true });
}
