// パス制限（CWE-22, GHSA-rrp9-g885-639x）の回帰テスト。ブラウザ不要。
// 実行: npm run build && node test/pathGuard.mjs
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname, delimiter } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
let failed = 0;
const check = (name, ok, detail = "") => {
  console.log(`[${ok ? "PASS" : "FAIL"}] ${name}${detail ? " — " + detail : ""}`);
  if (!ok) failed++;
};

// 作業用: ルート(work) と ルート外(outside) を別々の一時フォルダに作る
const work = mkdtempSync(join(tmpdir(), "rive-guard-root-"));
const outside = mkdtempSync(join(tmpdir(), "rive-guard-outside-"));
const sample = join(root, "samples", "vehicles.riv");
copyFileSync(sample, join(work, "inside.riv"));
copyFileSync(sample, join(outside, "secret.riv"));
mkdirSync(join(work, "sub"));
let symlinkOk = true;
try {
  symlinkSync(join(outside, "secret.riv"), join(work, "link.riv"));
  symlinkSync(outside, join(work, "linkdir"), "dir");
} catch {
  symlinkOk = false; // Windows で権限がないなど
}

// ---- 単体: safePath ----
const prevCwd = process.cwd();
const prevRoots = process.env.RIVE_MCP_ROOTS;
delete process.env.RIVE_MCP_ROOTS;
process.chdir(work);
const { safePath, allowedRoots } = await import("../dist/pathGuard.js");
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

check("相対パス（ルート内）は通る", !throws(() => safePath("inside.riv")));
check("ルート内のサブフォルダの未作成出力先は通る", !throws(() => safePath("sub/new/out.png")));
check("「..」でルート外は拒否", throws(() => safePath("../" + outside.split(/[\\/]/).pop() + "/secret.riv")));
check("ルート外の絶対パスは拒否", throws(() => safePath(join(outside, "secret.riv"))));
check("ルート外の未作成出力先も拒否", throws(() => safePath(join(outside, "new", "out.riv"))));
check("ルート内の絶対パスは通る", !throws(() => safePath(join(work, "inside.riv"))));
check("NUL 文字入りは拒否", throws(() => safePath("inside.riv\0.png")));
check("base 指定でも「..」脱出は拒否", throws(() => safePath("../../../etc/hosts", join(work, "sub"))));
if (symlinkOk) {
  check("ルート外を指すファイルリンクは拒否", throws(() => safePath("link.riv")));
  check("ルート外を指すフォルダリンク経由も拒否", throws(() => safePath("linkdir/secret.riv")));
  check("フォルダリンク経由の未作成出力先も拒否", throws(() => safePath("linkdir/new.png")));
}
process.env.RIVE_MCP_ROOTS = [work, outside].join(delimiter);
check("RIVE_MCP_ROOTS で追加したフォルダは通る", !throws(() => safePath(join(outside, "secret.riv"))));
check("RIVE_MCP_ROOTS 指定時、作業フォルダ以外の指定外は拒否", throws(() => safePath(join(root, "package.json"))));
process.env.RIVE_MCP_ROOTS = "";
check("RIVE_MCP_ROOTS が空なら作業フォルダが既定", allowedRoots().length === 1);
delete process.env.RIVE_MCP_ROOTS;
process.chdir(prevCwd);

// ---- 結合: 実際の MCP サーバー（報告の再現手順と同じ形） ----
const env = { ...process.env };
delete env.RIVE_MCP_ROOTS;
delete env.FIGMA_TOKEN;
const child = spawn(process.execPath, [join(root, "dist", "index.js")], { cwd: work, stdio: ["pipe", "pipe", "inherit"], env });
let buf = "";
const pending = new Map();
let nextId = 1;
child.stdout.on("data", (c) => {
  buf += c.toString();
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const m = JSON.parse(line);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  }
});
const rpc = (method, params) => new Promise((res, rej) => {
  const id = nextId++;
  pending.set(id, res);
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  setTimeout(() => pending.has(id) && (pending.delete(id), rej(new Error("timeout " + method))), 60_000);
});
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).result;
const text = (r) => (r?.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("\n");

try {
  await rpc("initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "guard-test", version: "0" } });
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");

  const ok = await call("riv_dump", { path: "inside.riv" });
  check("riv_dump: ルート内は読める", !ok.isError, text(ok).slice(0, 80));

  const abs = await call("riv_dump", { path: join(outside, "secret.riv") });
  check("riv_dump: ルート外の絶対パスは拒否（報告の再現）", abs.isError && /outside the allowed folder/.test(text(abs)), text(abs).slice(0, 120));

  const dots = await call("riv_dump", { path: "../" + outside.split(/[\\/]/).pop() + "/secret.riv" });
  check("riv_dump: 「..」は拒否", dots.isError && /outside the allowed folder/.test(text(dots)));

  if (symlinkOk) {
    const link = await call("riv_dump", { path: "link.riv" });
    check("riv_dump: ルート外へのリンクは拒否", link.isError && /outside the allowed folder/.test(text(link)));
    const list = await call("riv_list", { dir: "." });
    check("riv_list: ルート外へのリンクは列挙しない", !text(list).includes("link.riv") && !text(list).includes("secret.riv"));
  }

  const info = await call("riv_lint", { path: join(outside, "secret.riv") });
  check("riv_lint: ルート外は拒否", info.isError && /outside the allowed folder/.test(text(info)));

  const diff = await call("riv_diff", { pathA: "inside.riv", pathB: join(outside, "secret.riv") });
  check("riv_diff: 片方がルート外なら拒否", diff.isError && /outside the allowed folder/.test(text(diff)));

  const lst = await call("riv_list", { dir: outside });
  check("riv_list: ルート外フォルダは拒否", lst.isError && /outside the allowed folder/.test(text(lst)));

  const evil = join(outside, "written.riv");
  const ed = await call("riv_edit", { path: "inside.riv", outPath: evil, edits: [] });
  check("riv_edit: ルート外への書き込みは拒否", ed.isError && !existsSync(evil));

  writeFileSync(join(outside, "x.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>');
  const svg = await call("riv_import_svg", { svgPath: join(outside, "x.svg"), outSpec: "x.scene.json" });
  check("riv_import_svg: ルート外の入力は拒否", svg.isError && /outside the allowed folder/.test(text(svg)));
} catch (e) {
  check("結合テストが最後まで走る", false, String(e));
} finally {
  await new Promise((r) => { child.once("exit", r); child.kill(); setTimeout(r, 3000); });
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  rmSync(outside, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  if (prevRoots !== undefined) process.env.RIVE_MCP_ROOTS = prevRoots;
}

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
