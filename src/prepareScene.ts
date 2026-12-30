// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. See LICENSE and AGENTS.md.
import { safePath } from "./pathGuard.js";
import { existsSync,readFileSync } from "node:fs";
import { resolve,basename,join,dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { paintImagesOf, type SceneSpec } from "./rivWriter.js";
/** Shared local MCP scene preparation; never exposed as a Studio HTTP endpoint. */
export function prepareScene(scene:Record<string,unknown>):SceneSpec {
  const spec = structuredClone(scene) as unknown as SceneSpec & {
    imports?: Array<{ spec: string; id?: string; parent?: string; x?: number; y?: number; scale?: number; z?: number }>;
  };
  // imports: riv_import_svg / riv_asset_search の scene断片をラッパーグループ付きでマージ
  if (spec.imports?.length) {
    spec.groups = spec.groups ?? [];
    spec.shapes = spec.shapes ?? [];
    for (const imp of spec.imports) {
      const p = safePath(imp.spec);
      if (!existsSync(p)) throw new Error(`import spec not found: ${p}. Create it first with riv_import_svg or riv_asset_search (outSpec), or fix the path.`);
      const frag = JSON.parse(readFileSync(p, "utf8")) as { shapes: NonNullable<SceneSpec["shapes"]> };
      const gid = imp.id ?? basename(p).replace(/\.(scene\.)?json$/i, "");
      spec.groups.push({
        id: gid, x: imp.x ?? 0, y: imp.y ?? 0, parent: imp.parent,
        ...(imp.scale !== undefined ? { scaleX: imp.scale, scaleY: imp.scale } : {}),
      });
      frag.shapes.forEach((s, i) => {
        spec.shapes!.push({ ...s, parent: s.parent ?? gid, z: imp.z !== undefined ? imp.z + i * 0.001 : s.z });
      });
    }
    delete spec.imports;
  }
  // pngPath/フォントpath/audioPath → bytes 解決（cwd 基準）
  const imageLists = [spec.images ?? [], ...(spec.artboards ?? []).map((a) => a.images ?? [])];
  const shapeLists = [spec.shapes ?? [], ...(spec.artboards ?? []).map((a) => a.shapes ?? [])];
  const pngByPath = new Map<string, Uint8Array>();
  for (const img of [...imageLists.flat(), ...paintImagesOf(shapeLists.flat())]) {
    if (!img.bytes && img.pngPath) {
      const p = safePath(img.pngPath);
      if (!existsSync(p)) throw new Error(`Image file not found: ${p}. Check the image pngPath (relative paths resolve against the working directory).`);
      let bytes = pngByPath.get(p);
      if (!bytes) pngByPath.set(p, (bytes = new Uint8Array(readFileSync(p))));
      img.bytes = bytes;
    }
  }
  const audioLists = [spec.audio ?? [], ...(spec.artboards ?? []).map((a) => a.audio ?? [])];
  for (const clip of audioLists.flat()) {
    if (!clip.bytes && clip.path) {
      const p = safePath(clip.path);
      if (!existsSync(p)) throw new Error(`Audio file not found: ${p}. Check the audio path (relative paths resolve against the working directory).`);
      clip.bytes = new Uint8Array(readFileSync(p));
    }
  }
  for (const font of spec.fonts ?? []) {
    if (!font.bytes) {
      // path 省略時は同梱 Inter (OFL) を使用
      const p = font.path
        ? safePath(font.path)
        : join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "inter.ttf");
      if (!existsSync(p)) throw new Error(`Font file not found: ${p}. Check the font path, or omit path to use the bundled Inter font.`);
      font.bytes = new Uint8Array(readFileSync(p));
    }
  }
  return spec;
}
