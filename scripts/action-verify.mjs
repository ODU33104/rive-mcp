// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// GitHub Action 本体: .riv を集めて riv_verify を実行し、集計レポート・
// バッジ・PRコメントを作る。action.yml（composite）から呼ばれる。
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;
const truthy = (v) => ["true", "1", "yes"].includes(String(v ?? "").toLowerCase());
const reportDir = env.RIVE_VERIFY_REPORT_DIR || "rive-verify-report";

// ---- glob（** / * / ? のみ対応。依存を増やさない） ----
export function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        if (glob[i + 2] === "/") { re += "(?:.*/)?"; i += 2; }
        else { re += ".*"; i += 1; }
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

export function collectFiles(patterns, root = process.cwd()) {
  const regexes = patterns.map(globToRegExp);
  const found = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === ".git") continue;
      const p = join(dir, name);
      const st = statSync(p, { throwIfNoEntry: false }); // 切れたシンボリックリンクは飛ばす
      if (!st) continue;
      if (st.isDirectory()) walk(p);
      else {
        const rel = relative(root, p).split("\\").join("/");
        if (regexes.some((r) => r.test(rel))) found.push(rel);
      }
    }
  };
  walk(root);
  return found.sort();
}

/** レポートの置き場所。同じファイル名が複数あるときだけフォルダ名も付ける */
export function reportName(file, files) {
  const clash = files.filter((f) => basename(f) === basename(file)).length > 1;
  return (clash ? file.split("/").join("__") : basename(file)).replace(/\.riv$/, "");
}

/** Windows の npx は .cmd なので直接は起動できない。node から npx 本体を呼ぶ */
export function npxCommand(platform = process.platform, node = process.execPath) {
  return platform === "win32" ? [node, join(dirname(node), "node_modules", "npm", "bin", "npx-cli.js")] : ["npx"];
}

// 既定では、この Action と同じリリースのパッケージを使う
const ownVersion = () => JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

// ---- 集計と表示 ----
export function summarize(results) {
  const errors = results.reduce((n, r) => n + (r.report?.summary.errors ?? 1), 0);
  const warnings = results.reduce((n, r) => n + (r.report?.summary.warnings ?? 0), 0);
  const states = results.reduce((n, r) => n + (r.report?.dynamic.observedStates.length ?? 0), 0);
  const contractBreaking = results.reduce((n, r) => n + (r.contractDiff?.changes.filter((c) => c.breaking).length ?? 0), 0);
  return { pass: results.every((r) => r.report?.pass && !r.contractError) && contractBreaking === 0, errors, warnings, states, files: results.length, contractBreaking };
}

export function badgeSvg(pass) {
  const label = "Verified by rive-mcp";
  const value = pass ? "passing" : "failing";
  const color = pass ? "#2ea44f" : "#d73a49";
  const lw = 128, vw = pass ? 56 : 50;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${label}: ${value}"><rect width="${lw}" height="20" fill="#24292e"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/><text x="${lw / 2}" y="14" fill="#fff" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle">${label}</text><text x="${lw + vw / 2}" y="14" fill="#fff" font-family="Verdana,sans-serif" font-size="11" text-anchor="middle">${value}</text></svg>\n`;
}

export function commentMarkdown(results, sum, artifactName = env.INPUT_ARTIFACT_NAME || "rive-verify-report") {
  const lines = [
    "<!-- rive-mcp-verify -->",
    `## ${sum.pass ? "✅" : "❌"} Verified Rive — riv_verify`,
    "",
    `${sum.files} file(s) · ${sum.states} state(s) reached · ${sum.errors} error(s) · ${sum.warnings} warning(s)`,
    "",
    "| File | Result | States reached | Errors | Warnings | Dynamic |",
    "|---|---|---:|---:|---:|---|",
  ];
  for (const r of results) {
    const rep = r.report;
    lines.push(`| \`${r.file}\` | ${rep?.pass ? "✅ PASS" : "❌ FAIL"} | ${rep?.dynamic.observedStates.length ?? "-"} | ${rep?.summary.errors ?? "-"} | ${rep?.summary.warnings ?? "-"} | ${rep?.dynamic.status ?? "-"} |`);
  }
  const failed = results.filter((r) => !r.report).map((r) => `- \`${r.file}\` **error** ${r.runError ?? "riv_verify returned no report"}`);
  const found = results.flatMap((r) => (r.report?.findings ?? []).filter((f) => f.severity !== "info").map((f) => ({ ...f, file: r.file })));
  const listed = (severity) => found.filter((f) => f.severity === severity).map((f) => `- \`${f.file}\` **${severity}** \`${f.rule}\`: ${f.message}`);
  // 先に直すべきものを上に。長いコメントで error が埋もれないようにする
  const findings = [...failed, ...listed("error"), ...listed("warning")];
  if (findings.length) lines.push("", "### Findings", "", ...findings.slice(0, 50));
  if (findings.length > 50) lines.push("", `${findings.length - 50} more in the report.`);
  const contractErrors = results.filter((r) => r.contractError).map((r) => `- \`${r.file}\` contract check did not run: ${r.contractError}`);
  if (contractErrors.length) lines.push("", "### Contract check errors", "", ...contractErrors);
  const contractChanges = results.flatMap((r) =>
    (r.contractDiff?.changes ?? []).map((c) => `- \`${r.file}\` ${c.breaking ? "**BREAKING**" : "ok"} \`${c.kind}\`: ${c.message}`));
  if (contractChanges.length) lines.push("", "### Contract changes (riv_contract)", "", ...contractChanges.slice(0, 50));
  lines.push("", `Full HTML/JSON reports, representative frames and the badge are in the \`${artifactName}\` artifact of this run.`);
  return lines.join("\n") + "\n";
}

/** レポートが出なかったとき、コメントに載せる 1 行。スタックトレースや npm の警告は落とす */
export function failureReason(stderr, error) {
  const lines = String(stderr ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const fatal = lines.find((l) => l.startsWith("[rive-mcp] fatal:"));
  const reason = fatal?.replace("[rive-mcp] fatal:", "").replace(/^\s*Error:\s*/, "").trim()
    || lines.find((l) => /error/i.test(l))?.replace(/^Error:\s*/, "") || error?.message || lines.at(-1) || "riv_verify returned no report";
  return reason.slice(0, 300);
}

async function upsertComment(body) {
  const token = env.GITHUB_TOKEN;
  const repo = env.GITHUB_REPOSITORY;
  const eventPath = env.GITHUB_EVENT_PATH;
  if (!token || !repo || !eventPath || !existsSync(eventPath)) return;
  const event = JSON.parse(readFileSync(eventPath, "utf8"));
  const pr = event.pull_request?.number;
  if (!pr) return;
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" };
  const api = env.GITHUB_API_URL || "https://api.github.com";
  const list = await fetch(`${api}/repos/${repo}/issues/${pr}/comments?per_page=100`, { headers });
  if (!list.ok) { console.log(`PR comment skipped: list ${list.status}`); return; }
  const existing = (await list.json()).find((c) => c.body?.includes("<!-- rive-mcp-verify -->"));
  const res = existing
    ? await fetch(`${api}/repos/${repo}/issues/comments/${existing.id}`, { method: "PATCH", headers, body: JSON.stringify({ body }) })
    : await fetch(`${api}/repos/${repo}/issues/${pr}/comments`, { method: "POST", headers, body: JSON.stringify({ body }) });
  console.log(res.ok ? "PR comment posted." : `PR comment skipped: ${res.status}`);
}

async function main() {
  const patterns = (env.INPUT_FILES || "**/*.riv").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const files = collectFiles(patterns);
  mkdirSync(reportDir, { recursive: true });
  const setOutput = (k, v) => { if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${k}=${v}\n`); };
  setOutput("report-dir", reportDir);
  if (files.length === 0) {
    console.log(`::warning::No .riv files matched ${patterns.join(", ")}; nothing was verified.`);
    setOutput("pass", "true");
    return;
  }
  const version = env.INPUT_VERSION || ownVersion();
  const extra = [];
  if (truthy(env.INPUT_STRICT)) extra.push("--strict");
  if (truthy(env.INPUT_REQUIRE_DYNAMIC)) extra.push("--require-dynamic");
  if (env.INPUT_MIN_FPS) extra.push("--min-fps", env.INPUT_MIN_FPS);
  if (env.INPUT_MAX_JS_MS) extra.push("--max-js-ms", env.INPUT_MAX_JS_MS);

  const results = [];
  for (const file of files) {
    const name = reportName(file, files);
    const outDir = join(reportDir, name);
    // テストでは RIVE_MCP_VERIFY_CMD でコマンドを差し替える（{file} {out} を置換）
    const cmd = env.RIVE_MCP_VERIFY_CMD
      ? env.RIVE_MCP_VERIFY_CMD.replaceAll("{file}", file).replaceAll("{out}", outDir).split(" ")
      : [...npxCommand(), "-y", `rive-mcp-server@${version}`, "verify", file, "--out", outDir, "--json", ...extra];
    const run = spawnSync(cmd[0], cmd.slice(1), { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    let report = null;
    try { report = JSON.parse(run.stdout); } catch { console.log(run.stdout ?? ""); console.error(run.stderr || run.error?.message || "riv_verify returned no report"); }
    const runError = report ? null : failureReason(run.stderr, run.error);
    let contractDiff = null;
    let contractError = null;
    const baselineDir = env.INPUT_CONTRACT_BASELINES;
    if (baselineDir) {
      const baseline = join(baselineDir, name + ".contract.json");
      if (!existsSync(baseline)) console.log(`No contract baseline for ${file} (${baseline})`);
      else {
        const npx = npxCommand();
        const crun = spawnSync(npx[0], [...npx.slice(1), "-y", `rive-mcp-server@${version}`, "contract", file, "--check", baseline, "--json"],
          { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
        try { contractDiff = JSON.parse(crun.stdout).diff ?? null; } catch { /* 下で失敗として扱う */ }
        if (!contractDiff) {
          contractError = (crun.stderr || crun.error?.message || "no diff in the output").trim().split("\n").pop();
          console.error(crun.stderr || contractError);
        }
        if (contractDiff?.breaking) console.log(`BREAKING contract changes in ${file}`);
      }
    }
    results.push({ file, report, runError, exitCode: run.status, contractDiff, contractError });
    console.log(`${report?.pass && !contractDiff?.breaking && !contractError ? "PASS" : "FAIL"} ${file}`);
  }

  const sum = summarize(results);
  const md = commentMarkdown(results, sum);
  writeFileSync(join(reportDir, "summary.md"), md);
  writeFileSync(join(reportDir, "summary.json"), JSON.stringify({ ...sum, files: results.map((r) => ({ file: r.file, pass: r.report?.pass ?? false })) }, null, 2) + "\n");
  writeFileSync(join(reportDir, "badge.svg"), badgeSvg(sum.pass));
  writeFileSync(join(reportDir, "badge.json"), JSON.stringify({ schemaVersion: 1, label: "Verified by rive-mcp", message: sum.pass ? "passing" : "failing", color: sum.pass ? "brightgreen" : "red" }) + "\n");
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md);
  setOutput("pass", String(sum.pass));
  if (truthy(env.INPUT_COMMENT ?? "true")) await upsertComment(md);
  if (!sum.pass || (truthy(env.INPUT_FAIL_ON_WARNING) && sum.warnings > 0)) process.exitCode = 1;
}

// パスの書き方（Windows のドライブ・シンボリックリンク）が違っても自分自身だと分かるように実体で比べる
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((e) => { console.error(e); process.exitCode = 1; });
}
