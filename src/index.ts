#!/usr/bin/env node
// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp: エディタ不要・無料・ローカル完結の Rive (.riv) MCP サーバー
import { McpServer, type RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readFileSync, writeFileSync, statSync, readdirSync, existsSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { resolve, join, basename, dirname, extname } from "node:path";
import { homedir, tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { RiveHost } from "./riveHost.js";
import { PAGE_SCRIPT } from "./pageScript.js";
import { encodeGif } from "./gif.js";
import { encodeApng } from "./apng.js";
import { generateCode, type Framework } from "./codegen.js";
import { readRiv } from "./rivBinary.js";
import { previewGaps } from "./featureSupport.js";
import { decodeDataBinding } from "./dataBinding.js";
import { lintRiv, groupFindings } from "./rivLint.js";
import { preflightRiv, preflightTargets, preflightVersions } from "./rivPreflight.js";
import { repairRiv, type RepairFix } from "./rivRepair.js";
import { createRiv, type SceneSpec } from "./rivWriter.js";
import { editRiv, type EditOp } from "./rivEdit.js";
import { compareScope, formatScope, type EditScope } from "./rivScope.js";
import { summarizeOptimize, optimizeRiv } from "./rivOptimize.js";
import { extractAssets } from "./rivAssets.js";
import { startStudio, stopStudio, takeStudioNotes, postStudioReply, studioAuthHeaders } from "./studio.js";
import { buildCharacterRig } from "./rigCharacter.js";
import { generateTokens, paletteFromColors, type Mood } from "./designTokens.js";
import { detectUiElements, type UiElement } from "./uiDetect.js";
import { parseVectorScene, editableRatio, attachTextRasters, type VectorFont } from "./vectorScene.js";
import { fetchFigmaSvg } from "./figmaImport.js";
import { buildPrototypeScene, attachRasterAssets, ROLE_MOTION, type Role } from "./uiPrototype.js";
import { overlayLabels } from "./uiOverlay.js";
import { computeMetrics, CRITIQUE_CHECKLIST, composeFilmstrip, composeOnionSkin, encodePng, motionReport, summarizeMetrics } from "./critique.js";
import { importSvg } from "./svgImport.js";
import { rivFromGif, type FromGifInput } from "./gifTool.js";
import { importLottie } from "./lottieImport.js";
import { exportLottie } from "./lottieExport.js";
import { decompileRiv } from "./rivDecompile.js";
import { runBatchRender, type BatchJobSpec } from "./batchRender.js";
import { runAbCompare, type AbCompareOptions } from "./abCompare.js";

import { prepareScene } from "./prepareScene.js";
import { quickCreate, quickCreateBatch, quickCreateSchema } from "./quickCreate.js";
import { doctor } from "./doctor.js";
import { measurePerf, type PerfOptions } from "./rivPerf.js";
import { verifyRiv, defaultVerifyOutDir } from "./rivVerify.js";
import { buildContract, parseContract, diffContracts, generateContractCode, type ContractLanguage } from "./rivContract.js";
import { loadScene, slimPlayReport } from "./rivScene.js";
import { safePath } from "./pathGuard.js";
import { resolveProfile } from "./toolProfiles.js";
import {
  PREVIEW_META, PREVIEW_MIME, PREVIEW_URI, fileChunk, previewFrames, previewHtml, supportsPreview, type PreviewDataInput,
} from "./previewApp.js";

const host = new RiveHost(PAGE_SCRIPT);

// serverInfo.version は package.json を正本にする（dist/ でも src/ でも ../package.json を指す）
const PACKAGE_VERSION: string = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "package.json"), "utf8"),
).version;

const server = new McpServer({
  name: "rive-mcp",
  version: PACKAGE_VERSION,
});

// Tool annotations: readOnly = never writes files or changes state;
// destructive = can overwrite/delete existing data or consume queued state;
// idempotent = repeating with the same arguments has the same effect.
const TOOL_ANNOTATIONS: Record<string, { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean }> = {
  riv_list: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_inspect: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_render_frame: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_render_gif: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_render_apng: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_play_state_machine: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  riv_generate_code: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_dump: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_preflight: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_perf: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  riv_lint: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_repair: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_design_tokens: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_critique: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_import_svg: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_from_gif: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_asset_search: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  riv_lottie_import: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_export_lottie: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_decompile: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_create: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_edit: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  riv_optimize: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_slice_image: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_rig_character: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_diff: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_render_video: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_render_sprites: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_batch_render: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_extract_assets: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_visual_diff: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_ab_compare: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_studio: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  riv_studio_notes: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  riv_ui_detect: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  riv_ui_prototype: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
  riv_setup: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  riv_quick_create: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  riv_doctor: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_verify: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_contract: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_preview: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  riv_preview_data: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

const profile = resolveProfile(process.env.RIVE_MCP_PROFILE);
if (profile.warning) console.error(`[rive-mcp] ${profile.warning}`);

// 結果をチャット内プレーヤーでも見せるツール。UIの宣言は、表示できるクライアントだと分かってから足す
const PREVIEW_TOOLS = new Set(["riv_preview", "riv_create", "riv_from_gif", "riv_quick_create", "riv_critique"]);
const previewTools: RegisteredTool[] = [];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function registerTool(name: string, config: any, handler: any): RegisteredTool | undefined {
  const annotations = TOOL_ANNOTATIONS[name];
  if (!annotations) throw new Error(`Missing tool annotations for ${name}`);
  // riv_preview_data は画面専用で、モデルには見せない。プロファイルでは riv_preview と一組で扱う
  if (!profile.includes(name === "riv_preview_data" ? "riv_preview" : name)) return undefined;
  const preview = PREVIEW_TOOLS.has(name);
  const tool = server.registerTool(name, { ...config, annotations }, preview ? withPreviewTarget(handler, name === "riv_from_gif") : handler);
  if (preview) previewTools.push(tool);
  return tool;
}

/** プレーヤーがどのファイルのどの場面を開くかを、結果の _meta に載せる（モデルの文脈には入らない） */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withPreviewTarget(handler: any, outputOnly = false) {
  return async (input: Record<string, unknown>, ...rest: unknown[]): Promise<ToolResult> => {
    const result: ToolResult = await handler(input, ...rest);
    const path = outputOnly ? input.outPath : input.path ?? input.outPath;
    if (result.isError || input.previewOnly || typeof path !== "string") return result;
    const { artboard, stateMachine, animation, time } = input;
    const target = { path: safePath(path), artboard, stateMachine, animation, time, ...(result._meta?.[PREVIEW_META] as object | undefined) };
    return { ...result, _meta: { ...result._meta, [PREVIEW_META]: target } };
  };
}

type ToolResult = {
  content: Array<
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
    | { type: "resource"; resource: { uri: string; mimeType: string; blob: string } }
  >;
  structuredContent?: Record<string, unknown>;
  _meta?: Record<string, unknown>;
  isError?: boolean;
};

/** JSONを返すツール用。本文のJSONと同じものを構造化出力にも載せる */
function jsonResult(body: object, indent?: number): ToolResult {
  const text = JSON.stringify(body, null, indent);
  return { content: [{ type: "text", text }], structuredContent: JSON.parse(text) };
}

// 項目を増やしても古いクライアントの検証で落ちないよう、書いていない項目も許す。
// 深い階層は書かない（ツール定義は毎回モデルの文脈に載る）
const output = (shape: z.ZodRawShape) => z.object(shape).passthrough();
const list = () => z.array(z.any());
const record = () => z.object({}).passthrough();

function err(message: string): ToolResult {
  // page.evaluate のプレフィックスとスタックトレースを除去して本質だけ返す
  const clean = message
    .replace(/^page\.evaluate:\s*/i, "")
    .replace(/^Error:\s*/, "")
    .split("\n    at ")[0]
    .trim();
  return { content: [{ type: "text", text: `Error: ${clean}` }], isError: true };
}

function loadRiv(path: string): { bytes: Buffer; abs: string } {
  const abs = safePath(path);
  if (!existsSync(abs)) throw new Error(`File not found: ${abs}. Check the path (relative paths resolve against the working directory), or use riv_list to find .riv files in a folder.`);
  const bytes = readFileSync(abs);
  if (bytes.length < 4 || bytes.toString("latin1", 0, 4) !== "RIVE") {
    throw new Error(`Not a .riv file (missing RIVE fingerprint): ${abs}. This is not a Rive binary; export a .riv from the Rive editor or generate one with riv_create.`);
  }
  return { bytes, abs };
}

// .riv ヘッダ: "RIVE" + varuint(major) + varuint(minor) + varuint(fileId)
function readHeader(bytes: Buffer): { major: number; minor: number } | null {
  if (bytes.length < 6 || bytes.toString("latin1", 0, 4) !== "RIVE") return null;
  let pos = 4;
  const varuint = () => {
    let result = 0;
    let shift = 0;
    while (pos < bytes.length) {
      const b = bytes[pos++];
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return result;
      shift += 7;
    }
    return result;
  };
  const major = varuint();
  const minor = varuint();
  return { major, minor };
}

function wrap<A extends unknown[]>(fn: (...args: A) => Promise<ToolResult>) {
  return async (...args: A): Promise<ToolResult> => {
    try {
      return await fn(...args);
    } catch (e) {
      return err(e instanceof Error ? e.message : String(e));
    }
  };
}

// .riv を受け取る引数名。名前が .riv で終わるアートボード等を拾わないよう、値の形では決めない
const RIV_ARGS = ["path", "pathA", "pathB", "outPath", "out"];

// 描画系は、入力ファイルにプレビューで描けない機能があれば結果に一言添える（黙って違う絵を返さない）
function addPreviewNote(result: ToolResult, paths: string[]): ToolResult {
  const gaps = new Set<string>();
  for (const path of new Set(paths)) {
    try {
      for (const gap of previewGaps(readRiv(loadRiv(path).bytes, { tolerant: true }).objects)) gaps.add(gap);
    } catch {
      // 読めないファイルは本体のツールがエラーを返す
    }
  }
  if (gaps.size) {
    result.content.push({ type: "text", text: `Preview limitation (Canvas renderer): ${[...gaps].join("; ")}. Check these with a Rive Renderer runtime.` });
  }
  return result;
}

function wrapRender<A extends unknown[]>(fn: (...args: A) => Promise<ToolResult>) {
  const run = wrap(fn);
  return async (...args: A): Promise<ToolResult> => {
    const input = (args[0] ?? {}) as Record<string, unknown>;
    const paths = RIV_ARGS.map((k) => input[k])
      .filter((v): v is string => typeof v === "string" && v.toLowerCase().endsWith(".riv"));
    return addPreviewNote(await run(...args), paths);
  };
}

// z.tuple() emits draft-07 tuple "items" (an array of schemas), which some
// MCP clients' JSON-schema validators reject. A length-2 number array emits
// the equivalent single-schema form; the cast keeps the [number, number]
// inferred type so handlers stay unchanged. Factory form: reusing one zod
// instance across tools would make the converter emit a $ref, which those
// validators also reject.
const point2D = () => z.array(z.number()).length(2) as unknown as z.ZodType<[number, number]>;

// ---- riv_list ----------------------------------------------------------
registerTool(
  "riv_list",
  {
    title: "List .riv files",
    description: "Recursively find .riv files under a directory; report size and format version.",
    inputSchema: {
      dir: z.string().describe("Directory to search"),
    },
  },
  wrap(async ({ dir }: { dir: string }) => {
    const root = safePath(dir);
    if (!existsSync(root)) return err(`Directory not found: ${root}. Pass an existing folder (relative paths resolve against the working directory).`);
    const found: Array<{ path: string; sizeKB: number; format: string }> = [];
    const walk = (d: string, depth: number) => {
      if (depth > 6 || found.length >= 200) return;
      for (const entry of readdirSync(d, { withFileTypes: true })) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        if (entry.isSymbolicLink()) continue; // リンク先がルート外のことがある
        const p = join(d, entry.name);
        if (entry.isDirectory()) walk(p, depth + 1);
        else if (entry.name.toLowerCase().endsWith(".riv")) {
          const bytes = readFileSync(p);
          const h = readHeader(bytes);
          found.push({
            path: p,
            sizeKB: Math.round(statSync(p).size / 102.4) / 10,
            format: h ? `${h.major}.${h.minor}` : "invalid",
          });
        }
      }
    };
    walk(root, 0);
    return {
      content: [
        {
          type: "text",
          text: found.length
            ? JSON.stringify(found, null, 2)
            : `No .riv files found under ${root}`,
        },
      ],
    };
  })
);

// ---- riv_inspect -------------------------------------------------------
registerTool(
  "riv_inspect",
  {
    title: "Inspect a .riv file",
    description: "Inspect a .riv: artboards, animations, state machines/inputs, and data-binding (ViewModel) structure when present.",
    inputSchema: {
      path: z.string().describe(".riv path"),
    },
    outputSchema: output({ file: z.string(), formatVersion: z.string().nullable(), artboardCount: z.number(), artboards: list() }),
  },
  wrap(async ({ path }: { path: string }) => {
    const { bytes, abs } = loadRiv(path);
    const header = readHeader(bytes);
    const info = await host.inspect(bytes);
    // dataBinding (ViewModel等) はランタイムのinspect APIでは取れないので、バイナリ解析で補完する
    let dataBinding = null;
    try {
      const dump = readRiv(bytes, { tolerant: true });
      dataBinding = decodeDataBinding(dump);
    } catch {
      // 解析失敗時は黙って省略（riv_inspect本来の結果は返す）
    }
    return jsonResult({
      file: abs,
      formatVersion: header ? `${header.major}.${header.minor}` : null,
      ...info,
      ...(dataBinding ? { dataBinding } : {}),
    }, 2);
  })
);

// ---- riv_render_frame --------------------------------------------------
registerTool(
  "riv_render_frame",
  {
    title: "Render a single frame to PNG",
    description: "Render one frame of an animation/state machine to PNG (inline image + file).",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation name"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      time: z.number().optional().describe("Capture time, seconds (default 0)"),
      width: z.number().int().positive().max(4096).optional().describe("Width px (default artboard)"),
      height: z.number().int().positive().max(4096).optional().describe("Height px (default aspect)"),
      background: z.string().optional().describe("Background CSS color (default transparent)"),
      outPath: z.string().optional().describe("Output PNG (default alongside .riv)"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      time?: number;
      width?: number;
      height?: number;
      background?: string;
      outPath?: string;
    }) => {
      const { bytes, abs } = loadRiv(a.path);
      const result = await host.renderFrames(bytes, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        startTime: a.time ?? 0,
        frameCount: 1,
        width: a.width,
        height: a.height,
        background: a.background,
        format: "png",
      });
      const png = result.frames[0];
      const out = safePath(
        a.outPath ??
          join(dirname(abs), `${basename(abs, extname(abs))}.frame.png`)
      );
      writeFileSync(out, Buffer.from(png, "base64"));
      return {
        content: [
          {
            type: "text",
            text: `Rendered ${result.width}x${result.height} frame at t=${a.time ?? 0}s -> ${out}`,
          },
          { type: "image", data: png, mimeType: "image/png" },
        ],
      };
    }
  )
);

// ---- riv_render_gif ----------------------------------------------------
registerTool(
  "riv_render_gif",
  {
    title: "Render an animation to GIF",
    description: "Render an animation/state machine to an animated GIF preview file.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation (default first)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      duration: z.number().positive().max(30).optional().describe("Duration seconds (default 2)"),
      fps: z.number().int().positive().max(60).optional().describe("FPS (default 20)"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default 480)"),
      background: z.string().optional().describe("Background (default white; GIF has no alpha)"),
      outPath: z.string().optional().describe("Output GIF (default alongside .riv)"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      duration?: number;
      fps?: number;
      width?: number;
      background?: string;
      outPath?: string;
    }) => {
      const { bytes, abs } = loadRiv(a.path);
      const fps = a.fps ?? 20;
      const duration = a.duration ?? 2;
      const frameCount = Math.min(Math.round(fps * duration), 600);
      const result = await host.renderFrames(bytes, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        startTime: 0,
        frameCount,
        fps,
        width: a.width ?? 480,
        background: a.background ?? "#ffffff",
        format: "rgba",
      });
      const gif = encodeGif(
        result.frames.map((f) => Buffer.from(f, "base64")),
        result.width,
        result.height,
        fps
      );
      const out = safePath(
        a.outPath ?? join(dirname(abs), `${basename(abs, extname(abs))}.preview.gif`)
      );
      writeFileSync(out, gif);
      return {
        content: [
          {
            type: "text",
            text:
              `Rendered ${frameCount} frames (${result.width}x${result.height}, ${fps}fps, ${duration}s) -> ${out}` +
              ` (${Math.round(gif.length / 1024)} KB)` +
              (result.states.length
                ? `\nState changes: ${JSON.stringify(result.states)}`
                : ""),
          },
        ],
      };
    }
  )
);

// ---- riv_render_apng ---------------------------------------------------
registerTool(
  "riv_render_apng",
  {
    title: "Render an animation to APNG",
    description: "Render an animation/state machine to APNG (alpha transparency; animates in GitHub READMEs).",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation (default first)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      duration: z.number().positive().max(30).optional().describe("Duration seconds (default 2)"),
      fps: z.number().int().positive().max(60).optional().describe("FPS (default 20)"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default 480)"),
      height: z.number().int().positive().max(2048).optional().describe("Height px (default aspect)"),
      transparent: z.boolean().optional().describe("Keep alpha (default true); false uses background"),
      background: z.string().optional().describe("Background if transparent=false (default #ffffff)"),
      loops: z.number().int().min(0).optional().describe("Loops (0=infinite, default)"),
      out: z.string().optional().describe("Output path, .apng or .png (default <name>.apng alongside the .riv)"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      duration?: number;
      fps?: number;
      width?: number;
      height?: number;
      transparent?: boolean;
      background?: string;
      loops?: number;
      out?: string;
    }) => {
      const { bytes, abs } = loadRiv(a.path);
      const fps = a.fps ?? 20;
      const duration = a.duration ?? 2;
      const frameCount = Math.min(Math.round(fps * duration), 600);
      const transparent = a.transparent ?? true;
      const result = await host.renderFrames(bytes, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        startTime: 0,
        frameCount,
        fps,
        width: a.width ?? 480,
        height: a.height,
        background: transparent ? undefined : a.background ?? "#ffffff",
        format: "png",
      });
      const apng = encodeApng(
        result.frames.map((f) => new Uint8Array(Buffer.from(f, "base64"))),
        { delayMs: Math.round(1000 / fps), loops: a.loops ?? 0 }
      );
      const out = safePath(
        a.out ?? join(dirname(abs), `${basename(abs, extname(abs))}.apng`)
      );
      writeFileSync(out, apng);
      return {
        content: [
          {
            type: "text",
            text:
              `Rendered ${frameCount} frames (${result.width}x${result.height}, ${fps}fps, ${duration}s, ` +
              `${transparent ? "transparent" : `background ${a.background ?? "#ffffff"}`}) -> ${out}` +
              ` (${Math.round(apng.length / 1024)} KB)` +
              (result.states.length ? `\nState changes: ${JSON.stringify(result.states)}` : ""),
          },
        ],
      };
    }
  )
);

// ---- riv_play_state_machine -------------------------------------------
const stepSchema = z.object({
  input: z.string().optional().describe("Input name to set/fire before advancing"),
  value: z.union([z.number(), z.boolean()]).optional().describe("Value for number/boolean inputs"),
  advance: z.number().min(0).max(30).optional().describe("Seconds to advance (default 0)"),
  capture: z.boolean().optional().describe("Capture a PNG frame after this step"),
});

registerTool(
  "riv_play_state_machine",
  {
    title: "Interactively drive a state machine",
    description: "Drive a state machine: set/fire inputs, advance time, report state transitions, optionally capture frames.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      stateMachine: z.string().optional().describe("State machine name (default first)"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      steps: z.array(stepSchema).max(50).describe("Sequence of interaction steps"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default 480)"),
      background: z.string().optional().describe("Background CSS color (default transparent)"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      stateMachine?: string;
      artboard?: string;
      steps: Array<{ input?: string; value?: number | boolean; advance?: number; capture?: boolean }>;
      width?: number;
      background?: string;
    }) => {
      const { bytes } = loadRiv(a.path);
      // stateMachine 未指定時はページ側で先頭SMを使う
      const info = a.stateMachine
        ? null
        : await host.inspect(bytes);
      const smName =
        a.stateMachine ??
        info?.artboards.find((ab) => ab.stateMachines.length > 0)?.stateMachines[0]?.name;
      if (!smName) return err("No state machine found in this file");
      const result = await host.playStateMachine(bytes, {
        artboard: a.artboard,
        stateMachine: smName,
        steps: a.steps,
        width: a.width ?? 480,
        background: a.background,
      });
      const content: ToolResult["content"] = [
        {
          type: "text",
          text: JSON.stringify({ stateMachine: smName, report: slimPlayReport(result.report, playedStateMachine(bytes, a.artboard, smName)) }),
        },
      ];
      for (const frame of result.frames) {
        content.push({ type: "image", data: frame, mimeType: "image/png" });
      }
      return { content };
    }
  )
);

function playedStateMachine(bytes: Buffer, artboard: string | undefined, name: string) {
  const artboards = loadScene(bytes);
  const ab = artboards.find((a) => a.name === artboard) ?? artboards[0];
  return ab?.stateMachines.find((s) => s.name === name);
}

// ---- riv_generate_code -------------------------------------------------
registerTool(
  "riv_generate_code",
  {
    title: "Generate integration code",
    description: "Generate integration code (React/JS/Vue/Svelte/Flutter/SwiftUI/Kotlin/React Native) using the file's real artboard/state-machine/input names.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      framework: z.enum(["react", "js", "vue", "svelte", "flutter", "swiftui", "kotlin", "react-native"]).describe("Target framework"),
      worker: z.boolean().optional().describe("framework js only: draw in a Web Worker with OffscreenCanvas so heavy artwork does not block the page. Returns main.js and rive-worker.js"),
    },
  },
  wrap(async ({ path, framework, worker }: { path: string; framework: Framework | "swiftui" | "kotlin" | "react-native"; worker?: boolean }) => {
    const { bytes, abs } = loadRiv(path);
    if (framework === "swiftui" || framework === "kotlin" || framework === "react-native") {
      const contract = buildContract(bytes, basename(abs));
      const lang = framework === "kotlin" ? "kotlin-compose" : framework;
      return { content: [{ type: "text", text: generateContractCode(contract, lang) }] };
    }
    const info = await host.inspect(bytes);
    const code = generateCode(framework, basename(abs), info, { worker });
    return { content: [{ type: "text", text: code }] };
  })
);

// ---- riv_dump ----------------------------------------------------------
registerTool(
  "riv_dump",
  {
    title: "Dump .riv binary structure",
    description: "Low-level binary dump of a .riv: objects, typeKeys, properties, hierarchy. Use to find indices for riv_edit.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      full: z.boolean().optional().describe("Return every object (default summary + first 50)"),
    },
    outputSchema: output({ version: z.string(), objectCount: z.number(), typeCounts: record(), parseError: z.any(), objects: list() }),
  },
  wrap(async ({ path, full }: { path: string; full?: boolean }) => {
    const { bytes } = loadRiv(path);
    const dump = readRiv(bytes, { tolerant: true });
    const counts: Record<string, number> = {};
    for (const o of dump.objects) counts[o.typeName] = (counts[o.typeName] ?? 0) + 1;
    const body = {
      version: `${dump.major}.${dump.minor}`,
      objectCount: dump.objects.length,
      typeCounts: counts,
      parseError: dump.error ?? null,
      objects: full ? dump.objects : dump.objects.slice(0, 50),
    };
    return jsonResult(body, 1);
  })
);

// ---- riv_preflight ------------------------------------------------------
registerTool(
  "riv_preflight",
  {
    title: "Check .riv runtime compatibility",
    description: "Check which runtimes (web/iOS/Android/Flutter/Unity/React Native) can run a .riv; unknown where undocumented.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      targets: z.array(z.string()).optional().describe("Target runtimes (default all supported target names)"),
      versions: z.record(z.string(), z.string()).optional().describe("Target runtime versions as numeric dotted strings"),
      strict: z.boolean().optional().describe("Count unverified compatibility as a warning (default false)"),
    },
    outputSchema: output({ file: record(), features: list(), targets: list(), summary: record(), runtimeCheck: record() }),
  },
  wrap(async ({ path, targets, versions, strict }: { path: string; targets?: string[]; versions?: Record<string, string>; strict?: boolean }) => {
    try {
      const requested = preflightTargets(targets);
      const validatedVersions = preflightVersions(versions, requested);
      const { bytes } = loadRiv(path);
      const report = await preflightRiv(bytes, requested, strict ?? false, (input) => host.inspect(input), validatedVersions);
      return jsonResult(report, 2);
    } catch (e) {
      return {
        isError: true,
        content: [{
          type: "text",
          text: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }),
        }],
      };
    }
  })
);

// ---- riv_perf ------------------------------------------------------------
registerTool(
  "riv_perf",
  {
    title: "Measure runtime cost of a .riv",
    description: "Measure playback performance in headless Chromium: fps, JS time/frame, draw calls, per-frame rebuilt shapes. Estimates only.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional(),
      stateMachine: z.string().optional().describe("Default: the artboard's first state machine"),
      animation: z.string().optional().describe("Measure a single animation instead of a state machine"),
      width: z.number().int().positive().max(3840).optional().describe("Canvas width (default artboard width)"),
      height: z.number().int().positive().max(2160).optional(),
      seconds: z.number().min(1).max(15).optional().describe("Measurement length (default 3)"),
      top: z.number().int().min(1).max(20).optional().describe("How many shapes to list (default 5)"),
    },
    outputSchema: output({  }),
  },
  wrap(async ({ path, ...opts }: { path: string } & PerfOptions) => {
    const { bytes } = loadRiv(path);
    const report = await measurePerf(host, bytes, opts);
    return jsonResult(report);
  })
);

// ---- riv_lint ------------------------------------------------------------
registerTool(
  "riv_lint",
  {
    title: "Diagnose a .riv file for structural problems",
    description: "Static diagnostics: broken references, unreachable states, unused inputs, oversized assets, motion-quality issues.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      all: z.boolean().optional().describe("Return every finding. Default: one entry per rule with a count, a representative message and sample target names"),
    },
    outputSchema: output({ errorCount: z.number(), warningCount: z.number(), infoCount: z.number(), findings: list() }),
  },
  wrap(async ({ path, all }: { path: string; all?: boolean }) => {
    const { bytes } = loadRiv(path);
    const findings = lintRiv(bytes);
    const summary = {
      errorCount: findings.filter((f) => f.severity === "error").length,
      warningCount: findings.filter((f) => f.severity === "warning").length,
      infoCount: findings.filter((f) => f.severity === "info").length,
      findings: all ? findings : groupFindings(findings),
    };
    return jsonResult(summary);
  })
);


// ---- riv_verify ----------------------------------------------------------
registerTool(
  "riv_verify",
  {
    title: "Verify a .riv state machine",
    description: "Verify a .riv: explore state-machine input combinations (bounded, seeded), record reached states, save representative frames and an HTML/JSON report. Detects unreachable/dead-end states, unconditional self-transitions, non-finite values, flicker and perf-budget overruns.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default: first with a state machine)"),
      stateMachine: z.string().optional().describe("State machine name (default first)"),
      seed: z.number().int().optional().describe("Exploration seed (default 1); same seed, same plan"),
      maxCases: z.number().int().min(1).max(512).optional().describe("Max input combinations to execute (default 64)"),
      outDir: z.string().optional().describe("Report directory (default <name>.verify next to the .riv)"),
      strict: z.boolean().optional().describe("Fail on warnings too (default false)"),
      requireDynamic: z.boolean().optional().describe("Fail if dynamic exploration cannot run, e.g. no browser (default false)"),
      minFps: z.number().positive().optional().describe("Performance budget: minimum fps (measured on this machine)"),
      maxJsMsPerFrame: z.number().positive().optional().describe("Performance budget: maximum JS ms per frame"),
    },
    outputSchema: output({ pass: z.boolean(), findings: list(), summary: record(), dynamic: record(), outputs: z.any() }),
  },
  wrapRender(async (a: {
    path: string; artboard?: string; stateMachine?: string; seed?: number; maxCases?: number;
    outDir?: string; strict?: boolean; requireDynamic?: boolean; minFps?: number; maxJsMsPerFrame?: number;
  }) => {
    const { bytes, abs } = loadRiv(a.path);
    const report = await verifyRiv(host, bytes, abs, {
      artboard: a.artboard,
      stateMachine: a.stateMachine,
      seed: a.seed,
      maxCases: a.maxCases,
      outDir: safePath(a.outDir ?? defaultVerifyOutDir(abs)),
      strict: a.strict,
      requireDynamic: a.requireDynamic,
      perfBudget: a.minFps !== undefined || a.maxJsMsPerFrame !== undefined
        ? { minFps: a.minFps, maxJsMsPerFrame: a.maxJsMsPerFrame }
        : undefined,
    });
    return { ...jsonResult(report, 2), isError: !report.pass };
  })
);

// ---- riv_contract --------------------------------------------------------
registerTool(
  "riv_contract",
  {
    title: "Generate typed contract from a .riv",
    description: "Generate typed contract code (TypeScript/Swift/Kotlin/Dart types, SwiftUI/Kotlin/React Native snippets) from ViewModel and state-machine input definitions. Optionally write the contract JSON and diff it against a baseline contract to detect breaking changes.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      language: z.enum(["typescript", "swift", "kotlin", "dart", "swiftui", "kotlin-compose", "react-native", "all"]).optional().describe("Output language (default typescript; all = the four type languages)"),
      outPath: z.string().optional().describe("Write the contract JSON to this path (commit it and diff future versions against it)"),
      baselinePath: z.string().optional().describe("Baseline contract JSON to diff against; breaking changes make the result an error"),
    },
    outputSchema: output({ contract: record(), diff: record().optional(), code: z.string() }),
  },
  wrap(async (a: { path: string; language?: ContractLanguage | "all"; outPath?: string; baselinePath?: string }) => {
    const { bytes, abs } = loadRiv(a.path);
    const contract = buildContract(bytes, basename(abs));
    if (a.outPath) writeFileSync(safePath(a.outPath), JSON.stringify(contract, null, 2) + "\n");
    const langs: ContractLanguage[] = a.language === "all"
      ? ["typescript", "swift", "kotlin", "dart"]
      : [a.language ?? "typescript"];
    const code = langs.map((l) => generateContractCode(contract, l)).join("\n");
    let diff = null;
    if (a.baselinePath) {
      diff = diffContracts(parseContract(readFileSync(safePath(a.baselinePath), "utf8")), contract);
    }
    const body = { contract, ...(diff ? { diff } : {}), code };
    return { ...jsonResult(body, 2), isError: diff?.breaking ?? false };
  })
);

// ---- riv_repair ----------------------------------------------------------
registerTool(
  "riv_repair",
  {
    title: "Repair safe .riv lint findings",
    description: "Safely repair lint findings one change at a time; skip any change that alters rendering. dryRun never writes.",
    inputSchema: {
      path: z.string().describe("Source .riv path"),
      out: z.string().optional().describe("Output path (default <name>.repaired.riv next to the source; the source is never overwritten)"),
      dryRun: z.boolean().optional().describe("Inspect and validate without writing (default false)"),
      fixes: z.array(z.enum(["unused-input", "dead-easing", "broken-reference", "unused-interpolator"])).optional()
        .describe("Selected fix types (default all supported types)"),
    },
  },
  wrapRender(async ({ path, out, dryRun, fixes }: {
    path: string;
    out?: string;
    dryRun?: boolean;
    fixes?: RepairFix[];
  }) => {
    const { bytes, abs } = loadRiv(path);
    const original = Buffer.from(bytes);
    const planned = repairRiv(original, fixes);
    let current = original;
    const applied: Array<{ fix: RepairFix; count: number; detail: string }> = [];
    const skipped = [...planned.report.skipped];
    const removedPositions: number[] = [];
    const priority: RepairFix[] = ["broken-reference", "dead-easing", "unused-input", "unused-interpolator"];
    const candidates = [...planned.candidates].sort((a, b) =>
      priority.indexOf(a.rule) - priority.indexOf(b.rule) || b.objectIndex - a.objectIndex);

    const compare = async (firstBytes: Buffer, nextBytes: Buffer): Promise<{
      frames: number;
      maxDiffPixels: number;
      identical: boolean;
      reason?: string;
    }> => {
      const beforeInfo = await host.inspect(firstBytes);
      const afterInfo = await host.inspect(nextBytes);
      if (beforeInfo.artboardCount !== afterInfo.artboardCount) {
        return { frames: 0, maxDiffPixels: 0, identical: false, reason: "artboard count changed" };
      }
      let frames = 0;
      let maxDiffPixels = 0;
      for (let index = 0; index < beforeInfo.artboards.length; index++) {
        const before = beforeInfo.artboards[index];
        const after = afterInfo.artboards[index];
        if (!after || before.name !== after.name ||
            before.animations.map((a) => a.name).join("\u0000") !== after.animations.map((a) => a.name).join("\u0000") ||
            before.stateMachines.map((s) => s.name).join("\u0000") !== after.stateMachines.map((s) => s.name).join("\u0000")) {
          return { frames, maxDiffPixels, identical: false, reason: "scene structure changed" };
        }
        const scenes: Array<Record<string, unknown>> = [{ artboard: before.name }];
        for (const anim of before.animations) scenes.push({ artboard: before.name, animation: anim.name });
        for (const sm of before.stateMachines) scenes.push({ artboard: before.name, stateMachine: sm.name });
        for (const scene of scenes) {
          for (const startTime of [0, 0.25, 0.75]) {
            const opts = { ...scene, width: 160, height: 160, format: "rgba", frameCount: 2, fps: 60, startTime };
            const [first, second] = await Promise.all([
              host.renderFrames(firstBytes, opts),
              host.renderFrames(nextBytes, opts),
            ]);
            if (first.width !== second.width || first.height !== second.height ||
                first.frames.length !== second.frames.length ||
                JSON.stringify(first.states) !== JSON.stringify(second.states)) {
              return { frames, maxDiffPixels, identical: false, reason: "rendered state or dimensions changed" };
            }
            for (let n = 0; n < first.frames.length; n++) {
              const a = Buffer.from(first.frames[n], "base64");
              const b = Buffer.from(second.frames[n], "base64");
              if (a.length !== b.length || a.length !== first.width * first.height * 4) {
                return { frames, maxDiffPixels, identical: false, reason: "RGBA frame dimensions changed" };
              }
              let diffPixels = 0;
              for (let pixel = 0; pixel < a.length; pixel += 4) {
                if (a[pixel] !== b[pixel] || a[pixel + 1] !== b[pixel + 1] ||
                    a[pixel + 2] !== b[pixel + 2] || a[pixel + 3] !== b[pixel + 3]) {
                  diffPixels++;
                }
              }
              maxDiffPixels = Math.max(maxDiffPixels, diffPixels);
              frames++;
            }
          }
        }
      }
      return { frames, maxDiffPixels, identical: maxDiffPixels === 0,
        ...(maxDiffPixels > 0 ? { reason: "rendered pixels changed" } : {}) };
    };

    for (const action of candidates) {
      const currentIndex = action.objectIndex -
        removedPositions.filter((position) => position < action.objectIndex).length;
      let trial: ReturnType<typeof repairRiv>;
      try {
        trial = repairRiv(current, [action.rule], { rule: action.rule, objectIndex: currentIndex });
      } catch (error) {
        skipped.push({ rule: action.rule, reason: "Object #" + action.objectIndex +
          ": repair validation failed: " + (error instanceof Error ? error.message : String(error)) });
        continue;
      }
      if (trial.candidates.length !== 1) {
        skipped.push({ rule: action.rule, reason: "Object #" + action.objectIndex +
          ": candidate is no longer eligible for safe repair" });
        continue;
      }
      if (planned.report.before.byRule["infinite-loop-risk"]) {
        skipped.push({ rule: action.rule, reason: "Object #" + action.objectIndex +
          ": cannot validate rendering with an unconditional state-machine loop" });
        continue;
      }
      let visual: Awaited<ReturnType<typeof compare>>;
      try {
        visual = await compare(current, Buffer.from(trial.bytes));
      } catch (error) {
        skipped.push({ rule: action.rule, reason: "Object #" + action.objectIndex +
          ": rendering could not be verified: " + (error instanceof Error ? error.message : String(error)) });
        continue;
      }
      if (!visual.identical) {
        skipped.push({ rule: action.rule, reason: "Object #" + action.objectIndex + ": " +
          (action.rule === "broken-reference" ? "removal changes rendered output" : "repair changes rendered output") +
          " (" + (visual.reason ?? "pixel mismatch") + ", maxDiffPixels=" + visual.maxDiffPixels +
          ", frames=" + visual.frames + ")" });
        continue;
      }
      current = Buffer.from(trial.bytes);
      applied.push({ fix: action.rule, count: 1, detail: "Object #" + action.objectIndex + ": " + action.detail });
      if (action.rule === "unused-input" || action.rule === "unused-interpolator") {
        removedPositions.push(action.objectIndex);
      }
    }

    let finalVisual = { frames: 0, maxDiffPixels: 0, identical: true };
    if (applied.length > 0) {
      finalVisual = await compare(original, current);
      if (!finalVisual.identical) throw new Error("Final repair changes rendered output; no file was written");
    }
    const after = repairRiv(current, []);
    const report = {
      applied,
      skipped,
      before: planned.report.before,
      after: after.report.before,
      bytes: { before: original.length, after: current.length },
      visual: finalVisual,
    };
    if (!dryRun) writeFileSync(safePath(out ?? join(dirname(abs), `${basename(abs, extname(abs))}.repaired.riv`)), current);
    return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
  })
);

// ---- riv_design_tokens -------------------------------------------------
registerTool(
  "riv_design_tokens",
  {
    title: "Generate a design-token set (palette / motion / layout)",
    description: "Generate design tokens first: OKLCH palette with WCAG contrast, gradients, motion durations/easings, spacing/type scales. Deterministic from seed color + mood.",
    inputSchema: {
      seed: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe("Brand/seed color #RRGGBB (optional; mood default hue otherwise)"),
      mood: z.enum(["calm", "playful", "elegant", "tech", "warm", "natural"]).optional().describe("Sets the default hue when seed is absent (default calm)"),
      scheme: z.enum(["dark", "light"]).optional().describe("Default dark"),
    },
  },
  wrap(async ({ seed, mood, scheme }: { seed?: string; mood?: Mood; scheme?: "dark" | "light" }) => {
    const tokens = generateTokens({ seed, mood, scheme });
    return { content: [{ type: "text", text: JSON.stringify(tokens, null, 1) }] };
  })
);

// ---- riv_critique ------------------------------------------------------
registerTool(
  "riv_critique",
  {
    title: "Critique a .riv: filmstrip + onion skin + motion vectors + metrics + checklist",
    description: "One-call motion review bundle: filmstrip, onion-skin overlay, motion report, metrics, lint findings, 7-axis scoring checklist.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation to sample (default first)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      frames: z.number().int().min(2).max(10).optional().describe("Frames to sample across the duration (default 6)"),
      width: z.number().int().min(120).max(480).optional().describe("Width of each filmstrip cell (default 200 — keep small, it saves tokens)"),
      individualFrames: z.boolean().optional().describe("Also return each sampled frame as a separate full-size image (default false)"),
    },
  },
  wrapRender(
    async (a: { path: string; artboard?: string; animation?: string; stateMachine?: string; frames?: number; width?: number; individualFrames?: boolean }) => {
      const { bytes } = loadRiv(a.path);
      const buf = Buffer.from(bytes);
      const metrics = computeMetrics(bytes);
      const info = await host.inspect(buf);
      const ab = (a.artboard && info.artboards.find((x) => x.name === a.artboard)) || info.artboards[0];
      const anim = a.animation ? ab?.animations.find((x) => x.name === a.animation) : ab?.animations[0];
      const durationSec = anim?.durationSeconds ?? 2;
      const n = a.frames ?? 6;
      const fps = durationSec > 0 ? Math.max(0.2, (n - 1) / durationSec) : 1;
      const r = await host.renderFrames(buf, {
        artboard: a.artboard,
        animation: a.stateMachine ? undefined : anim?.name,
        stateMachine: a.stateMachine,
        startTime: 0,
        frameCount: n,
        fps,
        width: a.width ?? 200,
        format: "rgba",
      });
      const rgbaFrames = r.frames.map((f) => new Uint8Array(Buffer.from(f, "base64")));
      const strip = composeFilmstrip(rgbaFrames, r.width, r.height);
      const onion = composeOnionSkin(rgbaFrames, r.width, r.height);
      const stripPng = Buffer.from(encodePng(strip.rgba, strip.width, strip.height)).toString("base64");
      const onionPng = Buffer.from(encodePng(onion.rgba, onion.width, onion.height)).toString("base64");
      const times = Array.from({ length: n }, (_, i) => Math.round((i / fps) * 100) / 100);
      return {
        content: [
          {
            type: "text",
            text:
              `Sampled ${a.stateMachine ? `state machine "${a.stateMachine}"` : `animation "${anim?.name ?? "?"}"`} at t=[${times.join(", ")}]s (cells ${r.width}x${r.height}). ` +
              `Image 1 = filmstrip (time flows left→right), image 2 = onion skin (motion trails).\n` +
              `${motionReport(bytes)}\n` +
              `METRICS ${JSON.stringify(summarizeMetrics(metrics))}\n\n${CRITIQUE_CHECKLIST}`,
          },
          { type: "image" as const, data: stripPng, mimeType: "image/png" },
          { type: "image" as const, data: onionPng, mimeType: "image/png" },
          ...(a.individualFrames
            ? rgbaFrames.map((f) => ({
                type: "image" as const,
                data: Buffer.from(encodePng(f, r.width, r.height)).toString("base64"),
                mimeType: "image/png",
              }))
            : []),
        ],
        // フィルムストリップのコマを押したとき、その時刻へ移るため
        _meta: { [PREVIEW_META]: { times, ...(a.stateMachine ? {} : { animation: anim?.name }) } },
      };
    }
  )
);

// ---- riv_import_svg ----------------------------------------------------
// SVG→シーン断片。プレビュー用の一時rivも組んで画像を返す
async function svgToSpecFile(svgText: string, outSpec: string, idPrefix?: string) {
  const res = importSvg(svgText, { idPrefix });
  const specPath = safePath(outSpec);
  writeFileSync(specPath, JSON.stringify({ sourceWidth: res.width, sourceHeight: res.height, shapes: res.shapes }, null, 0));
  const previewScene: SceneSpec = {
    artboard: { name: "SvgPreview", width: Math.max(64, res.width), height: Math.max(64, res.height) },
    shapes: res.shapes,
  };
  const { bytes } = createRiv(previewScene);
  const r = await host.renderFrames(Buffer.from(bytes), { frameCount: 1, width: Math.min(480, Math.max(160, Math.round(res.width))), format: "png" });
  const totalPoints = res.shapes.reduce((n, s) => n + (s.subpaths?.reduce((m, sp) => m + sp.points.length, 0) ?? 0), 0);
  return {
    text:
      `Imported ${res.shapes.length} shapes (${totalPoints} bezier vertices) from ${res.width}x${res.height} SVG -> ${specPath}\n` +
      `shape ids: ${res.shapes.map((s) => s.id).join(", ")}\n` +
      (res.warnings.length ? `warnings: ${res.warnings.join("; ")}\n` : "") +
      `Use in riv_create via "imports":[{"spec":"${specPath}","x":...,"y":...,"scale":...}] — then animate the wrapper group or individual shape ids.`,
    image: r.frames[0],
  };
}

registerTool(
  "riv_import_svg",
  {
    title: "Import an SVG as Rive vector shapes",
    description: "Import SVG (Figma/Illustrator/icons) as true Rive bezier shapes; output plugs into riv_create via imports.",
    inputSchema: {
      svgPath: z.string().optional().describe("Path to the .svg file"),
      svg: z.string().optional().describe("Inline SVG markup (alternative to svgPath)"),
      outSpec: z.string().describe("Output scene-fragment JSON path (e.g. logo.scene.json)"),
      idPrefix: z.string().optional().describe("Prefix for generated shape ids (avoid collisions)"),
    },
  },
  wrap(async ({ svgPath, svg, outSpec, idPrefix }: { svgPath?: string; svg?: string; outSpec: string; idPrefix?: string }) => {
    const text = svg ?? (svgPath ? readFileSync(safePath(svgPath), "utf8") : null);
    if (!text) return err("Provide svgPath or svg");
    const out = await svgToSpecFile(text, outSpec, idPrefix);
    return { content: [{ type: "text", text: out.text }, { type: "image", data: out.image, mimeType: "image/png" }] };
  })
);

// ---- riv_from_gif ------------------------------------------------------
registerTool(
  "riv_from_gif",
  {
    title: "Turn a GIF into an interactive Rive file",
    description: "Turn an animated GIF into an editable, interactive .riv: vector pieces with keyframes, an idle loop, tap/look/pull-apart inputs and recolorable ViewModel colors. Compares the result with the GIF frame by frame and refuses artwork it cannot reproduce. Best for flat, cartoon-style animation, not footage. A plain background becomes transparent. Can take up to a minute.",
    inputSchema: {
      path: z.string().describe("Path to the .gif"),
      outPath: z.string().describe("Output .riv path"),
      outSpec: z.string().optional().describe("Also write the editable scene spec (.json) for riv_create"),
      idleStart: z.number().min(0).optional().describe("Start of the part to loop while idle, in seconds (default: the calmest part)"),
      idleEnd: z.number().min(0).optional().describe("End of that part"),
      force: z.boolean().optional().describe("Write the result even if it does not match the GIF well"),
      overwrite: z.boolean().optional().describe("Replace existing output files (default false)"),
    },
  },
  wrap(async (input: FromGifInput) => {
    const r = await rivFromGif(host, input);
    return { content: [{ type: "text", text: r.text }, { type: "image", data: r.image, mimeType: "image/png" }] };
  })
);

// ---- riv_asset_search --------------------------------------------------
registerTool(
  "riv_asset_search",
  {
    title: "Search/fetch professional vector icons (Iconify)",
    description: "Search Iconify's icon library (network) and import an icon as Rive shapes for riv_create.",
    inputSchema: {
      query: z.string().optional().describe("Search terms, e.g. 'rocket launch'"),
      limit: z.number().int().min(1).max(64).optional().describe("Max results (default 24)"),
      icon: z.string().optional().describe("Icon to fetch, e.g. 'solar:rocket-bold' (from a previous search)"),
      outSpec: z.string().optional().describe("Required with icon: output scene-fragment JSON path"),
      idPrefix: z.string().optional().describe("Prefix for generated shape ids; applies when fetching an icon (default the icon name with non-alphanumerics replaced, plus an underscore)"),
    },
  },
  wrap(async ({ query, limit, icon, outSpec, idPrefix }: { query?: string; limit?: number; icon?: string; outSpec?: string; idPrefix?: string }) => {
    const get = async (url: string): Promise<string> => {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch((e) => {
        throw new Error(`Iconify API unreachable (${e.message}) — this tool needs network access to api.iconify.design`);
      });
      if (!res.ok) throw new Error(`Iconify API ${res.status} for ${url}`);
      return res.text();
    };
    if (icon) {
      if (!outSpec) return err("outSpec is required when fetching an icon");
      const [prefix, name] = icon.split(":");
      if (!prefix || !name) return err("icon must be 'prefix:name' (e.g. 'solar:rocket-bold')");
      const svg = await get(`https://api.iconify.design/${prefix}/${name}.svg`);
      if (!svg.includes("<svg")) return err(`Icon '${icon}' not found. Run riv_asset_search with a query first, then pass one of the returned names as icon.`);
      const out = await svgToSpecFile(svg, outSpec, idPrefix ?? name.replace(/[^a-z0-9]/gi, "_") + "_");
      return { content: [{ type: "text", text: out.text }, { type: "image", data: out.image, mimeType: "image/png" }] };
    }
    if (!query) return err("Provide query (search) or icon (fetch)");
    const json = JSON.parse(await get(`https://api.iconify.design/search?query=${encodeURIComponent(query)}&limit=${limit ?? 24}`));
    const icons: string[] = json.icons ?? [];
    return {
      content: [{
        type: "text",
        text: icons.length
          ? `${icons.length} icons:\n${icons.join("\n")}\nFetch one with {icon:"<prefix:name>", outSpec:"..."}.`
          : `No icons found for '${query}'`,
      }],
    };
  })
);

// ---- riv_lottie_import ---------------------------------------------------
// Lottie(bodymovin) JSON → シーン断片。groups/shapes/animations を全て持つ
// (riv_import_svg のフラグメントより richer: LottieFilesの完成品はタイミング/振付/
// イージングそのものが素材なので、静止形状だけでなくアニメも一緒に持ち出す)
registerTool(
  "riv_lottie_import",
  {
    title: "Import a Lottie/bodymovin JSON as a Rive scene fragment (art + timing + easing)",
    description: "Convert Lottie JSON to a Rive scene fragment: shapes, keyframes with exact easing, morphs, gradients, trim paths. Unsupported parts are counted.",
    inputSchema: {
      path: z.string().optional().describe("Path to the Lottie .json file"),
      json: z.string().optional().describe("Inline Lottie JSON text (alternative to path)"),
      outSpec: z.string().describe("Output scene-fragment JSON path (e.g. anim.scene.json)"),
      idPrefix: z.string().optional().describe("Prefix for generated group/shape ids (avoid collisions)"),
    },
  },
  wrap(async ({ path, json, outSpec, idPrefix }: { path?: string; json?: string; outSpec: string; idPrefix?: string }) => {
    const text = json ?? (path ? readFileSync(safePath(path), "utf8") : null);
    if (!text) return err("Provide path or json");
    const res = importLottie(text, { idPrefix });
    const specPath = safePath(outSpec);
    writeFileSync(
      specPath,
      JSON.stringify(
        { sourceWidth: res.width, sourceHeight: res.height, fps: res.fps, durationFrames: res.durationFrames, groups: res.groups, shapes: res.shapes, animations: res.animations },
        null,
        0
      )
    );
    const previewScene: SceneSpec = {
      artboard: { name: "LottiePreview", width: Math.max(64, Math.round(res.width)), height: Math.max(64, Math.round(res.height)) },
      groups: res.groups,
      shapes: res.shapes,
      animations: res.animations,
    };
    const { bytes } = createRiv(previewScene);
    const animName = res.animations[0]?.name;
    const previewSeconds = animName ? Math.min(0.4, (res.durationFrames / res.fps) * 0.4) : 0;
    const r = await host.renderFrames(Buffer.from(bytes), {
      animation: animName,
      startTime: previewSeconds,
      frameCount: 1,
      width: Math.min(480, Math.max(160, Math.round(res.width))),
      format: "png",
    });
    const keyframeCount = res.animations.reduce((n, a) => n + a.tracks.reduce((m, t) => m + t.keyframes.length, 0), 0);
    const text2 =
      `Imported ${res.groups.length} groups, ${res.shapes.length} shapes, ${keyframeCount} keyframes ` +
      `(${res.fps}fps, ${res.durationFrames} frames) from Lottie -> ${specPath}\n` +
      `coverage: decompiled=${res.coverage.decompiled} skipped=${JSON.stringify(res.coverage.skipped)}\n` +
      (res.warnings.length ? `warnings (${res.warnings.length}): ${res.warnings.slice(0, 12).join("; ")}${res.warnings.length > 12 ? " …" : ""}\n` : "") +
      `Splice into riv_create: scene.groups = [...scene.groups, ...fragment.groups], scene.shapes = [...scene.shapes, ...fragment.shapes], ` +
      `scene.animations = [...scene.animations, ...fragment.animations] (fragment loaded from "${specPath}") — do NOT use "imports" for this fragment, it only merges shapes.`;
    return { content: [{ type: "text", text: text2 }, { type: "image", data: r.frames[0], mimeType: "image/png" }] };
  })
);

// ---- riv_export_lottie ------------------------------------------------
registerTool(
  "riv_export_lottie",
  {
    title: "Export a .riv animation to Lottie JSON",
    description: "Export one animation to Lottie JSON; lists lost/approximated features.",
    inputSchema: {
      path: z.string().describe("Path to a .riv file"),
      out: z.string().optional().describe("Output JSON path (default adjacent .lottie.json)"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation name (default first; all unsupported)"),
      fps: z.number().positive().optional().describe("Output FPS (default animation FPS)"),
    },
  },
  wrap(async ({
    path, out, artboard, animation, fps,
  }: {
    path: string;
    out?: string;
    artboard?: string;
    animation?: string;
    fps?: number;
  }) => {
    const { bytes, abs } = loadRiv(path);
    const result = exportLottie(bytes, { artboard, animation, fps });
    const outPath = safePath(out ?? (abs.replace(/\.riv$/i, "") + ".lottie.json"));
    writeFileSync(outPath, result.json, "utf8");
    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          out: outPath,
          bytes: Buffer.byteLength(result.json, "utf8"),
          layers: result.layers,
          supported: result.supported,
          lost: result.lost,
          approximated: result.approximated,
          verify: result.verify,
        }),
      }],
    };
  })
);

// ---- riv_decompile -----------------------------------------------------
registerTool(
  "riv_decompile",
  {
    title: "Decompile a .riv into an editable scene spec",
    description: "Decompile a .riv into an editable scene spec (paths, gradients, solos, trim paths, animation tracks). Unsupported types are counted.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      outSpec: z.string().optional().describe("Write the scene spec JSON here (default return summary only)"),
    },
  },
  wrap(async ({ path, outSpec }: { path: string; outSpec?: string }) => {
    const { bytes } = loadRiv(path);
    const { scene, coverage } = decompileRiv(bytes);
    let text = `decompiled ${coverage.decompiled} objects; skipped: ${JSON.stringify(coverage.skipped)}`;
    if (coverage.warnings.length) text += `\nwarnings: ${coverage.warnings.slice(0, 12).join("; ")}`;
    if (outSpec) {
      const p = safePath(outSpec);
      writeFileSync(p, JSON.stringify(scene, null, 1));
      text += `\nscene spec -> ${p}`;
    } else {
      const s = JSON.stringify(scene);
      text += s.length > 6000 ? `\n(spec is ${s.length} chars — pass outSpec to write it to a file)` : `\n${s}`;
    }
    return { content: [{ type: "text", text }] };
  })
);

// ---- riv_create --------------------------------------------------------
registerTool(
  "riv_create",
  {
    title: "Create a .riv file from a scene spec",
    description: "Build a .riv from a JSON scene spec (or scenePath), validate with the official runtime, return a preview. Scene: artboard, shapes/images/texts/groups, animations (tracks with keyframes/easing or motion presets), stateMachine (inputs/states/transitions/listeners), generators, imports from riv_import_svg. For non-trivial scenes, read the rive-design-guidelines prompt first; prefer riv_design_tokens + presets + imported art, then riv_critique.",
    inputSchema: {
      outPath: z.string().describe("Output .riv path"),
      scene: z.object({}).passthrough().optional().describe("Scene spec; or use scenePath. Optional layouts[]: Flex nodes {id,parent,width,height,widthMode,heightMode,direction,justifyContent,alignItems,gap,padding,margin,wrap,fillColor}"),
      scenePath: z.string().optional().describe("Scene spec JSON file (instead of scene)"),
      previewTime: z.number().optional().describe("Preview time seconds (default 0.4)"),
    },
  },
  wrapRender(
    async ({ outPath, scene, scenePath, previewTime }: { outPath: string; scene?: Record<string, unknown>; scenePath?: string; previewTime?: number }) => {
      let sceneObj = scene;
      if (!sceneObj) {
        if (!scenePath) throw new Error("riv_create needs either scene or scenePath");
        sceneObj = JSON.parse(readFileSync(safePath(scenePath), "utf8")) as Record<string, unknown>;
      }
      const spec = prepareScene(sceneObj);
      const { bytes, warnings } = createRiv(spec);
      const out = safePath(outPath);
      writeFileSync(out, bytes);
      // 公式ランタイムで検証 + プレビュー
      const buf = Buffer.from(bytes);
      const info = await host.inspect(buf);
      const anim = info.artboards[0]?.animations[0];
      const r = await host.renderFrames(buf, {
        animation: anim?.name,
        startTime: previewTime ?? 0.4,
        frameCount: 1,
        format: "png",
      });
      return {
        content: [
          {
            type: "text",
            text:
              `Created ${out} (${bytes.length} bytes) — validated with official Rive runtime.\n` +
              JSON.stringify(info, null, 1) +
              (warnings.length ? `\nWarnings: ${warnings.join("; ")}` : ""),
          },
          { type: "image", data: r.frames[0], mimeType: "image/png" },
        ],
      };
    }
  )
);

// 共有すると $ref になるため、使うたびに作る
const scopeSchema = (effect: string) => z.object({
  artboard: z.string().optional(),
  animations: z.array(z.string()).optional().describe("Animations (and the states playing them)"),
  time: z.array(z.number()).length(2).optional().describe("[from, to] seconds"),
  region: z.array(z.number()).length(4).optional().describe("[x, y, width, height] in artboard units"),
}).optional().describe(`Only this may change. ${effect}`);

// ---- riv_edit ----------------------------------------------------------
registerTool(
  "riv_edit",
  {
    title: "Edit an existing .riv file",
    description: "Losslessly edit a .riv: set properties, swap named text, delete subtrees (references remapped), add/replace/remove keyframes. Find targets with riv_dump. Returns a preview.",
    inputSchema: {
      path: z.string().describe("Source .riv path"),
      outPath: z.string().optional().describe("Output path (default overwrite source)"),
      edits: z.array(
        z.object({
          op: z.enum(["set", "setText", "delete", "setKeyframes"]).describe("set: properties; setText: text run; delete: object; setKeyframes: animation track"),
          index: z.number().int().optional().describe("Target by riv_dump global index"),
          name: z.string().optional().describe("Target by object name (setText: run name; setKeyframes: animated object name)"),
          type: z.string().optional().describe("Filter by typeName when targeting by name"),
          set: z.record(z.string(), z.unknown()).optional().describe("op=set: property name -> value (colors as #RRGGBB)"),
          text: z.string().optional().describe("op=setText: new text"),
          animation: z.string().optional().describe("op=setKeyframes: LinearAnimation name"),
          property: z.enum(["x", "y", "rotation", "scaleX", "scaleY", "opacity", "width", "height"]).optional()
            .describe("op=setKeyframes: animated property (rotation in degrees)"),
          keyframes: z.array(
            z.object({
              frame: z.number().int().min(0).describe("Frame number within the animation"),
              value: z.number().optional().describe("Value at this frame (required unless mode=remove)"),
              easing: z.enum(["hold", "linear", "ease", "ease-in", "ease-out", "ease-in-out", "ease-out-back", "ease-in-back", "smooth", "snap", "emphasized-decel", "emphasized-accel"]).optional().describe("Easing for the segment from this keyframe to the next (default linear; hold = step)"),
            })
          ).optional().describe("op=setKeyframes: keyframe list (value required unless mode=remove)"),
          mode: z.enum(["replace", "add", "remove"]).optional().describe("op=setKeyframes: default replace"),
        })
      ).min(1).describe("Edit operations, applied in order"),
      scope: scopeSchema("Everything else is rendered before/after; if any pixel differs, nothing is written and a diff image is returned"),
    },
  },
  wrapRender(async ({ path, outPath, edits, scope }: { path: string; outPath?: string; edits: EditOp[]; scope?: EditScope }) => {
    const { bytes, abs } = loadRiv(path);
    const result = editRiv(bytes, edits);
    let scopeText = "";
    if (scope) {
      const check = await compareScope(host, bytes, result.bytes, scope);
      scopeText = `\n${formatScope(check)}`;
      if (!check.pass) {
        return {
          isError: true,
          content: [
            { type: "text", text: `Not written.${scopeText}\nNarrow the edit, widen scope, or omit scope to accept the change.` },
            ...(check.diffImage ? [{ type: "image" as const, data: check.diffImage, mimeType: "image/png" }] : []),
          ],
        };
      }
    }
    const out = safePath(outPath ?? abs);
    writeFileSync(out, result.bytes);
    const r = await host.renderFrames(Buffer.from(result.bytes), { frameCount: 1, format: "png" });
    return {
      content: [
        { type: "text", text: `Edited -> ${out}\n${result.log.join("\n")}${scopeText}` },
        { type: "image", data: r.frames[0], mimeType: "image/png" },
      ],
    };
  })
);

// ---- riv_optimize --------------------------------------------------------
registerTool(
  "riv_optimize",
  {
    title: "Optimize a .riv file (lossless)",
    description: "Shrink a .riv without visual change: drop unreferenced items and redundant linear keyframes. dryRun reports the plan.",
    inputSchema: {
      path: z.string().describe("Source .riv path"),
      outPath: z.string().optional().describe("Output path (default overwrite source)"),
      removeUnreferenced: z.boolean().optional().describe("Remove unreferenced interpolators/events/empty tracks (default true)"),
      thinKeyframes: z.boolean().optional().describe("Douglas-Peucker thin redundant keyframes on linear-only runs (default true)"),
      limit: z.number().int().min(0).max(1000).optional().describe("Max entries listed in removed[] and thinned[] (default 10, largest reductions first). Totals are always reported"),
      tolerance: z.number().min(0).max(1).optional().describe("Thinning tolerance as a ratio of each track's own value range (default 0.01 = 1%, conservative)"),
      dryRun: z.boolean().optional().describe("Report the plan only; don't write anything (default false)"),
    },
  },
  wrapRender(
    async ({ path, outPath, removeUnreferenced, thinKeyframes, tolerance, dryRun, limit }: {
      path: string;
      outPath?: string;
      removeUnreferenced?: boolean;
      thinKeyframes?: boolean;
      tolerance?: number;
      dryRun?: boolean;
      limit?: number;
    }) => {
      const { bytes, abs } = loadRiv(path);
      const { bytes: outBytes, report: full } = optimizeRiv(bytes, { removeUnreferenced, thinKeyframes, tolerance, dryRun });
      const report = summarizeOptimize(full, limit ?? 10);
      if (dryRun) {
        return { content: [{ type: "text", text: JSON.stringify(report) }] };
      }
      const out = safePath(outPath ?? abs);
      writeFileSync(out, outBytes);
      const r = await host.renderFrames(Buffer.from(outBytes), { frameCount: 1, format: "png" });
      return {
        content: [
          { type: "text", text: `Optimized -> ${out}\n${JSON.stringify(report)}` },
          { type: "image", data: r.frames[0], mimeType: "image/png" },
        ],
      };
    }
  )
);

// ---- riv_slice_image ---------------------------------------------------
registerTool(
  "riv_slice_image",
  {
    title: "Slice a PNG into parts for rigging",
    description: "Cut named parts out of a PNG by polygon, for cutout rigging.",
    inputSchema: {
      pngPath: z.string().describe("Source PNG path"),
      outDir: z.string().describe("Directory to write part PNGs into"),
      regions: z
        .array(
          z.object({
            name: z.string().describe("Part name; the output file is <name>.png"),
            polygon: z.array(point2D()).min(3)
              .describe("Polygon vertices in source image pixel coords"),
            keepInBase: z.boolean().optional().describe("Don't erase this region from base.png"),
          })
        )
        .min(1)
        .describe("Polygon regions to cut out, one per part"),
    },
  },
  wrap(
    async ({ pngPath, outDir, regions }: {
      pngPath: string;
      outDir: string;
      regions: Array<{ name: string; polygon: Array<[number, number]>; keepInBase?: boolean }>;
    }) => {
      const src = safePath(pngPath);
      if (!existsSync(src)) return err(`PNG not found: ${src}. Check the path (relative paths resolve against the working directory).`);
      const dir = safePath(outDir);
      mkdirSync(dir, { recursive: true });
      const result = await host.sliceImage(readFileSync(src), regions);
      const placements: Record<string, unknown>[] = [];
      for (const p of result.parts) {
        writeFileSync(safePath(join(dir, `${p.name}.png`)), Buffer.from(p.png, "base64"));
        placements.push({ name: p.name, x: p.x, y: p.y, width: p.width, height: p.height,
          centerX: p.x + p.width / 2, centerY: p.y + p.height / 2 });
      }
      writeFileSync(join(dir, "base.png"), Buffer.from(result.base, "base64"));
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            sourceSize: { width: result.width, height: result.height },
            written: [...result.parts.map((p) => join(dir, `${p.name}.png`)), join(dir, "base.png")],
            placements,
          }, null, 1),
        }],
      };
    }
  )
);

// ---- riv_rig_character -------------------------------------------------
registerTool(
  "riv_rig_character",
  {
    title: "Auto-rig a character PNG",
    description: "One call: character PNG -> rigged .riv with cutout parts, head mesh, blink, idle/happy animations, happy trigger. Preview included.",
    inputSchema: {
      pngPath: z.string().describe("Character PNG (transparent background recommended)"),
      outPath: z.string().describe("Output .riv path"),
      parts: z.record(z.string(),
        z.object({
          polygon: z.array(point2D()).min(3).describe("Region in image px coords"),
          pivot: point2D().optional().describe("Attachment point (default bottom-center of bbox)"),
          behindBody: z.boolean().optional().describe("Draw behind the body (e.g. tail)"),
        })
      ).optional().describe("Named cutout parts, e.g. {earL, earR, tail}. Names containing 'ear' attach to the head"),
      eyes: z.array(
        z.object({ x: z.number().describe("Left edge in image px"), y: z.number().describe("Top edge in image px"), width: z.number().describe("Width in image px"), height: z.number().describe("Height in image px") })
      ).optional().describe("Eye rects in image px coords (generates blink overlays)"),
      artboardWidth: z.number().optional().describe("Artboard width in px (default 600)"),
      artboardHeight: z.number().optional().describe("Artboard height in px (default 460)"),
      backgroundColor: z.string().optional().describe("Background CSS color (default transparent)"),
      furColor: z.string().optional().describe("Eyelid/patch color matching the fur (default #f8eee2)"),
      headRatio: z.number().optional().describe("Top fraction of the image that is 'head' (default 0.45)"),
    },
  },
  wrapRender(
    async (a: {
      pngPath: string;
      outPath: string;
      parts?: Record<string, { polygon: Array<[number, number]>; pivot?: [number, number]; behindBody?: boolean }>;
      eyes?: Array<{ x: number; y: number; width: number; height: number }>;
      artboardWidth?: number;
      artboardHeight?: number;
      backgroundColor?: string;
      furColor?: string;
      headRatio?: number;
    }) => {
      const src = safePath(a.pngPath);
      if (!existsSync(src)) return err(`PNG not found: ${src}. Check the path (relative paths resolve against the working directory).`);
      const png = readFileSync(src);
      const regions = Object.entries(a.parts ?? {}).map(([name, def]) => ({ name, polygon: def.polygon }));
      const sliced = regions.length
        ? await host.sliceImage(png, regions)
        : { base: png.toString("base64"), parts: [] as Array<{ name: string; x: number; y: number; width: number; height: number; png: string }> };
      const spec = buildCharacterRig(new Uint8Array(png), sliced, {
        artboardWidth: a.artboardWidth,
        artboardHeight: a.artboardHeight,
        backgroundColor: a.backgroundColor,
        furColor: a.furColor,
        headRatio: a.headRatio,
        parts: a.parts,
        eyes: a.eyes,
      });
      const { bytes } = createRiv(spec);
      const out = safePath(a.outPath);
      writeFileSync(out, bytes);
      const info = await host.inspect(Buffer.from(bytes));
      const r = await host.renderFrames(Buffer.from(bytes), {
        animation: "idle", startTime: 1.7, frameCount: 1, format: "png",
      });
      return {
        content: [
          {
            type: "text",
            text:
              `Rigged character -> ${out} (${bytes.length} bytes)\n` +
              `Parts: ${regions.map((r2) => r2.name).join(", ") || "(none)"} / Eyes: ${a.eyes?.length ?? 0}\n` +
              `Animations: idle(blink/breath/tilt), happy(trigger). SM input: happy\n` +
              JSON.stringify(info.artboards[0]?.stateMachines ?? []),
          },
          { type: "image", data: r.frames[0], mimeType: "image/png" },
        ],
      };
    }
  )
);

// ---- riv_diff ----------------------------------------------------------
registerTool(
  "riv_diff",
  {
    title: "Diff two .riv files",
    description: "Structural diff of two .riv files: type counts and per-object property changes.",
    inputSchema: {
      pathA: z.string().describe("First .riv path"),
      pathB: z.string().describe("Second .riv path"),
      maxDiffs: z.number().int().optional().describe("Max object diffs to list (default 30)"),
    },
    outputSchema: output({ objectCount: record(), typeCountChanges: z.array(z.string()), objectDiffs: z.array(z.string()), truncated: z.boolean() }),
  },
  wrap(async ({ pathA, pathB, maxDiffs }: { pathA: string; pathB: string; maxDiffs?: number }) => {
    const a = readRiv(loadRiv(pathA).bytes, { tolerant: true });
    const b = readRiv(loadRiv(pathB).bytes, { tolerant: true });
    const countOf = (d: typeof a) => {
      const c: Record<string, number> = {};
      for (const o of d.objects) c[o.typeName] = (c[o.typeName] ?? 0) + 1;
      return c;
    };
    const ca = countOf(a), cb = countOf(b);
    const typeDiff: string[] = [];
    for (const t of new Set([...Object.keys(ca), ...Object.keys(cb)])) {
      if ((ca[t] ?? 0) !== (cb[t] ?? 0)) typeDiff.push(`${t}: ${ca[t] ?? 0} -> ${cb[t] ?? 0}`);
    }
    const diffs: string[] = [];
    const limit = maxDiffs ?? 30;
    const n = Math.min(a.objects.length, b.objects.length);
    for (let i = 0; i < n && diffs.length < limit; i++) {
      const oa = a.objects[i], ob = b.objects[i];
      if (oa.typeName !== ob.typeName) {
        diffs.push(`#${i}: type ${oa.typeName} -> ${ob.typeName}`);
        continue;
      }
      const ja = JSON.stringify(oa.properties), jb = JSON.stringify(ob.properties);
      if (ja !== jb) {
        const changed: string[] = [];
        for (const k of new Set([...Object.keys(oa.properties), ...Object.keys(ob.properties)])) {
          if (JSON.stringify(oa.properties[k]) !== JSON.stringify(ob.properties[k])) {
            changed.push(`${k}: ${JSON.stringify(oa.properties[k])} -> ${JSON.stringify(ob.properties[k])}`);
          }
        }
        diffs.push(`#${i} ${oa.typeName}(${oa.properties.name ?? ""}): ${changed.join(", ")}`);
      }
    }
    return jsonResult({
      objectCount: { a: a.objects.length, b: b.objects.length },
      typeCountChanges: typeDiff,
      objectDiffs: diffs,
      truncated: diffs.length >= limit,
    }, 1);
  })
);

// ---- riv_render_video ---------------------------------------------------
registerTool(
  "riv_render_video",
  {
    title: "Render an animation to a WebM video",
    description: "Record an animation/state machine to WebM video.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation (ignored if stateMachine set)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      duration: z.number().positive().max(30).optional().describe("Seconds to record (default one animation loop, or 2s)"),
      fps: z.number().int().positive().max(60).optional().describe("captureStream() frame rate (default 30)"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default artboard)"),
      height: z.number().int().positive().max(2048).optional().describe("Height px (default aspect)"),
      background: z.string().optional().describe("Background CSS color (default transparent)"),
      out: z.string().optional().describe("Output .webm path (default alongside the .riv)"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      duration?: number;
      fps?: number;
      width?: number;
      height?: number;
      background?: string;
      out?: string;
    }) => {
      const { bytes, abs } = loadRiv(a.path);
      let duration = a.duration;
      if (duration === undefined) {
        if (a.stateMachine) {
          duration = 2;
        } else {
          const info = await host.inspect(bytes);
          const ab = info.artboards.find((x) => x.name === a.artboard) ?? info.artboards[0];
          const anim = ab?.animations.find((x) => x.name === a.animation) ?? ab?.animations[0];
          duration = anim?.durationSeconds ?? 2;
        }
      }
      const fps = a.fps ?? 30;
      const result = await host.renderVideo(bytes, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        duration,
        fps,
        width: a.width,
        height: a.height,
        background: a.background,
      });
      const out = safePath(a.out ?? join(dirname(abs), `${basename(abs, extname(abs))}.webm`));
      writeFileSync(out, Buffer.from(result.base64, "base64"));
      return {
        content: [
          {
            type: "text",
            text:
              `Recorded ${result.durationSeconds.toFixed(2)}s, ${result.estimatedFrames} frames (${result.width}x${result.height}, ${result.mimeType}) -> ${out}` +
              ` (${Math.round(result.byteLength / 1024)} KB)`,
          },
        ],
      };
    }
  )
);

// ---- riv_render_sprites --------------------------------------------------
registerTool(
  "riv_render_sprites",
  {
    title: "Render an animation to a sprite sheet PNG",
    description: "Export a sprite-sheet PNG plus JSON metadata for game engines.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation (ignored if stateMachine set)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      count: z.number().int().positive().max(256).optional().describe("Number of frames (default 16)"),
      duration: z.number().positive().max(30).optional().describe("Seconds spanned by the frames (default one animation loop, or 2s)"),
      fps: z.number().int().positive().max(60).optional().describe("Metadata playback fps (default count/duration)"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default artboard)"),
      height: z.number().int().positive().max(2048).optional().describe("Height px (default aspect)"),
      background: z.string().optional().describe("Background CSS color (default transparent)"),
      out: z.string().optional().describe("Output PNG (default alongside .riv); metadata is written next to it with a .json extension"),
    },
  },
  wrapRender(
    async (a: {
      path: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      count?: number;
      duration?: number;
      fps?: number;
      width?: number;
      height?: number;
      background?: string;
      out?: string;
    }) => {
      const { bytes, abs } = loadRiv(a.path);
      let duration = a.duration;
      if (duration === undefined) {
        if (a.stateMachine) {
          duration = 2;
        } else {
          const info = await host.inspect(bytes);
          const ab = info.artboards.find((x) => x.name === a.artboard) ?? info.artboards[0];
          const anim = ab?.animations.find((x) => x.name === a.animation) ?? ab?.animations[0];
          duration = anim?.durationSeconds ?? 2;
        }
      }
      const result = await host.renderSprites(bytes, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        count: a.count ?? 16,
        duration,
        fps: a.fps,
        width: a.width,
        height: a.height,
        background: a.background,
      });
      const out = safePath(a.out ?? join(dirname(abs), `${basename(abs, extname(abs))}.sprites.png`));
      writeFileSync(out, Buffer.from(result.image, "base64"));
      const metaPath = (out.toLowerCase().endsWith(".png") ? out.slice(0, -4) : out) + ".json";
      const meta = { cellW: result.cellW, cellH: result.cellH, cols: result.cols, rows: result.rows, count: result.count, fps: result.fps };
      writeFileSync(metaPath, JSON.stringify(meta, null, 2));
      return {
        content: [
          {
            type: "text",
            text:
              `Sprite sheet ${result.width}x${result.height} (${result.cols}x${result.rows} grid, ${result.count} frames, cell ${result.cellW}x${result.cellH}, ${result.fps}fps) -> ${out}\n` +
              `Metadata -> ${metaPath}`,
          },
          { type: "image", data: result.image, mimeType: "image/png" },
        ],
      };
    }
  )
);

// ---- riv_batch_render ------------------------------------------------------
// Factory, not a shared object: spreading the same zod instances into both
// batchJobSchema and `defaults` would make the JSON-schema converter emit
// $ref dedup pointers, which some MCP clients' validators reject.
const batchDefaultsShape = () => ({
  format: z.enum(["png", "gif", "apng", "webm", "sprites"]).optional().describe("Output format: png, gif, apng, webm or sprites. Required on every job, set here or in defaults"),
  outDir: z.string().optional().describe("Output directory (default alongside the source .riv)"),
  artboard: z.string().optional().describe("Artboard (default first)"),
  animation: z.string().optional().describe("Animation (ignored if stateMachine set)"),
  stateMachine: z.string().optional().describe("State machine (overrides animation)"),
  width: z.number().int().positive().max(2048).optional().describe("Output width in px (default artboard width; 480 for gif and apng)"),
  height: z.number().int().positive().max(2048).optional().describe("Height px (default aspect)"),
  background: z.string().optional().describe("CSS background color"),
  time: z.number().optional().describe("format=png: seconds to advance before capture (default 0)"),
  duration: z.number().positive().max(30).optional().describe("format=gif/apng/webm/sprites: seconds to render (default one animation loop, or 2s)"),
  fps: z.number().int().positive().max(60).optional().describe("Frames per second (default 20; 30 for webm)"),
  transparent: z.boolean().optional().describe("format=apng: render on a transparent background (default true)"),
  loops: z.number().int().min(0).optional().describe("format=apng: loop count, 0=infinite (default 0)"),
  count: z.number().int().positive().max(256).optional().describe("format=sprites: frame count (default 16)"),
});
const batchJobSchema = z.object({
  rivPath: z.string().optional().describe("Path to a single .riv file (mutually exclusive with glob)"),
  glob: z.string().optional().describe("Glob pattern matching multiple .riv files, e.g. 'samples/**/*.riv' (self-contained matcher: only '*' and '**' are supported, no {a,b} or [abc])"),
  ...batchDefaultsShape(),
});

registerTool(
  "riv_batch_render",
  {
    title: "Batch-render many .riv files/formats in one call",
    description: "Render many jobs (files or globs) to png/gif/apng/webm/sprites in one call, for CI. Per-job errors are isolated.",
    inputSchema: {
      jobs: z.array(batchJobSchema).min(1).max(200).describe("Jobs to render, in order"),
      defaults: z.object(batchDefaultsShape()).optional().describe("Shared defaults merged under each job (job-level values win)"),
    },
  },
  wrap(async ({ jobs, defaults }: { jobs: BatchJobSpec[]; defaults?: BatchJobSpec }) => {
    const report = await runBatchRender(host, jobs, defaults, process.cwd());
    // glob で指定した分も含め、実際に描いたファイルは結果の側にある
    return addPreviewNote({
      content: [
        {
          type: "text",
          text: `Batch render: ${report.succeeded}/${report.total} succeeded, ${report.failed} failed (${report.totalMs}ms)\n${JSON.stringify(report.results, null, 1)}`,
        },
      ],
    }, report.results.map((r) => r.rivPath));
  })
);

// ---- riv_extract_assets --------------------------------------------------
registerTool(
  "riv_extract_assets",
  {
    title: "Extract embedded assets from a .riv file",
    description: "Extract embedded images/fonts from a .riv to a directory.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      outDir: z.string().optional().describe("Output directory (default <file>.assets alongside the .riv)"),
    },
  },
  wrap(async ({ path, outDir }: { path: string; outDir?: string }) => {
    const { bytes, abs } = loadRiv(path);
    const assets = extractAssets(bytes);
    const dir = safePath(outDir ?? join(dirname(abs), `${basename(abs, extname(abs))}.assets`));
    if (assets.length) mkdirSync(dir, { recursive: true });
    const written: Array<{ name: string; type: string; sizeKB: number; path: string }> = [];
    const usedNames = new Set<string>();
    for (const a of assets) {
      const safeName = a.name.replace(/[^\w.-]+/g, "_") || "asset";
      let fname = `${safeName}.${a.ext}`;
      let n = 1;
      while (usedNames.has(fname)) fname = `${safeName}_${n++}.${a.ext}`;
      usedNames.add(fname);
      const p = join(dir, fname);
      writeFileSync(p, Buffer.from(a.bytes));
      written.push({ name: a.name, type: a.typeName, sizeKB: Math.round(a.bytes.length / 102.4) / 10, path: p });
    }
    return {
      content: [
        {
          type: "text",
          text: written.length
            ? JSON.stringify(written, null, 2)
            : `No embedded assets found in ${abs} (assets may be externally referenced rather than embedded)`,
        },
      ],
    };
  })
);

// ---- riv_visual_diff ------------------------------------------------------
registerTool(
  "riv_visual_diff",
  {
    title: "Pixel-diff two .riv files",
    description: "Pixel-diff two .riv files; return counts and a highlighted diff image.",
    inputSchema: {
      pathA: z.string().describe("First .riv path"),
      pathB: z.string().describe("Second .riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      animation: z.string().optional().describe("Animation (ignored if stateMachine set)"),
      stateMachine: z.string().optional().describe("State machine (overrides animation)"),
      time: z.number().optional().describe("Capture time, seconds (default 0)"),
      threshold: z.number().min(0).max(255).optional().describe("Max per-channel diff (0-255) still counted as a match (default 16)"),
      width: z.number().int().positive().max(2048).optional().describe("Width px (default artboard)"),
      height: z.number().int().positive().max(2048).optional().describe("Height px (default aspect)"),
      background: z.string().optional().describe("Background CSS color (default transparent)"),
      out: z.string().optional().describe("Output diff PNG path (default alongside pathA)"),
      scope: scopeSchema("Compares every animation and state instead of one frame, and fails if anything else differs"),
    },
  },
  wrapRender(
    async (a: {
      pathA: string;
      pathB: string;
      artboard?: string;
      animation?: string;
      stateMachine?: string;
      time?: number;
      threshold?: number;
      width?: number;
      height?: number;
      background?: string;
      out?: string;
      scope?: EditScope;
    }) => {
      const { bytes: bytesA, abs: absA } = loadRiv(a.pathA);
      const { bytes: bytesB, abs: absB } = loadRiv(a.pathB);
      if (a.scope) {
        const check = await compareScope(host, bytesA, bytesB, a.scope);
        const content: ToolResult["content"] = [{ type: "text", text: formatScope(check) }];
        if (check.diffImage) {
          if (a.out) writeFileSync(safePath(a.out), Buffer.from(check.diffImage, "base64"));
          content.push({ type: "image", data: check.diffImage, mimeType: "image/png" });
        }
        return { content, isError: !check.pass };
      }
      const result = await host.visualDiff(bytesA, bytesB, {
        artboard: a.artboard,
        animation: a.animation,
        stateMachine: a.stateMachine,
        time: a.time ?? 0,
        threshold: a.threshold,
        width: a.width,
        height: a.height,
        background: a.background,
      });
      const out = safePath(a.out ?? join(dirname(absA), `${basename(absA, extname(absA))}.vs.${basename(absB)}.diff.png`));
      writeFileSync(out, Buffer.from(result.diffImage, "base64"));
      return {
        content: [
          {
            type: "text",
            text:
              `Match rate: ${result.matchRate.toFixed(2)}% (${result.diffPixels}/${result.totalPixels} differing pixels, ` +
              `threshold=${result.threshold}, ${result.width}x${result.height}) -> ${out}`,
          },
          { type: "image", data: result.diffImage, mimeType: "image/png" },
        ],
      };
    }
  )
);

// ---- riv_ab_compare ------------------------------------------------------
registerTool(
  "riv_ab_compare",
  {
    title: "Render two .riv files side by side for visual A/B review",
    description: "Render two .riv files under identical conditions into one labeled side-by-side GIF/APNG for review.",
    inputSchema: {
      pathA: z.string().describe("First .riv file"),
      pathB: z.string().describe("Second .riv file"),
      artboard: z.string().optional().describe("Artboard name, applied to both files (default first)"),
      animation: z.string().optional().describe("Animation name, applied to both files (default first)"),
      stateMachine: z.string().optional().describe("State machine name, applied to both files (takes precedence over animation)"),
      width: z.number().int().positive().max(1024).optional().describe("Panel width (default 320); panel height is derived from file A's aspect ratio and then forced onto file B so both panels align"),
      height: z.number().int().positive().max(1024).optional().describe("Panel height (default derived from file A's own aspect ratio)"),
      fps: z.number().int().positive().max(60).optional().describe("Default 20"),
      duration: z.number().positive().max(30).optional().describe("Seconds to render (default the longer of the two files' own animation lengths)"),
      background: z.string().optional().describe("CSS background per panel (default white for gif, transparent for apng)"),
      format: z.enum(["gif", "apng"]).optional().describe("Output format (default gif)"),
      layout: z.enum(["horizontal", "vertical"]).optional().describe("Panel arrangement (default horizontal)"),
      labels: z.boolean().optional().describe("Burn 'A: <file>' / 'B: <file>' labels into each frame (default true)"),
      out: z.string().optional().describe("Output path (default alongside pathA)"),
    },
  },
  wrapRender(async (a: AbCompareOptions) => {
    const result = await runAbCompare(host, a);
    return {
      content: [
        {
          type: "text",
          text:
            `A/B compare (${result.layout}, ${result.format}) -> ${result.outPath}\n` +
            `${result.width}x${result.height}, ${result.frameCount} frames @ ${result.fps}fps ` +
            `(A duration ${result.durationA.toFixed(2)}s, B duration ${result.durationB.toFixed(2)}s, target ${result.targetDuration.toFixed(2)}s)`,
        },
        { type: "image", data: result.previewFramePng, mimeType: "image/png" },
      ],
    };
  })
);

// ---- riv_studio --------------------------------------------------------
registerTool(
  "riv_studio",
  {
    title: "Start the local Studio web UI",
    description: "Start/stop the local web Studio: live preview and editing (hierarchy, canvas, inspector, timeline, curve editor, state-machine graph), hot reload, Agent chat. share:true adds a read-only LAN view.",
    inputSchema: {
      path: z.string().describe("The .riv file to preview (watched for changes)"),
      scenePath: z.string().optional().describe("Scene spec JSON path — enables the edit+rebuild panel"),
      port: z.number().int().optional().describe("Port (default 8787)"),
      stop: z.boolean().optional().describe("Stop the running studio instead"),
      share: z.boolean().optional().describe("Also open a READ-ONLY view on the LAN (default false: Studio listens on 127.0.0.1 only). Returns a URL with an unguessable token; viewers can play/scrub/drive state-machine inputs but cannot edit, save, chat or write files. Plain HTTP, so only share on a network you trust."),
      sharePort: z.number().int().optional().describe("Port for the read-only view (default port + 1)"),
      shareHost: z.string().optional().describe("Local IPv4 address to listen on for the read-only view (default the auto-detected LAN address; '0.0.0.0' = all interfaces)"),
    },
  },
  wrap(async ({ path, scenePath, port, stop, share, sharePort, shareHost }: { path: string; scenePath?: string; port?: number; stop?: boolean; share?: boolean; sharePort?: number; shareHost?: string }) => {
    if (stop) {
      stopStudio();
      return { content: [{ type: "text", text: "Studio stopped." }] };
    }
    const handle = startStudio({ rivPath: safePath(path), scenePath: scenePath ? safePath(scenePath) : undefined, port, share, sharePort, shareHost });
    await handle.ready;
    let shareText = "";
    if (handle.share) {
      try {
        const info = await handle.share;
        shareText =
          `\n\nRead-only share URL (LAN): ${info.url}\n` +
          `Listening on ${info.host}:${info.port}. Anyone on the same network who has this URL can VIEW (play, scrub, state-machine inputs) but cannot edit/save/chat. ` +
          `The token is regenerated every time riv_studio starts; stop the studio to revoke it. Plain HTTP (no encryption) — share only on a trusted network.` +
          (info.alternatives.length ? `\nOther addresses: ${info.alternatives.join("  ")}` : "") +
          `\nIf other devices cannot connect, allow inbound TCP ${info.port} for node.exe in Windows Firewall (this tool does not change firewall settings). The editable Studio stays at ${handle.url} (127.0.0.1 only).`;
      } catch (e) {
        shareText = `\n\nRead-only share FAILED to start: ${e instanceof Error ? e.message : String(e)} (the local editable Studio is running normally).`;
      }
    }
    return {
      content: [{
        type: "text",
        text: `Studio running at ${handle.url}\n(This link is private and only works until the studio stops. Do not share it: anyone who has it can edit. To show the work read-only, use share:true.)\nwatching: ${resolve(path)}${scenePath ? `\nscene: ${resolve(scenePath)}` : ""}\nOpen it in a browser. Changes made with riv_create / riv_edit show up immediately.\nThe Agent box at the bottom of the left panel is a chat. Read what the user wrote with riv_studio_notes, and when the work is done always answer with the reply argument of the same tool; otherwise the user cannot tell what happened.${shareText}`,
      }],
    };
  })
);

// ---- riv_studio_notes --------------------------------------------------
registerTool(
  "riv_studio_notes",
  {
    title: "Read the Studio chat and reply into it",
    description: "Read Studio Agent-chat messages (with selection/artboard/time context) and post replies. Call when the user says check the studio notes; always reply with what you changed.",
    inputSchema: {
      port: z.number().int().optional().describe("Studio port (default 8787)"),
      peek: z.boolean().optional().describe("Read without consuming"),
      reply: z.string().optional().describe("Message to post back into the Studio chat as the assistant (what you changed, what you skipped, what you need)"),
    },
  },
  wrap(async ({ port, peek, reply }: { port?: number; peek?: boolean; reply?: string }) => {
    const p = port ?? 8787;
    let replied = false;
    if (reply && reply.trim()) {
      try {
        const res = await fetch(`http://127.0.0.1:${p}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json; charset=utf-8", ...studioAuthHeaders(p) },
          body: JSON.stringify({ text: reply.trim(), role: "assistant" }),
        });
        replied = res.ok;
      } catch {
        replied = postStudioReply(reply.trim());
      }
    }
    const replyNote = reply ? (replied ? "Reply posted to the Studio chat.\n" : "Could not post the reply — the Studio is not reachable.\n") : "";
    let data: { notes: Array<{ text: string; time: string; context?: { selection?: string | null; artboard?: string | null; animation?: string | null; timeSec?: number | null } }> };
    try {
      const res = await fetch(`http://127.0.0.1:${p}/notes${peek ? "" : "?consume=1"}`, { headers: studioAuthHeaders(p) });
      data = (await res.json()) as typeof data;
    } catch {
      const notes = takeStudioNotes();
      if (notes === null) {
        return { content: [{ type: "text", text: `${replyNote}Studio is not running on port ${p}. Start it with riv_studio first.` }] };
      }
      data = { notes };
    }
    if (!data.notes.length) {
      return { content: [{ type: "text", text: `${replyNote}No pending instructions from the Studio UI.` }] };
    }
    const lines = data.notes.map((n, i) => {
      const c = n.context;
      const ctx = c
        ? [
            c.selection ? `selection=${c.selection}` : "",
            c.artboard ? `artboard=${c.artboard}` : "",
            c.animation ? `animation=${c.animation}` : "",
            typeof c.timeSec === "number" ? `t=${c.timeSec.toFixed(2)}s` : "",
          ].filter(Boolean).join(" ")
        : "";
      return `${i + 1}. [${n.time.slice(11, 19)}]${ctx ? ` (${ctx})` : ""} ${n.text}`;
    });
    return {
      content: [{
        type: "text",
        text: `${replyNote}Instructions from the Studio UI (${data.notes.length}):\n${lines.join("\n")}\n\nApply them to the watched .riv (riv_edit / riv_create) — the browser hot-reloads automatically. When you are done, call riv_studio_notes again with \`reply\` to tell the user in the Studio chat what you changed.`,
      }],
    };
  })
);

// ---- riv_ui_detect -------------------------------------------------------
// 入力は「スクリーンショット(imagePath)」か「ベクター(svgPath)」のどちらか。
// SVG のときは推定が要らない（元データに座標・塗り・入れ子が書いてある）ので、
// 検出器ではなく vectorScene.ts を通る。renderRisk / demoted / patched のような
// **推定の副産物は SVG 経路には存在しない**ので、無理に 0 を返さず出さない。
// 失敗は投げる（呼び出しは両方とも wrap の中なので、そのまま Error: 応答になる）
/** 同梱 Inter (OFL)。riv_create の fonts[] 既定と同じファイルを使う */
const BUNDLED_FONT = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "inter.ttf");

/** SVG 文字列 → シーン。baseDir は `<image href="logo.png">` を探す場所（無ければ探さない）。 */
function vectorSceneOf(
  svgText: string,
  baseDir: string | null,
  origin: string,
  maxElements?: number,
  fonts?: Array<{ family?: string; path: string }>
) {
  const userFonts: VectorFont[] = (fonts ?? []).map((f) => {
    const p = safePath(f.path);
    if (!existsSync(p)) throw new Error(`Font file not found: ${p}. Check the path in fonts[].`);
    return { label: basename(p), bytes: new Uint8Array(readFileSync(p)), family: f.family };
  });
  const scene = parseVectorScene(svgText, {
    maxElements,
    fonts: userFonts,
    ...(existsSync(BUNDLED_FONT)
      ? { fallbackFont: { label: "the bundled Inter", family: "Inter", bytes: new Uint8Array(readFileSync(BUNDLED_FONT)) } }
      : {}),
    // <image href="logo.png"> は SVG の隣を見る。**ネットワークには一切出ない**
    // （http(s) は svgImport が警告して捨てる）
    resolveHref: (href) => {
      if (!baseDir) return null;
      let p: string; try { p = safePath(decodeURIComponent(href.split("#")[0]), baseDir); } catch { return null; }
      return existsSync(p) ? new Uint8Array(readFileSync(p)) : null;
    },
  });
  if (!scene.elements.length) throw new Error(`No drawable elements found in ${origin}.`);
  return { svgText, scene };
}

function vectorSceneFrom(
  svgPath: string,
  maxElements?: number,
  fonts?: Array<{ family?: string; path: string }>
) {
  const src = safePath(svgPath);
  if (!existsSync(src)) throw new Error(`SVG not found: ${src}. Check svgPath (relative paths resolve against the working directory).`);
  return vectorSceneOf(readFileSync(src, "utf8"), dirname(src), src, maxElements, fonts);
}

/** Figma REST 経路（M5）。**FIGMA_TOKEN が無ければ何も起きない** — このサーバーが
 *  ネットワークに出るのはここだけで、既定はローカル完結のまま。取ってきた SVG は
 *  svgPath とまったく同じ経路を通る（下流に「どこから来たか」は伝わらない）。 */
async function vectorSceneFromFigma(
  figmaUrl: string,
  maxElements?: number,
  fonts?: Array<{ family?: string; path: string }>
) {
  const { svg, ref } = await fetchFigmaSvg(figmaUrl, { token: process.env.FIGMA_TOKEN });
  // baseDir は無い。Figma の書き出しはビットマップを data URI で埋めてくるので、
  // 相対パスの <image> はそもそも出てこない
  return { ...vectorSceneOf(svg, null, `Figma node ${ref.nodeId}`, maxElements, fonts), ref };
}

/** 頂点座標・画像バイト列・SVG 断片をそのまま返すとツールの応答がそれで埋まる。要約だけ載せる。 */
function withoutVertices(elements: UiElement[]) {
  return elements.map((e) => {
    const { shapes, imageBytes, svgFragment, ...rest } = e;
    const out: Record<string, unknown> = { ...rest };
    if (shapes) {
      out.vertices = shapes.reduce(
        (n, s) => n + (s.subpaths?.reduce((m, sp) => m + sp.points.length, 0) ?? s.points?.length ?? 0), 0);
    }
    if (imageBytes) out.imageBytes = imageBytes.length;
    if (svgFragment) out.rasterizedText = true;
    return out;
  });
}

/** riv_ui_prototype の SVG 経路。スクリーンショット経路との違いは
 *  **元画像を一切埋め込まないこと**（切り出しも base も無い）だけ。 */
async function svgPrototype(a: {
  svgPath?: string; figmaUrl?: string; outPath: string;
  roles: Array<{ id: number; role: string; name?: string }>;
  maxElements?: number; interactions?: boolean;
  entranceMs?: number; stagger?: number; ambient?: boolean;
  fonts?: Array<{ family?: string; path: string }>;
}): Promise<ToolResult> {
  const { scene } = a.svgPath
    ? vectorSceneFrom(a.svgPath, a.maxElements, a.fonts)
    : await vectorSceneFromFigma(a.figmaUrl!, a.maxElements, a.fonts);
  // ラスタへ降格したテキストだけはブラウザが要る（その 1 行を透明背景で焼く）。
  // シーンを組み立てる前に済ませて、下流には bytes だけを渡す
  await attachTextRasters(scene.elements, host);
  const roleById = new Map(a.roles.map((r) => [r.id, r]));
  const unknownIds = a.roles.filter((r) => !scene.elements.some((e) => e.id === r.id)).map((r) => r.id);
  const withRoles = scene.elements.map((e) => {
    const r = roleById.get(e.id);
    // 明示指定が無ければレイヤー名から読めたロールを使う。汎用パネルに落とす前に、
    // 元データが持っている唯一の意味情報を使い切る
    return { ...e, role: r?.role ?? e.roleHint ?? "panel", name: r?.name ?? e.layerName };
  });

  const built = buildPrototypeScene({
    elements: withRoles,
    source: { width: scene.width, height: scene.height },
    interactions: a.interactions ?? true,
    motion: { entranceMs: a.entranceMs, stagger: a.stagger, ambient: a.ambient ?? true },
    fonts: scene.fonts,
  });
  // **base 画像を貼らない。** スクリーンショット経路が最背面に元画像を置くのは
  // 「検出できなかった画素を失わないため」で、ベクター入力にはそれが無い。貼ると
  // 要素を動かした瞬間に下から同じ絵が出てきて二重になる（ラスタ切り出しと同じ壊れ方）。
  const out = safePath(a.outPath);
  mkdirSync(dirname(out), { recursive: true });
  const { bytes, warnings: writerWarnings } = createRiv(built.spec);
  writeFileSync(out, bytes);

  const warnings = [...scene.warnings, ...built.warnings, ...(writerWarnings ?? [])];
  if (unknownIds.length) {
    warnings.push(
      `These ids are not in the element list and were ignored: ${unknownIds.join(", ")}. ` +
        `Check that ${a.svgPath ? "svgPath" : "figmaUrl"} and maxElements match the riv_ui_detect call.`
    );
  }
  if (a.figmaUrl) {
    // ファイルと違い、2 回の呼び出しの間にデザインが変わりうる。id が動く唯一の理由なので明示する
    warnings.push(
      `The frame was fetched from Figma again for this call. If it changed since riv_ui_detect, ` +
        `the element ids in roles may no longer line up.`
    );
  }
  const editable = editableRatio(scene.elements);
  const roleCounts: Record<string, number> = {};
  for (const e of withRoles) roleCounts[e.role] = (roleCounts[e.role] ?? 0) + 1;
  return {
    content: [{
      type: "text",
      text: JSON.stringify({
        outPath: out,
        bytes: bytes.length,
        source: { width: scene.width, height: scene.height, kind: a.figmaUrl ? "figma" : "svg" },
        elements: withRoles.length,
        editable: `${editable.editable}/${editable.total}`,
        text: scene.textStats,
        // ベクター経路で画像アセットになるのは、SVG に埋め込まれていたビットマップと
        // ラスタへ降格したテキストだけ。元画像の切り出しは 1 枚も無い
        rasterAssets: built.spec.images?.length ?? 0,
        animations: built.spec.animations?.map((an) => an.name) ?? [],
        stateMachines: (Array.isArray(built.spec.stateMachine)
          ? built.spec.stateMachine
          : built.spec.stateMachine ? [built.spec.stateMachine] : []).map((sm) => sm.name),
        roleCounts,
        warnings,
        next: "Render it with riv_render_gif or open it in riv_studio.",
      }, null, 1),
    }],
  };
}

registerTool(
  "riv_ui_detect",
  {
    title: "Detect UI elements in a screenshot",
    description: "Detect UI elements in a screenshot (or Figma/Illustrator SVG via svgPath): nested element tree with rects/colors plus a numbered overlay PNG.",
    inputSchema: {
      imagePath: z.string().optional().describe("Screenshot or design comp (PNG/JPEG)"),
      svgPath: z.string().optional().describe("Vector source instead of a screenshot (Figma/Illustrator SVG export). Nothing is estimated: rects, fills, corner radii and nesting come straight from the file"),
      figmaUrl: z.string().optional().describe("A Figma link to one frame (Copy link to selection), fetched as SVG through the Figma REST API. Off unless FIGMA_TOKEN is set in the server's environment; without it this errors and nothing is requested. Everything else works offline"),
      overlayPath: z.string().optional().describe("Where to write the numbered overlay PNG"),
      minArea: z.number().optional().describe("Ignore regions smaller than this many pixels (default 576). imagePath only"),
      maxElements: z.number().optional().describe("Keep at most this many elements, largest first (default 120, or 300 for svgPath)"),
      fonts: z
        .array(z.object({
          family: z.string().optional().describe("The SVG font-family this file is for. Omit to use it for every run"),
          path: z.string().describe("Path to a .ttf/.otf file"),
        }))
        .optional()
        .describe("Fonts for the SVG's <text>. svgPath only — pass the same list to riv_ui_prototype"),
    },
  },
  wrap(async (a: { imagePath?: string; svgPath?: string; figmaUrl?: string; overlayPath?: string; minArea?: number; maxElements?: number; fonts?: Array<{ family?: string; path: string }> }) => {
    if ([a.imagePath, a.svgPath, a.figmaUrl].filter(Boolean).length > 1) {
      return err("Pass one of imagePath, svgPath or figmaUrl, not several");
    }
    if (a.svgPath || a.figmaUrl) {
      const { svgText, scene } = a.svgPath
        ? vectorSceneFrom(a.svgPath, a.maxElements, a.fonts)
        : await vectorSceneFromFigma(a.figmaUrl!, a.maxElements, a.fonts);
      let overlayPath: string | undefined;
      if (a.overlayPath) {
        // オーバーレイは SVG をラスタライズした絵の上に描く（番号を見て役割を決めるのは
        // 人/LLM なので、見るものはスクリーンショット経路と同じ形でなければならない）
        overlayPath = safePath(a.overlayPath);
        writeFileSync(overlayPath, await host.drawOverlay(await host.rasterize(svgText), overlayLabels(scene.elements)));
      }
      const editable = editableRatio(scene.elements);
      return {
        content: [{
          type: "text",
          text: JSON.stringify({
            source: { width: scene.width, height: scene.height, kind: a.figmaUrl ? "figma" : "svg" },
            elements: withoutVertices(scene.elements),
            palette: paletteFromColors(
              scene.elements.filter((e) => e.fill).map((e) => ({ hex: e.fill!, weight: e.rect[2] * e.rect[3] }))
            ),
            overlayPath,
            dropped: scene.dropped,
            editable: `${editable.editable}/${editable.total}`,
            text: scene.textStats,
            warnings: scene.warnings,
            next: `Assign a role to each element, then call riv_ui_prototype with the same ${a.figmaUrl ? "figmaUrl" : "svgPath"}.`,
          }, null, 1),
        }],
      };
    }
    if (!a.imagePath) return err("Provide imagePath (screenshot), svgPath (vector source) or figmaUrl");
    const src = safePath(a.imagePath);
    if (!existsSync(src)) return err(`Image not found: ${src}. Check imagePath (relative paths resolve against the working directory).`);
    const png = readFileSync(src);
    const det = await detectUiElements(host, png, { minArea: a.minArea ?? 576, maxElements: a.maxElements ?? 120 });
    if (!det.regions.length) {
      return err(
        `No UI elements detected in ${src}. The image may be a photograph, a gradient, or too small. ` +
          `Try lowering minArea (current ${a.minArea ?? 576}).`
      );
    }
    const { elements, dropped } = det;
    const palette = paletteFromColors(det.sampledColors);
    let overlayPath: string | undefined;
    if (a.overlayPath) {
      overlayPath = safePath(a.overlayPath);
      writeFileSync(overlayPath, await host.drawOverlay(png, overlayLabels(elements)));
    }
    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          source: { width: det.width, height: det.height },
          elements,
          palette,
          overlayPath,
          dropped,
          // 反実仮想判定の結果。要素の renderRisk と対で読む数字なので、
          // 要素の中だけでなく要約としても返す（何件が判定で動いたかが一目で分かる）
          demoted: det.demoted,
          patched: det.patched,
          next: "Assign a role to each element, then call riv_ui_prototype.",
        }, null, 1),
      }],
    };
  })
);

// ---- riv_ui_prototype ----------------------------------------------------
// riv_ui_detect が返した要素にロールを付けて渡すと、動くプロトタイプ(.riv)を書き出す。
// **検出をここで再実行してロールを id で突き合わせる。** 要素の全文をもう一度
// 送らせない代わりに、minArea/maxElements は riv_ui_detect と同じ値でなければ
// id がずれる（検出自体は決定的なので、同じ画像と同じ引数なら同じ id になる）。
registerTool(
  "riv_ui_prototype",
  {
    title: "Turn a detected UI screenshot into an animated .riv",
    description: "Turn riv_ui_detect output into an animated .riv prototype: assign a role per element; get entrances and hover/press states.",
    inputSchema: {
      imagePath: z.string().optional().describe("The same screenshot you passed to riv_ui_detect"),
      svgPath: z.string().optional().describe("The same SVG you passed to riv_ui_detect (instead of imagePath)"),
      figmaUrl: z.string().optional().describe("The same Figma link you passed to riv_ui_detect. Off unless FIGMA_TOKEN is set in the server's environment. The frame is fetched again, so a design that changed in between can move the ids"),
      outPath: z.string().describe("Where to write the .riv"),
      roles: z
        .array(
          z.object({
            id: z.number().describe("Element id from riv_ui_detect"),
            role: z.string().describe("One of the roles listed in the description"),
            name: z.string().optional().describe("Name for this object inside the .riv"),
          })
        )
        .describe("Role for each element. Ids you omit fall back to a generic panel."),
      minArea: z.number().optional().describe("Must match the riv_ui_detect call. imagePath only (default 576)"),
      maxElements: z.number().optional().describe("Must match the riv_ui_detect call (default 120, or 300 for svgPath)"),
      interactions: z.boolean().optional().describe("Add hover and press states where the role has them (default true)"),
      entranceMs: z.number().optional().describe("How long the whole entrance takes, in milliseconds"),
      stagger: z.number().optional().describe("Delay between elements entering, in milliseconds"),
      ambient: z.boolean().optional().describe("Give roles with an idle motion a looping ambient animation (default true)"),
      fonts: z
        .array(z.object({
          family: z.string().optional().describe("The SVG font-family this file is for. Omit to use it for every run"),
          path: z.string().describe("Path to a .ttf/.otf file"),
        }))
        .optional()
        .describe("Fonts for the SVG's <text>. svgPath only. Without a match the bundled Inter is used and a warning says so; a run whose glyphs the font lacks (CJK, say) is baked as a picture rather than embedded as tofu"),
    },
  },
  wrap(async (a: {
    imagePath?: string; svgPath?: string; figmaUrl?: string; outPath: string;
    roles: Array<{ id: number; role: string; name?: string }>;
    minArea?: number; maxElements?: number; interactions?: boolean;
    entranceMs?: number; stagger?: number; ambient?: boolean;
    fonts?: Array<{ family?: string; path: string }>;
  }) => {
    if ([a.imagePath, a.svgPath, a.figmaUrl].filter(Boolean).length > 1) {
      return err("Pass one of imagePath, svgPath or figmaUrl, not several");
    }
    if (a.svgPath || a.figmaUrl) return svgPrototype(a);
    if (!a.imagePath) return err("Provide imagePath (screenshot), svgPath (vector source) or figmaUrl");
    const src = safePath(a.imagePath);
    if (!existsSync(src)) return err(`Image not found: ${src}. Check imagePath (relative paths resolve against the working directory).`);
    const png = readFileSync(src);
    const det = await detectUiElements(host, png, { minArea: a.minArea ?? 576, maxElements: a.maxElements ?? 120 });
    if (!det.regions.length) {
      return err(
        `No UI elements detected in ${src}. Run riv_ui_detect first to see what this image gives you.`
      );
    }
    const { elements, dropped } = det;

    const roleById = new Map(a.roles.map((r) => [r.id, r]));
    const unknownIds = a.roles.filter((r) => !elements.some((e) => e.id === r.id)).map((r) => r.id);
    const withRoles = elements.map((e) => {
      const r = roleById.get(e.id);
      return { ...e, role: r?.role ?? "panel", name: r?.name };
    });

    const built = buildPrototypeScene({
      elements: withRoles,
      source: { width: det.width, height: det.height },
      interactions: a.interactions ?? true,
      motion: { entranceMs: a.entranceMs, stagger: a.stagger, ambient: a.ambient ?? true },
    });

    // ラスタ要素は元画像から切り出して .riv に埋め込む。切り出す領域が無ければ
    // 元画像をまるごと base として持たせる（背景が消えた .riv を作らないため）。
    const sliced = built.rasterRegions.length
      ? await host.sliceImage(png, built.rasterRegions)
      : { width: det.width, height: det.height, parts: [], base: png.toString("base64") };
    attachRasterAssets(built.spec, sliced);

    const out = safePath(a.outPath);
    mkdirSync(dirname(out), { recursive: true });
    const { bytes, warnings: writerWarnings } = createRiv(built.spec);
    writeFileSync(out, bytes);

    const warnings = [...built.warnings, ...(writerWarnings ?? [])];
    if (unknownIds.length) {
      warnings.push(
        `These ids are not in the detected element list and were ignored: ${unknownIds.join(", ")}. ` +
          `Check that minArea and maxElements match the riv_ui_detect call.`
      );
    }
    if (dropped > 0) {
      warnings.push(`${dropped} smaller elements were dropped by the maxElements cap.`);
    }
    // 反実仮想判定で動いた件数。要素の renderMode を見れば分かるが、**使う側が見るのは
    // warnings** なので、「編集できるはずのものが切り抜きになった」理由をここに出す。
    if (det.demoted > 0) {
      warnings.push(
        `${det.demoted} flat ${det.demoted === 1 ? "fill was" : "fills were"} turned into crops ` +
          `because the screenshot disagreed with painting them flat. Their renderRisk says by how much.`
      );
    }
    if (det.patched > 0) {
      const patchCount = elements.filter((e) => e.renderPatch).length;
      warnings.push(
        `${det.patched} ${det.patched === 1 ? "fill was" : "fills were"} kept as vectors with ` +
          `${patchCount} cut-out ${patchCount === 1 ? "patch" : "patches"} on top ` +
          `(an accent bar, a dashed line or an icon that nothing else covers).`
      );
    }

    const roleCounts: Record<string, number> = {};
    for (const e of withRoles) roleCounts[e.role] = (roleCounts[e.role] ?? 0) + 1;

    return {
      content: [{
        type: "text",
        text: JSON.stringify({
          outPath: out,
          bytes: bytes.length,
          source: { width: det.width, height: det.height },
          elements: withRoles.length,
          demoted: det.demoted,
          patched: det.patched,
          rasterAssets: sliced.parts.length,
          animations: built.spec.animations?.map((an) => an.name) ?? [],
          stateMachines: (Array.isArray(built.spec.stateMachine)
            ? built.spec.stateMachine
            : built.spec.stateMachine ? [built.spec.stateMachine] : []).map((sm) => sm.name),
          roleCounts,
          warnings,
          next: "Render it with riv_render_gif or open it in riv_studio.",
        }, null, 1),
      }],
    };
  })
);

// ---- riv_setup -----------------------------------------------------------
// 同梱スキルをクライアント環境へコピーする。MCPのツール許可プロンプトが
// そのまま「確認だけされて任意」のUXになる（勝手には書き込まれない）。
registerTool(
  "riv_setup",
  {
    title: "Install the bundled rive-design-guidelines skill into this environment",
    description: "Install the bundled rive-design-guidelines skill into .claude/skills (project or user scope) so the design workflow auto-triggers. Idempotent.",
    inputSchema: {
      scope: z.enum(["project", "user"]).optional().describe("project = <projectDir>/.claude/skills (default), user = ~/.claude/skills"),
      projectDir: z.string().optional().describe("Project root for scope=project (default current working directory)"),
    },
  },
  wrap(async ({ scope, projectDir }: { scope?: "project" | "user"; projectDir?: string }) => {
    const srcDir = join(dirname(fileURLToPath(import.meta.url)), "..", "skills");
    if (!existsSync(srcDir)) return err(`Bundled skills directory not found at ${srcDir}`);
    const destBase =
      (scope ?? "project") === "user"
        ? join(homedir(), ".claude", "skills")
        : join(projectDir ? safePath(projectDir) : process.cwd(), ".claude", "skills");
    const copied: string[] = [];
    const copyDir = (from: string, to: string) => {
      mkdirSync(to, { recursive: true });
      for (const entry of readdirSync(from, { withFileTypes: true })) {
        const f = join(from, entry.name);
        const t = join(to, entry.name);
        if (entry.isDirectory()) copyDir(f, t);
        else {
          copyFileSync(f, t);
          copied.push(t);
        }
      }
    };
    copyDir(srcDir, destBase);
    return {
      content: [{
        type: "text",
        text:
          `Installed ${copied.length} skill file(s) to ${destBase}:\n${copied.map((c) => `- ${c}`).join("\n")}\n` +
          `The skill auto-triggers on future non-trivial Rive design work (it may require restarting the client session to be picked up).`,
      }],
    };
  })
);

// ---- prompts -------------------------------------------------------------
server.registerPrompt(
  "rive-design-guidelines",
  {
    title: "Rive design quality guidelines",
    description:
      "Guidelines for producing polished, non-\"AI-generated-looking\" .riv output with riv_create — color, gradients, easing semantics, organic curves, rigging.",
  },
  () => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `When building a scene with riv_create, aim for the quality of a modern SaaS product or game UI, not flat placeholder shapes.

**Mandatory workflow for any non-trivial scene**:
1. \`riv_design_tokens\` (seed/mood/scheme) → use ONLY the returned palette/gradients/durations/easings/spacing. Never invent raw hex colors or ad-hoc durations.
2. **Ingest professional artwork — do NOT free-draw illustrative art.** Characters/objects/icons must come from a pro source: \`riv_asset_search\` (Iconify, needs network), \`riv_import_svg\` (Figma/Illustrator exports, or npm SVG sets when network is limited: \`npm pack @twemoji/svg\` CC-BY 4.0, \`@mdi/svg\`, \`@tabler/icons\`), or \`riv_decompile\` (remix pro-made .riv art + its hand-tuned animation tracks). Hand-drawn primitives are for backgrounds/panels/particles only. **Respect the asset's viewpoint**: state its facing direction & perspective (side/isometric/front) before animating — movers travel toward their own visual front, and the whole scene keeps ONE consistent perspective (isometric art never sits on a flat side-view ground).
3. \`riv_create\` — express motion with \`presets\` (pop-in, rise-in+stagger, float, breathing, …) instead of hand-authored keyframes wherever a preset fits; hand-keyframe only what presets can't express. Icon micro-animation recipe: riv_asset_search icon → \`spin\` (loader) / \`pop-in\`·\`tada\` (success) / \`shake\` (error) / \`glow-pulse\` (notification) / stroke-trim draw-on.
4. \`riv_critique\` — read the filmstrip (time left→right), onion skin (motion trails) and motion report (displacement vectors), check every mover's direction against its artwork's facing, score the 7-axis checklist, fix anything below 4 with riv_edit or a regenerate, and re-run. Iterate at least twice.

Craft knowledge for the parts you author by hand:
- **Color**: no saturated primaries (#FF0000-style). Use \`fill.gradient\` on hero shapes far more often than flat \`fill.color\`.
- **Organic curves**: \`shapes[].points[].cubic: { rotation, distance }\` turns a vertex into a bezier handle. 4-point circle: points at 0/90/180/270°, \`cubic.rotation\` along the tangent, \`distance ≈ radius * 0.5523\`. Use for blobs and organic forms — never chains of straight segments.
- **Easing semantics**: a keyframe's \`easing\` describes the motion *arriving at* that keyframe, so it goes on the later keyframe (first keyframe easing has no effect). Enters decelerate (\`emphasized-decel\`/\`ease-out\`), exits accelerate (\`emphasized-accel\`/\`ease-in\`), back-and-forth is \`ease-in-out\`, springy pop-ins are \`elastic-out\` (optional \`amplitude\`/\`period\`). Never leave transform tracks all-linear — riv_lint flags this as motion-robotic.
- **Physics bake**: prefer \`bake: { type: "pendulum"|"wind"|"spring"|"gravity", ... }\` for anything that sways, drops, or bounces.
- **Rigging**: chain \`bones\`/RootBone with \`mesh.bones\` skinning for anything that bends; add \`constraints: [{type:"ik"}]\` for reaching/pointing instead of hand-animating bone rotations.
- **Known limitation**: \`fill.feather\`/\`stroke.feather\` writes correctly but is NOT rendered by this server's Canvas2D preview pipeline — only Rive's GPU renderer shows it.`,
        },
      },
    ],
  })
);

// ---- first experience (v0.13 foundation) --------------------------------
registerTool("riv_quick_create", {
  title:"Create and validate a Rive animation from a template or scene",
  description: "Create a validated .riv from one template (customizable) or scene; preview or save. batch+outDir builds many templates with a contact sheet. register saves a scene as a custom my-* template (no text or file references).",
  inputSchema:quickCreateSchema.shape,
}, wrap(async (args: any) => {
  if(args.batch||args.outDir){
    const b=await quickCreateBatch(host,args);
    return {content:[{type:"text",text:JSON.stringify(b.report)},{type:"image",data:b.sheet,mimeType:"image/png"}]};
  }
  const result=await quickCreate(host,args);
  return {content:[
    {type:"text",text:JSON.stringify(result.report,null,2)},
    {type:"image",data:result.filmstrip,mimeType:"image/png"},
    {type:"image",data:result.onion,mimeType:"image/png"},
    ...result.behaviorFrames.map(data=>({type:"image" as const,data,mimeType:"image/png"})),
  ]};
}));
registerTool("riv_doctor", {
  title:"Diagnose rive-mcp installation",
  description: "Diagnose the local setup: Node, browser, WASM assets, ports, runtime rendering. Read-only; full mode renders a sample.",
  inputSchema:{
    mode:z.enum(["basic","full"]).optional(),
    checkStudio:z.boolean().optional(),
    checkRender:z.boolean().optional(),
    checkNetwork:z.boolean().optional(),
    studioPort:z.number().int().min(1).max(65535).optional(),
    fix:z.boolean().optional().describe("Install Chromium if no browser is found"),
  },
  outputSchema:output({status:z.string(),checks:list(),exitCode:z.number()}),
}, wrap(async (args: any) => {
  const result=await doctor(args);
  return jsonResult(result,2);
}));

// ---- riv_preview (MCP Apps) ---------------------------------------------
registerTool(
  "riv_preview",
  {
    title: "Show a .riv in the chat",
    description: "Show a .riv to the user: an interactive player (inputs, scrubbing) in chat apps that support MCP Apps, a still image elsewhere.",
    inputSchema: {
      path: z.string().describe(".riv path"),
      artboard: z.string().optional().describe("Artboard (default first)"),
      stateMachine: z.string().optional().describe("State machine (default first; overrides animation)"),
      animation: z.string().optional().describe("Animation"),
      time: z.number().min(0).max(60).optional().describe("Start paused at this time, seconds"),
    },
  },
  wrapRender(async (a: { path: string; artboard?: string; stateMachine?: string; animation?: string; time?: number }) => {
    const { bytes, abs } = loadRiv(a.path);
    const info = await host.inspect(bytes);
    const ab = a.artboard ? info.artboards.find((x) => x.name === a.artboard) : info.artboards[0];
    if (!ab) throw new Error(a.artboard ? `Artboard not found: ${a.artboard}` : `No artboards in ${abs}`);
    if (a.stateMachine && !ab.stateMachines.some((x) => x.name === a.stateMachine)) throw new Error(`State machine not found: ${a.stateMachine}`);
    if (!a.stateMachine && a.animation && !ab.animations.some((x) => x.name === a.animation)) throw new Error(`Animation not found: ${a.animation}`);
    const stateMachine = a.stateMachine ?? (a.animation ? undefined : ab.stateMachines[0]?.name);
    const r = await host.renderFrames(bytes, {
      artboard: ab.name, stateMachine, animation: stateMachine ? undefined : a.animation ?? ab.animations[0]?.name,
      startTime: a.time ?? 0.4, frameCount: 1, width: Math.min(480, Math.max(1, Math.round(ab.width))), format: "png",
    });
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            file: abs, artboard: ab.name, size: [ab.width, ab.height], showing: stateMachine ?? a.animation ?? ab.animations[0]?.name ?? null,
            animations: ab.animations.map((x) => x.name),
            stateMachines: ab.stateMachines.map((x) => ({ name: x.name, inputs: x.inputs.map((i) => `${i.name}:${i.type}`) })),
          }),
        },
        { type: "image", data: r.frames[0], mimeType: "image/png" },
      ],
    };
  })
);

const previewData = registerTool(
  "riv_preview_data",
  {
    title: "Preview data",
    description: "Used by the preview view to read the .riv or server-rendered frames.",
    inputSchema: {
      mode: z.enum(["file", "frames"]),
      path: z.string(),
      offset: z.number().int().min(0).optional(),
      artboard: z.string().optional(),
      stateMachine: z.string().optional(),
      animation: z.string().optional(),
      inputs: z.array(z.object({ input: z.string(), value: z.union([z.boolean(), z.number(), z.null()]).optional() })).max(20).optional(),
    },
    _meta: { ui: { resourceUri: PREVIEW_URI, visibility: ["app"] } },
  },
  wrap(async (a: PreviewDataInput) => {
    const { bytes } = loadRiv(a.path);
    return { content: a.mode === "file" ? fileChunk(bytes, a.offset) : await previewFrames(host, bytes, a) };
  })
);
if (previewData) {
  const view = server.registerResource("rive-preview", PREVIEW_URI, { title: "Rive preview", mimeType: PREVIEW_MIME }, async () => ({
    contents: [{ uri: PREVIEW_URI, mimeType: PREVIEW_MIME, text: previewHtml(PACKAGE_VERSION), _meta: { ui: { prefersBorder: true } } }],
  }));
  // 表示できないクライアントには、画面専用のツールもUIの宣言も見せない。
  // update() は変更通知を送るため使わず、一覧を最初に渡す前に値だけ変える
  previewData.enabled = view.enabled = false;
  server.server.oninitialized = () => {
    if (!supportsPreview(server.server.getClientCapabilities())) return;
    previewData.enabled = view.enabled = true;
    for (const tool of previewTools) tool._meta = { ...tool._meta, ui: { resourceUri: PREVIEW_URI }, "ui/resourceUri": PREVIEW_URI };
  };
}

// ---- startup -----------------------------------------------------------
let cliWorkspace:string|undefined;
function cleanupCliWorkspace(){
  if(cliWorkspace){try{rmSync(cliWorkspace,{recursive:true,force:true});}catch{/* best effort */}cliWorkspace=undefined;}
}
// A hard stop skips signal handlers (on Windows a child's SIGTERM is a hard kill), so the workspace
// can outlive its process. Each workspace records its owner pid; the next `studio` start removes
// workspaces whose owner is gone. A workspace with no pid file is removed only after 10 minutes.
function sweepStaleCliWorkspaces(){
  const tmp=tmpdir();
  for(const name of readdirSync(tmp)){
    if(!name.startsWith("rive-mcp-cli-"))continue;
    const dir=join(tmp,name);
    let alive=false;
    try{
      const pid=Number(readFileSync(join(dir,"owner.pid"),"utf8"));
      if(!Number.isInteger(pid)||pid<=0)continue;
      try{process.kill(pid,0);alive=true;}catch(e){alive=(e as NodeJS.ErrnoException).code==="EPERM";}
    }catch{
      try{alive=Date.now()-statSync(dir).mtimeMs<10*60*1000;}catch{continue;}
    }
    if(!alive){try{rmSync(dir,{recursive:true,force:true});}catch{/* best effort */}}
  }
}
async function main() {
  if(process.argv[2]==="studio"){
    const args=process.argv.slice(3);
    let port=8787,path:string|undefined;
    for(let i=0;i<args.length;i++){
      const flag=args[i];
      if(flag==="--help"){console.log("Usage: rive-mcp studio [--port 8787] [--path file.riv]");return;}
      if((flag!=="--port"&&flag!=="--path")||!args[i+1]||args[i+1].startsWith("--"))throw Error("Usage: rive-mcp studio [--port 8787] [--path file.riv]");
      const value=args[++i];
      if(flag==="--port")port=Number(value);else path=resolve(value);
    }
    if(!Number.isInteger(port)||port<1||port>65535)throw Error("Studio port must be an integer from 1 to 65535");
    if(path)loadRiv(path);
    else{
      // Never let the editor overwrite a packaged sample.
      sweepStaleCliWorkspaces();
      cliWorkspace=mkdtempSync(join(tmpdir(),"rive-mcp-cli-"));
      writeFileSync(join(cliWorkspace,"owner.pid"),String(process.pid));
      path=join(cliWorkspace,"starter.riv");
      copyFileSync(join(dirname(fileURLToPath(import.meta.url)),"..","samples","vehicles.riv"),path);
    }
    const handle=startStudio({rivPath:path,port});
    await handle.ready;
    console.log("Studio: "+handle.url);
    console.log("Open this private link, then choose Templates. Ctrl+C to stop.");
    if(cliWorkspace)console.log("The starter is temporary; download your creations before stopping.");
    return;
  }

  if(process.argv[2]==="verify"){
    const args=process.argv.slice(3);
    const file=args.find(a=>!a.startsWith("--"));
    const flag=(name:string)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
    if(!file||args.includes("--help")){console.log("Usage: rive-mcp verify <file.riv> [--out dir] [--seed n] [--max-cases n] [--strict] [--require-dynamic] [--min-fps n] [--max-js-ms n] [--json]");process.exitCode=args.includes("--help")?0:1;return;}
    const {bytes,abs}=loadRiv(file);
    const num=(name:string)=>{const v=flag(name);return v===undefined?undefined:Number(v);};
    const report=await verifyRiv(host,bytes,abs,{
      seed:num("--seed"),maxCases:num("--max-cases"),
      outDir:safePath(flag("--out")??defaultVerifyOutDir(abs)),
      strict:args.includes("--strict"),requireDynamic:args.includes("--require-dynamic"),
      perfBudget:flag("--min-fps")!==undefined||flag("--max-js-ms")!==undefined
        ?{minFps:num("--min-fps"),maxJsMsPerFrame:num("--max-js-ms")}:undefined,
    }).catch(async(e)=>{
      // 読めないファイルは利用者の入力の問題なので、スタックトレースではなく理由だけを出す
      if(!(e instanceof Error&&e.message.startsWith("This file cannot be read")))throw e;
      console.error("Error: "+e.message);
      process.exitCode=1;
      await host.close();
      return null;
    });
    if(!report)return;
    if(args.includes("--json")) console.log(JSON.stringify(report,null,2));
    else{
      console.log((report.pass?"PASS":"FAIL")+" "+abs+" (errors "+report.summary.errors+", warnings "+report.summary.warnings+", dynamic "+report.dynamic.status+")");
      for(const f of report.findings) console.log(f.severity.toUpperCase()+" "+f.rule+": "+f.message);
      if(report.outputs) console.log("Report: "+report.outputs.html);
    }
    process.exitCode=report.pass?0:1;
    await host.close();
    return;
  }

  if(process.argv[2]==="contract"){
    const args=process.argv.slice(3);
    const file=args.find(a=>!a.startsWith("--"));
    const flag=(name:string)=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined;};
    if(!file||args.includes("--help")){console.log("Usage: rive-mcp contract <file.riv> [--out contract.json] [--check baseline.json] [--lang typescript|swift|kotlin|dart|swiftui|kotlin-compose|react-native] [--json]");process.exitCode=args.includes("--help")?0:1;return;}
    const {bytes,abs}=loadRiv(file);
    const contract=buildContract(bytes,basename(abs));
    const out=flag("--out");
    if(out)writeFileSync(safePath(out),JSON.stringify(contract,null,2)+"\n");
    const baseline=flag("--check");
    const diff=baseline?diffContracts(parseContract(readFileSync(safePath(baseline),"utf8")),contract):null;
    const lang=(flag("--lang")??"typescript") as ContractLanguage;
    if(args.includes("--json"))console.log(JSON.stringify({contract,...(diff?{diff}:{})},null,2));
    else{
      console.log(generateContractCode(contract,lang));
      if(out)console.log("Contract written: "+safePath(out));
      if(diff){
        for(const ch of diff.changes)console.log((ch.breaking?"BREAKING":"ok")+" "+ch.kind+": "+ch.message);
        console.log(diff.breaking?"FAIL breaking contract changes":"PASS no breaking contract changes");
      }
    }
    process.exitCode=diff?.breaking?1:0;
    return;
  }
  if(process.argv[2]==="doctor"||process.argv[2]==="setup"){
    const args=process.argv.slice(3);
    if(args.some(a=>!["--json","--full","--basic","--fix"].includes(a))) throw new Error("Usage: rive-mcp doctor [--full|--basic] [--fix] [--json]  |  rive-mcp setup");
    const result=await doctor({mode:args.includes("--basic")?"basic":"full",fix:process.argv[2]==="setup"||args.includes("--fix")});
    if(process.argv[2]==="setup"&&!args.includes("--json")){
      console.log("Register with Claude Code: claude mcp add --scope user rive -- npx -y rive-mcp-server");
      console.log("Or open the Studio: npx -y rive-mcp-server studio");
    }
    if(args.includes("--json")) console.log(JSON.stringify(result,null,2));
    else for(const c of result.checks) console.log(c.status.toUpperCase()+" "+c.id+": "+c.message+(c.fix?" — "+c.fix:""));
    process.exitCode=result.exitCode;
    return;
  }
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[rive-mcp] server started (stdio)");
}

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    // Clean up even when closing the runtime host fails.
    try {
      stopStudio();
      await host.close();
    } finally {
      cleanupCliWorkspace();
      process.exit(0);
    }
  });
}

main().catch((e) => {
  console.error("[rive-mcp] fatal:", e);
  stopStudio();
  cleanupCliWorkspace();
  process.exit(1);
});
