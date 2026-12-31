// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// Headless Chromium 上で公式 Rive ランタイムをホストする。
// ブラウザ/ページはプロセス内で1度だけ起動しキャッシュする。
import { readRiv, type RivObject } from "./rivBinary.js";
import { parentLoops } from "./rivRefs.js";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type Page } from "playwright-core";
import type { RawRegion } from "./uiDetect.js";
import type { OverlayLabel } from "./uiOverlay.js";
import type { WeightedColor } from "./designTokens.js";
import type { RenderAssessment } from "./uiDetect.js";
import { detectBrowser } from "./browserSetup.js";

const ASSETS_DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), "assets");
const ORIGIN = "http://rive-mcp.local";

export interface InspectResult {
  artboardCount: number;
  artboards: Array<{
    name: string;
    width: number;
    height: number;
    animations: Array<{
      name: string;
      durationFrames: number;
      durationSeconds: number | null;
      fps: number;
      speed: number;
      loop: string;
    }>;
    stateMachines: Array<{
      name: string;
      inputs: Array<{ name: string; type: string; value: boolean | number | null }>;
    }>;
  }>;
}

export interface RenderResult {
  width: number;
  height: number;
  frames: string[]; // base64 (png or rgba)
  states: Array<{ frame: number; states: string[] }>;
}

export interface PlayResult {
  width: number;
  height: number;
  report: Array<Record<string, unknown>>;
  frames: string[]; // base64 png
}

export interface ScenarioExecutionResult {
  width: number;
  height: number;
  initial: {
    statesChanged: string[];
    data: Record<string, unknown> | null;
  };
  steps: Array<{
    index: number;
    type: string;
    statesChanged: string[];
    data: Record<string, unknown> | null;
  }>;
  data: Record<string, unknown> | null;
  screenshot: string | null;
}

export interface VideoResult {
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  durationSeconds: number;
  steps: number;
  estimatedFrames: number;
  byteLength: number;
}

export interface SpriteSheetResult {
  image: string; // base64 png
  width: number;
  height: number;
  cellW: number;
  cellH: number;
  cols: number;
  rows: number;
  count: number;
  fps: number;
}

export interface VisualDiffResult {
  width: number;
  height: number;
  totalPixels: number;
  diffPixels: number;
  matchRate: number;
  threshold: number;
  diffImage: string; // base64 png
}

export interface ScopeJob {
  artboard: string;
  animation?: string;
  stateMachine?: string;
  times?: number[];
  inputs?: Array<{ name: string; value: boolean | number }>;
  /** 変わってよいアニメーション。空なら1画素も変わってはいけない */
  allowed: "all" | string[];
  allowedTime?: [number, number];
}

export interface ScopeJobResult {
  outsideFrames: number;
  outsideChanged: number;
  insideFrames: number;
  insideChanged: number;
  worst: { time: number; pixels: number; image: string | null } | null;
}

async function launchBrowser(): Promise<Browser> {
  const attempts: Array<() => Promise<Browser>> = [];
  const detected = detectBrowser();
  if (detected.found && detected.executablePath) {
    const exe = detected.executablePath;
    attempts.push(() => chromium.launch({ headless: true, executablePath: exe }));
  }
  attempts.push(() => chromium.launch({ headless: true }));
  attempts.push(() => chromium.launch({ headless: true, channel: "chrome" }));
  attempts.push(() => chromium.launch({ headless: true, channel: "msedge" }));

  const errors: string[] = [];
  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (e) {
      errors.push(String(e).split("\n")[0]);
    }
  }
  throw new Error(
    "No Chromium-based browser found. Next step: npx -y rive-mcp-server doctor --fix\n" +
      errors.join("\n")
  );
}

// 1 回の再生や読み取りは、重いファイルでも数秒で終わる。動画や連番の書き出しは長くなりうるので 10 分
const LIMIT_MS: Record<string, number> = { inspect: 60_000, playStateMachine: 60_000, boneWorldAt: 60_000 };

class TimeLimitError extends Error {}

const playable = new WeakSet<Buffer>();
function assertPlayable(bytes: Buffer): Buffer {
  if (playable.has(bytes)) return bytes;
  let objects: RivObject[] = [];
  try {
    objects = readRiv(bytes, { tolerant: true }).objects;
  } catch {
    // 読めないファイルの説明は、ランタイムの読み込み失敗に任せる
  }
  const starts = objects.flatMap((o, i) => (o.typeName === "Artboard" ? [i] : []));
  for (const [i, start] of starts.entries()) {
    const at = parentLoops(objects, start, starts[i + 1] ?? objects.length)[0];
    if (at !== undefined) throw new Error(`Object #${objects[at].index} (${objects[at].typeName}) is its own ancestor through parentId. Playing this file would hang the Rive runtime, so it was not opened`);
  }
  playable.add(bytes);
  return bytes;
}

export class RiveHost {
  private browser: Browser | null = null;
  private page: Page | null = null;
  private starting: Promise<Page> | null = null;
  private pageScript: string;
  /** ページごとの実行中の呼び出し数。使えなくなったページは、これが 0 になってから閉じる */
  private busy = new Map<Page, number>();
  private used = new WeakSet<Page>();
  private spoiled = new WeakSet<Page>();
  private launching: Promise<Browser> | null = null;

  constructor(pageScript: string) {
    this.pageScript = pageScript;
  }

  private async openPage(): Promise<Page> {
    const runtimeJs = readFileSync(join(ASSETS_DIR, "canvas_advanced.mjs"), "utf8");
    const wasm = readFileSync(join(ASSETS_DIR, "rive.wasm"));
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script type="module">${this.pageScript}</script></body></html>`;

    if (!this.browser?.isConnected()) {
      this.launching ??= launchBrowser().finally(() => {
        this.launching = null;
      });
      this.browser = await this.launching;
    }
    const context = await this.browser.newContext();
    await context.route(`${ORIGIN}/**`, (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return route.fulfill({ contentType: "text/html", body: html });
      }
      if (url.pathname === "/canvas_advanced.mjs") {
        return route.fulfill({ contentType: "text/javascript", body: runtimeJs });
      }
      if (url.pathname.endsWith(".wasm")) {
        return route.fulfill({ contentType: "application/wasm", body: wasm });
      }
      return route.fulfill({ status: 404, body: "not found" });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    page.on("pageerror", (err) => console.error("[rive-mcp page error]", err.message));
    await page.goto(`${ORIGIN}/`);
    await page.waitForFunction("window.__riveReady === true", null, { timeout: 30_000 });
    return page;
  }

  async getPage(): Promise<Page> {
    if (this.page && !this.page.isClosed()) return this.page;
    if (!this.starting) {
      this.starting = this.openPage().then((page) => (this.page = page)).finally(() => {
        this.starting = null;
      });
    }
    return this.starting;
  }

  /** .riv は Buffer のまま渡す（開くと止まるファイルをここで断る）。画像などは base64 の文字列で渡す */
  private async call<T>(method: string, data: Buffer | string, opts: unknown): Promise<T> {
    const b64 = typeof data === "string" ? data : assertPlayable(data).toString("base64");
    const page = await this.getPage();
    const fresh = !this.used.has(page);
    this.used.add(page);
    try {
      return await this.runOn<T>(page, method, b64, opts);
    } catch (e) {
      // 前に開いた壊れたファイルのせいで失敗したのかもしれない。何も開いていないページで 1 回だけ確かめる
      if (fresh || e instanceof TimeLimitError) throw e;
      const clean = await this.openPage();
      this.used.add(clean);
      const result = await this.runOn<T>(clean, method, b64, opts);
      if (!this.page) this.page = clean;
      else if (this.page !== clean) await clean.context().close().catch(() => {});
      return result;
    }
  }

  private async runOn<T>(page: Page, method: string, b64: string, opts: unknown): Promise<T> {
    this.busy.set(page, (this.busy.get(page) ?? 0) + 1);
    try {
      return await this.withLimit(this.run<T>(page, method, b64, opts), LIMIT_MS[method] ?? 600_000);
    } catch (e) {
      // 壊れた .riv で落ちた wasm は、同じページで次に開く正常なファイルまで落とす。失敗したページは使い回さない
      this.spoiled.add(page);
      if (this.page === page) this.page = null;
      throw e;
    } finally {
      const left = this.busy.get(page)! - 1;
      if (left) this.busy.set(page, left);
      else {
        this.busy.delete(page);
        if (this.spoiled.has(page)) await page.context().close().catch(() => {});
      }
    }
  }

  /** 止まったページは閉じる命令にも答えないので、ブラウザごと終わらせて次の呼び出しで起動し直す */
  private withLimit<T>(work: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout;
    const limit = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        void this.close();
        reject(new TimeLimitError(`The renderer did not answer within ${ms / 1000} s and was restarted. The file may contain a structure that makes the Rive runtime loop forever`));
      }, ms);
    });
    work.catch(() => {});
    return Promise.race([work, limit]).finally(() => clearTimeout(timer));
  }

  private run<T>(page: Page, method: string, b64: string, opts: unknown): Promise<T> {
    return page.evaluate(
      async ([m, data, o]) => {
        const api = (window as unknown as { riveApi: Record<string, Function> }).riveApi;
        return api[m as string](data, o);
      },
      [method, b64, opts] as const
    ) as Promise<T>;
  }

  inspect(rivBytes: Buffer): Promise<InspectResult> {
    return this.call<InspectResult>("inspect", rivBytes, undefined);
  }

  renderFrames(rivBytes: Buffer, opts: Record<string, unknown>): Promise<RenderResult> {
    return this.call<RenderResult>("renderFrames", rivBytes, opts);
  }

  /** 指定時刻(秒)ごとのボーンのワールド変換（ランタイム評価値）。Studioのボーンオーバーレイと同じ読み取り元 */
  boneWorldAt(
    rivBytes: Buffer,
    opts: { artboard?: string; animation?: string; stateMachine?: string; times: number[]; bones: string[] }
  ): Promise<
    Array<{
      time: number;
      bones: Record<string, { xx: number; xy: number; yx: number; yy: number; tx: number; ty: number; rotation: number; length: number } | null>;
    }>
  > {
    return this.call("boneWorldAt", rivBytes, opts);
  }

  /** 実時間で再生して fps・JS時間・描画命令数を測る */
  perf(rivBytes: Buffer, opts: { artboard?: string; stateMachine?: string; animation?: string; width?: number; height?: number; seconds: number }) {
    return this.call<{
      width: number;
      height: number;
      frames: number;
      fps: number;
      jsMsPerFrame: number;
      perFrame: Record<string, number>;
    }>("perf", rivBytes, opts);
  }

  playStateMachine(rivBytes: Buffer, opts: Record<string, unknown>): Promise<PlayResult> {
    return this.call<PlayResult>("playStateMachine", rivBytes, opts);
  }

  executeScenario(
    rivBytes: Buffer,
    opts: Record<string, unknown>
  ): Promise<ScenarioExecutionResult> {
    return this.call<ScenarioExecutionResult>("executeScenario", rivBytes, opts);
  }

  sliceImage(
    pngBytes: Buffer,
    regions: Array<{ name: string; polygon: Array<[number, number]>; keepInBase?: boolean; matte?: { fg: string; bg: string; space: "srgb" | "linear" } }>
  ): Promise<{
    width: number;
    height: number;
    parts: Array<{ name: string; x: number; y: number; width: number; height: number; png: string }>;
    base: string;
  }> {
    return this.call("sliceImage", pngBytes.toString("base64"), { regions });
  }

  detectUiRegions(
    pngBytes: Buffer,
    opts: { minArea?: number; workingMax?: number }
  ): Promise<{
    width: number;
    height: number;
    regions: RawRegion[];
    sampledColors: WeightedColor[];
  }> {
    return this.call("detectUiRegions", pngBytes.toString("base64"), opts);
  }

  /** 反実仮想判定（uiDetect.ts の detectUiElements から呼ぶ）。ordered は z 順(背面→前面) */
  assessVectorFills(
    pngBytes: Buffer,
    ordered: Array<{ id: number; renderMode: string; rect: [number, number, number, number]; fill?: string; cornerRadius?: number }>,
    delta?: number
  ): Promise<Array<RenderAssessment>> {
    return this.call("assessVectorFills", pngBytes.toString("base64"), { ordered, delta });
  }

  async imageSize(pngBytes: Buffer): Promise<{ width: number; height: number }> {
    return this.call("imageSize", pngBytes.toString("base64"), {});
  }

  async drawOverlay(pngBytes: Buffer, labels: OverlayLabel[]): Promise<Buffer> {
    const b64 = await this.call<string>("drawOverlay", pngBytes.toString("base64"), { labels });
    return Buffer.from(b64, "base64");
  }

  /** テスト用。SVG 文字列を PNG バイト列にする */
  async rasterize(svg: string): Promise<Buffer> {
    const b64 = await this.call<string>("rasterize", Buffer.from(svg, "utf8").toString("base64"), {});
    return Buffer.from(b64, "base64");
  }

  renderVideo(rivBytes: Buffer, opts: Record<string, unknown>): Promise<VideoResult> {
    return this.call<VideoResult>("renderVideo", rivBytes, opts);
  }

  renderSprites(rivBytes: Buffer, opts: Record<string, unknown>): Promise<SpriteSheetResult> {
    return this.call<SpriteSheetResult>("renderSprites", rivBytes, opts);
  }

  async visualDiff(rivBytesA: Buffer, rivBytesB: Buffer, opts: Record<string, unknown>): Promise<VisualDiffResult> {
    return this.call<VisualDiffResult>("visualDiff", rivBytesA, {
      ...opts,
      b64B: assertPlayable(rivBytesB).toString("base64"),
    });
  }

  async scopeCompare(before: Buffer, after: Buffer, opts: { jobs: ScopeJob[]; region?: number[] }): Promise<ScopeJobResult[]> {
    return this.call("scopeCompare", before, { ...opts, b64B: assertPlayable(after).toString("base64") });
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => {});
      this.browser = null;
      this.page = null;
    }
  }
}
