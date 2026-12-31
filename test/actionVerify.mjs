// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// GitHub Action（action.yml + scripts/action-verify.mjs）と Studio 検証
// パネルの配線テスト。ブラウザ不要（verify はモックコマンドで差し替え）。
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { badgeSvg, collectFiles, commentMarkdown, failureReason, globToRegExp, npxCommand, reportName, summarize } from "../scripts/action-verify.mjs";

let passed = 0;
const check = (name, cond) => {
  if (!cond) { console.error(`FAIL ${name}`); process.exitCode = 1; return; }
  passed++; console.log(`PASS ${name}`);
};

// glob
check("glob **/*.riv", globToRegExp("**/*.riv").test("a/b/c.riv") && globToRegExp("**/*.riv").test("c.riv"));
check("glob assets/*.riv", globToRegExp("assets/*.riv").test("assets/x.riv") && !globToRegExp("assets/*.riv").test("assets/a/x.riv"));

// action.yml の必須項目
const action = readFileSync("action.yml", "utf8");
for (const k of ["files:", "strict:", "require-dynamic:", "fail-on-warning:", "min-fps:", "max-js-ms:", "using: composite", "upload-artifact"])
  check(`action.yml has ${k}`, action.includes(k));
check("a failed upload does not fail the check", /upload-artifact@v4\s+if: always\(\)\s+continue-on-error: true/.test(action));

// 集計・コメント・バッジ
const results = [
  { file: "a.riv", report: { pass: true, summary: { errors: 0, warnings: 1 }, dynamic: { status: "executed", observedStates: ["idle", "run"] }, findings: [{ severity: "warning", rule: "dead-end", message: "x" }] } },
  { file: "b.riv", report: { pass: false, summary: { errors: 2, warnings: 0 }, dynamic: { status: "skipped", observedStates: [] }, findings: [{ severity: "error", rule: "unreachable-state", message: "y" }] } },
];
const sum = summarize(results);
check("summarize", sum.pass === false && sum.errors === 2 && sum.warnings === 1 && sum.states === 2);
const md = commentMarkdown(results, sum);
check("comment names the artifact", md.includes("`rive-verify-report` artifact") && commentMarkdown(results, sum, "my-report").includes("`my-report` artifact"));
check("comment markdown", md.includes("<!-- rive-mcp-verify -->") && md.includes("a.riv") && md.includes("unreachable-state"));
check("errors come before warnings", md.indexOf("unreachable-state") < md.indexOf("dead-end"));
const crash = "npm warn deprecated x\n[rive-mcp] fatal: Error: This file cannot be read as .riv (cut short)\n    at verifyRiv (x.js:1:1)";
check("failure reason drops the stack", failureReason(crash) === "This file cannot be read as .riv (cut short)" &&
  failureReason("npm warn y\nError: This file cannot be read as .riv (z)") === "This file cannot be read as .riv (z)" && failureReason("", new Error("spawn ENOENT")) === "spawn ENOENT");
const unread = [{ file: "c.riv", report: null, runError: failureReason(crash) }];
check("comment says why a file could not be read", commentMarkdown(unread, summarize(unread)).includes("`c.riv` **error** This file cannot be read as .riv (cut short)"));
check("badge svg", badgeSvg(true).includes("passing") && badgeSvg(false).includes("failing"));

// スクリプト実走（モック verify）
const dir = mkdtempSync(join(tmpdir(), "rive-action-test-"));
mkdirSync(join(dir, "assets"), { recursive: true });
writeFileSync(join(dir, "assets", "ok.riv"), "dummy");
writeFileSync(join(dir, "mock.mjs"), `
import { mkdirSync, writeFileSync } from "node:fs";
const out = process.argv[3];
mkdirSync(out, { recursive: true });
const report = { pass: true, summary: { errors: 0, warnings: 0 },
  dynamic: { status: "skipped", observedStates: [] }, findings: [] };
writeFileSync(out + "/report.json", JSON.stringify(report));
console.log(JSON.stringify(report));
`);
const run = spawnSync("node", [join(process.cwd(), "scripts/action-verify.mjs")], {
  cwd: dir, encoding: "utf8",
  env: { ...process.env, INPUT_FILES: "**/*.riv", INPUT_COMMENT: "false", GITHUB_OUTPUT: join(dir, "gh-output"),
    RIVE_MCP_VERIFY_CMD: "node mock.mjs {file} {out}" },
});
check("action script exit 0", run.status === 0);
check("action outputs", existsSync(join(dir, "rive-verify-report/summary.md")) &&
  existsSync(join(dir, "rive-verify-report/badge.svg")) &&
  existsSync(join(dir, "rive-verify-report/badge.json")));
check("action pass output", readFileSync(join(dir, "gh-output"), "utf8").includes("pass=true"));
// 落ちるべきファイルで本当に落ちるか（Windows で何もせず成功していたことがある）
const failing = spawnSync("node", [join(process.cwd(), "scripts/action-verify.mjs")], {
  cwd: dir, encoding: "utf8",
  env: { ...process.env, INPUT_FILES: "**/*.riv", INPUT_COMMENT: "false", GITHUB_OUTPUT: join(dir, "gh-output-fail"),
    RIVE_MCP_VERIFY_CMD: "node missing.mjs {file} {out}" },
});
check("action fails when verify does not run", failing.status === 1 && readFileSync(join(dir, "gh-output-fail"), "utf8").includes("pass=false"));
check("broken contract check is a failure", summarize([{ ...results[0], contractError: "boom" }]).pass === false);
check("report names do not collide", reportName("a/x.riv", ["a/x.riv", "b/x.riv"]) === "a__x" && reportName("a/x.riv", ["a/x.riv"]) === "x");
const npx = npxCommand();
check("npx starts without a shell", spawnSync(npx[0], [...npx.slice(1), "--version"], { encoding: "utf8" }).status === 0);
check("collectFiles", collectFiles(["**/*.riv"], dir).join() === "assets/ok.riv");

// Studio 検証パネルの配線（静的確認）
const studio = readFileSync("src/studio.ts", "utf8");
for (const k of ['id="rtVerify"', 'id="verifyPane"', 'id="verifyRun"', "/api/verify", "/api/verify/frame", "showRightTab('verify')"])
  check(`studio has ${k}`, studio.includes(k));

console.log(`actionVerify: ${passed} checks passed`);
