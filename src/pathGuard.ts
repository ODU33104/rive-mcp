// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// ツール引数で渡されたファイルパスを「許可したルート」の中に閉じ込める（CWE-22 対策）。
// - 相対パスは作業ディレクトリ（または指定 base）基準で解決する
// - realpath で正規化するので「..」やシンボリックリンクでルート外へは出られない
// - まだ存在しない出力先は、存在する最も近い親を realpath してから判定する
// 許可ルート: 環境変数 RIVE_MCP_ROOTS（OS のパス区切り文字で複数指定可）。
// 未指定なら作業ディレクトリ。作業ディレクトリがファイルシステムのルート（"/" や "C:\"）の
// ときはホームディレクトリにする（Claude Desktop などは cwd が "/" で起動することがあるため）。
import { realpathSync, existsSync } from "node:fs";
import { resolve, dirname, basename, join, relative, isAbsolute, parse, delimiter } from "node:path";
import { homedir } from "node:os";

export class PathOutsideRootError extends Error {}

function canonical(p: string): string {
  // 存在する最も近い祖先を realpath し、残り（未作成部分）を後ろに付け直す
  const rest: string[] = [];
  let cur = p;
  for (;;) {
    if (existsSync(cur)) {
      const real = realpathSync.native(cur);
      return rest.length ? join(real, ...rest.reverse()) : real;
    }
    const parent = dirname(cur);
    if (parent === cur) return p;
    rest.push(basename(cur));
    cur = parent;
  }
}

function isFsRoot(p: string): boolean {
  return parse(p).root === p;
}

export function allowedRoots(): string[] {
  const env = process.env.RIVE_MCP_ROOTS;
  const list = env && env.trim()
    ? env.split(delimiter).map((s) => s.trim()).filter(Boolean)
    : [isFsRoot(resolve(process.cwd())) ? homedir() : process.cwd()];
  return list.map((r) => canonical(resolve(r)));
}

function within(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/** ユーザー指定パスを解決し、許可ルート外なら例外。戻り値は実体パス（realpath 済み）。 */
export function safePath(p: string, base?: string): string {
  if (typeof p !== "string" || p === "" || p.includes("\0")) {
    throw new PathOutsideRootError(`Invalid path: ${JSON.stringify(p)}`);
  }
  const abs = base ? resolve(base, p) : resolve(p);
  const real = canonical(abs);
  const roots = allowedRoots();
  if (!roots.some((r) => within(r, real))) {
    throw new PathOutsideRootError(
      `Path is outside the allowed folder: ${abs}. rive-mcp only reads and writes files under ${roots.join(", ")}. ` +
        `To allow other folders, set the RIVE_MCP_ROOTS environment variable (separate multiple folders with "${delimiter}").`,
    );
  }
  return real;
}
