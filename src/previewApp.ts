// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// チャット内プレビュー（MCP Apps）のサーバー側。画面の中身は previewView.ts。
// View の既定CSPは外部通信を許さないので、ランタイムはHTMLに同梱し、.rivはホスト経由の riv_preview_data で渡す。
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RiveHost } from "./riveHost.js";
import { VIEW_BODY, VIEW_CSS, VIEW_SCRIPT } from "./previewView.js";

export const PREVIEW_URI = "ui://rive-mcp/preview.html";
export const PREVIEW_MIME = "text/html;profile=mcp-app";
/** ツール結果の _meta に載せるキー。View が対象ファイルと初期表示を知るために読む */
export const PREVIEW_META = "rive-mcp/preview";
const UI_EXTENSION = "io.modelcontextprotocol/ui";

const CHUNK_BYTES = 700_000;
const MAX_FILE_BYTES = 8_000_000;
const FRAME_FPS = 12;
const FRAME_SECONDS = 3;
const FRAME_WIDTH = 360;

let cached: string | undefined;
export function previewHtml(version: string): string {
  if (cached) return cached;
  const assets = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
  const source = readFileSync(join(assets, "canvas_advanced.mjs"), "utf8");
  const js = source.replace(/export\s+default\s+Rive;\s*$/, "window.__riveFactory = Rive;\n");
  if (js === source) throw new Error("Unexpected Rive runtime format: default export not found");
  const pack = (data: string | Buffer) => gzipSync(data, { level: 9 }).toString("base64");
  const block = (id: string, data: string) => `<script type="application/octet-stream" id="${id}">${data}</script>`;
  cached = [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`,
    `<title>rive-mcp preview</title><style id="host-fonts"></style><style>${VIEW_CSS}</style></head><body>${VIEW_BODY}`,
    block("rt-js", pack(js)),
    block("rt-wasm", pack(readFileSync(join(assets, "rive.wasm")))),
    `<script>${VIEW_SCRIPT.replace("__VERSION__", version)}</script></body></html>`,
  ].join("\n");
  return cached;
}

/** クライアントがViewを表示できるか。RIVE_MCP_UI=on|off で強制できる */
export function supportsPreview(capabilities: unknown, override = process.env.RIVE_MCP_UI): boolean {
  if (override === "on") return true;
  if (override === "off") return false;
  const caps = (capabilities ?? {}) as { extensions?: Record<string, { mimeTypes?: unknown } | undefined> };
  const types = caps.extensions?.[UI_EXTENSION]?.mimeTypes;
  return Array.isArray(types) && types.includes(PREVIEW_MIME);
}

export interface PreviewDataInput {
  mode: "file" | "frames";
  path: string;
  offset?: number;
  artboard?: string;
  stateMachine?: string;
  animation?: string;
  inputs?: Array<{ input: string; value?: boolean | number | null }>;
}

type PreviewContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string }
  | { type: "resource"; resource: { uri: string; mimeType: string; blob: string } };

export function fileChunk(bytes: Buffer, offset = 0): PreviewContent[] {
  if (bytes.length > MAX_FILE_BYTES) throw new Error(`The file is too large to preview in chat (${bytes.length} bytes, limit ${MAX_FILE_BYTES})`);
  if (offset >= bytes.length) throw new Error(`offset ${offset} is past the end of the file (${bytes.length} bytes)`);
  return [
    { type: "text", text: JSON.stringify({ total: bytes.length, offset }) },
    { type: "resource", resource: { uri: "rive-mcp://preview/file.riv", mimeType: "application/octet-stream", blob: bytes.subarray(offset, offset + CHUNK_BYTES).toString("base64") } },
  ];
}

/** wasmを動かせないホスト向けに、同じ場面をサーバーで描いたコマにして返す */
export async function previewFrames(host: RiveHost, bytes: Buffer, a: PreviewDataInput): Promise<PreviewContent[]> {
  const info = await host.inspect(bytes);
  const ab = a.artboard ? info.artboards.find((x) => x.name === a.artboard) : info.artboards[0];
  if (!ab) throw new Error(`Artboard not found: ${a.artboard ?? "(none in file)"}`);
  const sm = a.stateMachine ? ab.stateMachines.find((x) => x.name === a.stateMachine) : a.animation ? undefined : ab.stateMachines[0];
  if (a.stateMachine && !sm) throw new Error(`State machine not found: ${a.stateMachine}`);
  const anim = sm ? undefined : a.animation ? ab.animations.find((x) => x.name === a.animation) : ab.animations[0];
  if (a.animation && !sm && !anim) throw new Error(`Animation not found: ${a.animation}`);
  const seconds = sm ? FRAME_SECONDS : Math.min(FRAME_SECONDS, anim?.durationSeconds ?? 0);
  const frameCount = Math.max(1, Math.round(seconds * FRAME_FPS));
  const width = Math.min(FRAME_WIDTH, Math.max(1, Math.round(ab.width)));
  const steps = sm ? (a.inputs ?? []) : [];
  let frames: string[];
  let controls = (sm?.inputs ?? []).map((i) => ({ from: "input", name: i.name, kind: i.type, value: i.value }));
  if (sm && steps.length) {
    const played = await host.playStateMachine(bytes, {
      artboard: ab.name, stateMachine: sm.name, width,
      steps: [
        ...steps.map((s) => ({ input: s.input, value: s.value ?? undefined, advance: 0 })),
        ...Array.from({ length: frameCount }, () => ({ advance: 1 / FRAME_FPS, capture: true })),
      ],
    });
    frames = played.frames;
    const last = new Map(steps.map((s) => [s.input, s.value]));
    controls = controls.map((c) => (c.kind !== "trigger" && last.has(c.name) ? { ...c, value: last.get(c.name) ?? c.value } : c));
  } else {
    frames = (await host.renderFrames(bytes, {
      artboard: ab.name, stateMachine: sm?.name, animation: anim?.name, startTime: 0, frameCount, fps: FRAME_FPS, width, format: "png",
    })).frames;
  }
  const scenes = [
    ...ab.stateMachines.map((x) => ({ kind: "sm", name: x.name })),
    ...ab.animations.map((x) => ({ kind: "anim", name: x.name })),
  ];
  return [
    { type: "text", text: JSON.stringify({ fps: FRAME_FPS, controls, scenes, stateMachine: sm?.name, animation: anim?.name }) },
    ...frames.map((data) => ({ type: "image" as const, data, mimeType: "image/png" })),
  ];
}
