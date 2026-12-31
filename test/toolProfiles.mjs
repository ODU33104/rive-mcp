// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// 道具の絞り込み（RIVE_MCP_PROFILE）と、構造化出力がスキーマどおりに返ることの確認
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { profileTools, resolveProfile } from "../dist/toolProfiles.js";

const CORE_TOKEN_LIMIT = 4000;
/** 英数字は4文字で1トークン、それ以外は1文字で1トークンとして多めに見積もる */
const tokens = (text) => { const wide = (text.match(/[^\x00-\x7f]/g) ?? []).length; return Math.ceil((text.length - wide) / 4 + wide); };

async function connect(profile, capabilities = {}) {
  const env = { ...process.env, RIVE_MCP_PROFILE: profile };
  delete env.RIVE_MCP_UI;
  const client = new Client({ name: "profile-test", version: "1" }, { capabilities });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env, stderr: "pipe" }));
  return client;
}

assert.equal(resolveProfile(undefined).name, "full");
assert.equal(resolveProfile(" Core ").name, "core");
assert.equal(resolveProfile("toString").name, "full");
assert.match(resolveProfile("cor").warning, /core, creator, ci, full/);

const ui = { extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } };
const [full, core, creator, ci, coreUi] = await Promise.all([connect("full"), connect("core"), connect("creator"), connect("ci"), connect("core", ui)]);
try {
  const list = async (c) => (await c.listTools()).tools;
  const all = (await list(full)).map((t) => t.name);
  for (const [name, client] of [["core", core], ["creator", creator], ["ci", ci]]) {
    const want = profileTools()[name];
    assert.ok(want.every((t) => all.includes(t)), `${name}: 存在しない道具名`);
    assert.deepEqual((await list(client)).map((t) => t.name).sort(), [...want].sort(), name);
  }
  // READMEの表と件数は手で直すので、道具を足したときの書き忘れをここで止める
  for (const lang of ["", ".ja", ".de", ".es", ".fr", ".ko", ".pt-BR", ".zh-CN"]) {
    const file = `README${lang}.md`, doc = readFileSync(file, "utf8");
    const rows = [...new Set([...doc.matchAll(/^\|\s*`(riv_\w+)`/gm)].map((m) => m[1]))].sort();
    assert.deepEqual(rows, [...all].sort(), `${file}: 道具の表`);
    for (const [name, count] of [["full", all.length], ...Object.entries(profileTools()).map(([k, v]) => [k, v.length])]) {
      assert.match(doc, new RegExp(`^\\| \`${name}\`[^|]*\\| ${count} \\|`, "m"), `${file}: ${name} の件数`);
    }
  }
  const plain = tokens(JSON.stringify(await list(core)));
  // 画面専用の道具はホストがモデルに渡さないので数えない
  const withUi = tokens(JSON.stringify((await list(coreUi)).filter((t) => !t._meta?.ui?.visibility || t._meta.ui.visibility.includes("model"))));
  assert.ok(Math.max(plain, withUi) <= CORE_TOKEN_LIMIT, `core のツール定義が大きすぎる: ${plain} / ${withUi}`);
  console.log(`PASS プロファイル（core ${plain} tok、UI対応ホスト ${withUi} tok、full ${tokens(JSON.stringify(await list(full)))} tok）`);

  // SDKのクライアントは outputSchema と structuredContent の食い違いを例外にする
  const declared = (await list(full)).filter((t) => t.outputSchema).map((t) => t.name).sort();
  const path = "samples/ref/multitouch.riv";
  const calls = {
    riv_inspect: { path }, riv_dump: { path }, riv_preflight: { path }, riv_perf: { path, seconds: 1 }, riv_lint: { path },
    riv_verify: { path, outDir: "local/test-profile", maxCases: 4 }, riv_contract: { path }, riv_diff: { pathA: path, pathB: "samples/ref/rating.riv" }, riv_doctor: {},
  };
  assert.deepEqual(declared, Object.keys(calls).sort(), "構造化出力を足したらここにも呼び出しを足す");
  for (const [name, args] of Object.entries(calls)) {
    const r = await full.callTool({ name, arguments: args });
    assert.ok(!r.isError, `${name}: ${r.content?.[0]?.text}`);
    assert.deepEqual(JSON.parse(r.content[0].text), JSON.parse(JSON.stringify(r.structuredContent)), `${name}: 文章と構造化出力が同じ中身`);
  }
  const bad = await full.callTool({ name: "riv_inspect", arguments: { path: "samples/none.riv" } });
  assert.equal(bad.isError, true, "失敗時は構造化出力なしでエラーを返す");
  console.log(`PASS 構造化出力（${declared.length} 種）`);
} finally {
  await Promise.all([full, core, creator, ci, coreUi].map((c) => c.close()));
}
rmSync("local/test-profile", { recursive: true, force: true });
console.log("Tool profiles: PASS");
