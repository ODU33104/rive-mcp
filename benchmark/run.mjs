// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// node benchmark/run.mjs            write benchmark/results.json
// node benchmark/run.mjs --check    run again and compare with the committed results
// RIVE_CLI=/path/to/rive adds the official CLI; without it that column is "not run".
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { chromium } from "playwright-core";
import { detectBrowser } from "../dist/browserSetup.js";
import { buildContract, diffContracts } from "../dist/rivContract.js";
import { createRiv } from "../dist/rivWriter.js";
import { authoringCases } from "./authoring.mjs";
import { brokenFiles, contractCases, healthy, scopeCases, scopeScene, unseenFiles } from "./cases.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
process.chdir(join(here, ".."));
const out = join(here, "out");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const version = (name) => JSON.parse(readFileSync(name, "utf8")).version;

const run = (file, args) => new Promise((done) => execFile(file, args, { timeout: 90_000, maxBuffer: 1 << 26 }, (error, stdout, stderr) =>
  done({ exit: error ? (typeof error.code === "number" ? error.code : "killed") : 0, stdout, stderr })));
/** Paths differ between machines, so they are taken out of the recorded output. */
const tidy = (text) => text.replaceAll(resolve("."), "").replaceAll(resolve(".").replaceAll("\\", "/"), "").replaceAll("\\", "/").trim();
const pool = async (items, size, work) => {
  const results = [], queue = items.map((item, i) => [item, i]);
  await Promise.all(Array.from({ length: size }, async () => {
    for (let next; (next = queue.shift());) results[next[1]] = await work(next[0]);
  }));
  return results;
};

// ---- the official web runtime: does it open and play the file without an error? ----
const found = detectBrowser();
if (!found.found) throw new Error(found.nextStep);
const browser = await chromium.launch({ executablePath: found.executablePath });
const served = { "rive.js": "text/javascript", "rive.wasm": "application/wasm", "rive_fallback.wasm": "application/wasm" };
async function webRuntime(bytes) {
  const page = await browser.newPage();
  try {
    await page.route("http://bench.test/**", (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      if (served[name]) return route.fulfill({ contentType: served[name], body: readFileSync(`node_modules/@rive-app/canvas/${name}`) });
      return route.fulfill({ contentType: "text/html", body: "<canvas id=c width=200 height=200></canvas><script src=/rive.js></script>" });
    });
    await page.goto("http://bench.test/");
    const work = page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      let crash = null;
      addEventListener("error", (e) => { crash ??= e.message; });
      addEventListener("unhandledrejection", (e) => { crash ??= String(e.reason?.message ?? e.reason); });
      const { RuntimeLoader, Rive } = window.rive;
      RuntimeLoader.setWasmUrl("http://bench.test/rive.wasm");
      const open = (stateMachines) => new Promise((done) => {
        const r = new Rive({
          buffer: bytes.buffer.slice(0), canvas: document.getElementById("c"), autoplay: true, stateMachines,
          onLoad: () => done({ r }), onLoadError: (e) => done({ error: String(e?.data ?? e) }),
        });
        setTimeout(() => done({ error: crash ?? "no answer in 8 s" }), 8000);
      });
      let got = await open();
      if (got.error) return got.error;
      const machine = got.r.contents?.artboards?.[0]?.stateMachines?.[0]?.name;
      if (machine) { got.r.cleanup(); got = await open(machine); if (got.error) return got.error; }
      await new Promise((done) => setTimeout(done, 1000));
      return crash;
    }, Buffer.from(bytes).toString("base64"));
    const error = await Promise.race([work, new Promise((done) => setTimeout(done, 25_000, "the page stopped answering"))]);
    return error ? { verdict: "reported", output: String(error).slice(0, 300) } : { verdict: "accepted", output: "" };
  } catch (e) {
    return { verdict: "reported", output: String(e.message).split("\n")[0].slice(0, 300) };
  } finally {
    await page.close().catch(() => {});
  }
}

const cliPath = process.env.RIVE_CLI;
const officialCli = async (target) => {
  if (!cliPath) return { verdict: "not run", output: "" };
  const r = await run(cliPath, [target, "--verify"]);
  const output = tidy(r.stdout + r.stderr);
  if (/is a built \.riv/.test(output)) return { verdict: "unsupported", output };
  return { verdict: r.exit === 0 ? "accepted" : "reported", output };
};

const connect = async () => {
  const client = new Client({ name: "benchmark", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["dist/index.js"], env: { ...process.env, RIVE_MCP_ROOTS: resolve(".") }, stderr: "ignore" }));
  const call = async (name, args) => {
    try {
      const r = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
      return { error: !!r.isError, data: r.structuredContent, text: r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n") };
    } catch (e) { return { error: true, text: e.message }; }
  };
  return { call, close: () => client.close() };
};
const servers = await Promise.all([connect(), connect(), connect()]);
const { call } = servers[0];

/** `--cli` starts `rive-mcp verify` anew for every file (slower) to show that a broken file does not affect the next one. */
const verify = async (path, id, server) => {
  const report = join(out, "report", id.replaceAll("/", "-"));
  let failed, text, findings;
  if (process.argv.includes("--cli")) {
    const r = await run(process.execPath, ["dist/index.js", "verify", path, "--json", "--out", report]);
    failed = r.exit !== 0; text = r.stdout || r.stderr;
  } else ({ error: failed, text } = await server.call("riv_verify", { path: resolve(path), outDir: report }));
  try { findings = JSON.parse(text).findings.filter((f) => f.severity !== "info").map((f) => `${f.severity} ${f.rule}`); } catch { findings = [tidy(text).split("\n")[0].slice(0, 300)]; }
  return { verdict: failed ? "reported" : "accepted", output: [...new Set(findings)].sort().join("; ") };
};

// ---- tracks ----
const files = (cases) => cases.map((c) => {
  const path = join(out, `${c.id.replace("/", "-")}.riv`);
  writeFileSync(path, c.bytes);
  return { id: c.id, what: c.what, expect: "reported", path };
});
const received = [...healthy.map((path) => ({ id: path, what: "healthy", expect: "accepted", path })), ...files(brokenFiles())];
const unseen = files(unseenFiles());
const all = [...received, ...unseen];
// Healthy and broken files take turns, so a tool that a broken file leaves in a bad state shows up as a healthy file it reports.
const mixed = all.map((c, i) => [(i * 37) % all.length, c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c);
const free = [...servers];
const [web, official, ours] = await Promise.all([
  pool(mixed, 4, async (c) => [c.id, await webRuntime(new Uint8Array(readFileSync(c.path)))]),
  pool(mixed, 2, async (c) => [c.id, await officialCli(c.path)]),
  pool(mixed, process.argv.includes("--cli") ? 4 : servers.length, async (c) => { const s = free.pop(); try { return [c.id, await verify(c.path, c.id, s)]; } finally { if (s) free.push(s); } }),
].map(async (p) => new Map(await p)));
const rowsOf = (cases) => cases.map(({ path, ...c }) => ({ ...c, webRuntime: web.get(c.id), officialCli: official.get(c.id), riveMcp: ours.get(c.id) }));
const track1 = rowsOf(received), track1b = rowsOf(unseen);
await browser.close();

const track2 = [];
for (const c of authoringCases) {
  const dir = join(out, "authoring", c.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rive.yaml"), "name: bench\n");
  writeFileSync(join(dir, "scene.rml"), c.rml);
  const made = await call("riv_create", { scene: c.scene, outPath: join(dir, "scene.riv") });
  const lines = tidy(made.text).split("\n");
  const warnings = lines.filter((l) => /^Warnings: /.test(l));
  track2.push({
    id: c.id, what: c.what, expect: c.expect === "accept" ? "accepted" : "reported",
    officialCli: await officialCli(dir),
    riveMcp: { verdict: made.error || warnings.length ? "reported" : "accepted", output: (made.error ? lines : warnings).join("\n").slice(0, 400) },
  });
}

const contractOf = (bytes, name) => buildContract(bytes, name);
const track3 = contractCases().map((c) => {
  const diff = diffContracts(contractOf(new Uint8Array(readFileSync(c.path)), "a.riv"), contractOf(c.bytes, "a.riv"));
  return { id: c.id, expect: c.breaking ? "reported" : "accepted", riveMcp: { verdict: diff.breaking ? "reported" : "accepted", output: diff.changes.map((x) => x.message).join("; ") } };
});

const face = join(out, "face.riv");
writeFileSync(face, createRiv(scopeScene).bytes);
const track4 = [];
for (const c of scopeCases) {
  const r = await call("riv_edit", { path: face, outPath: join(out, `${c.id}.riv`), edits: c.edits, scope: c.scope });
  track4.push({ id: c.id, expect: c.leaks ? "reported" : "accepted", riveMcp: { verdict: r.error ? "reported" : "accepted", output: tidy(r.text).split("\n").find((l) => /outside the scope/.test(l))?.slice(0, 300) ?? tidy(r.text).slice(0, 300) } });
}
await Promise.all(servers.map((s) => s.close()));

// ---- summary ----
const score = (rows, tool) => {
  const said = rows.map((r) => [r.expect, r[tool].verdict]);
  if (said.every(([, v]) => v === "unsupported" || v === "not run")) return said[0][1];
  const count = (e) => { const of = said.filter(([x]) => x === e); return `${of.filter(([x, v]) => x === v).length}/${of.length}`; };
  return { healthyAccepted: count("accepted"), problemsReported: count("reported") };
};
const tracks = { received: track1, unseen: track1b, authoring: track2, contract: track3, scope: track4 };
const summary = Object.fromEntries(Object.entries(tracks).map(([name, rows]) =>
  [name, Object.fromEntries(["webRuntime", "officialCli", "riveMcp"].filter((t) => rows[0][t]).map((t) => [t, score(rows, t)]))]));
const versions = {
  "rive-mcp": version("package.json"),
  "@rive-app/canvas": version("node_modules/@rive-app/canvas/package.json"),
  "official Rive CLI": cliPath ? tidy((await run(cliPath, ["--version"])).stdout) : "not run",
};
console.log(JSON.stringify({ versions, summary }, null, 2));
for (const [name, rows] of Object.entries(tracks)) for (const r of rows) for (const t of ["webRuntime", "officialCli", "riveMcp"])
  if (r[t] && !["unsupported", "not run", r.expect].includes(r[t].verdict)) console.log(`${name} ${r.id}: ${t} ${r[t].verdict} (expected ${r.expect}) ${r[t].output.split("\n")[0].slice(0, 160)}`);

const file = join(here, "results.json");
if (process.argv.includes("--check")) {
  const before = JSON.parse(readFileSync(file, "utf8")).tracks;
  const different = Object.entries(tracks).flatMap(([name, rows]) => rows.flatMap((r) => ["webRuntime", "officialCli", "riveMcp"].flatMap((t) => {
    const old = before[name]?.find((x) => x.id === r.id)?.[t]?.verdict;
    return r[t] && r[t].verdict !== "not run" && old !== r[t].verdict ? [`${name} ${r.id} ${t}: ${old} -> ${r[t].verdict}`] : [];
  })));
  console.log(different.length ? `Different from results.json:\n${different.join("\n")}` : "Every verdict matches results.json");
  process.exitCode = different.length ? 1 : 0;
} else writeFileSync(file, JSON.stringify({ versions, summary, tracks }, null, 1) + "\n");
rmSync(out, { recursive: true, force: true });
