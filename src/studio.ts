// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// rive-mcp Studio: ローカルWebプレビュー/編集サーバー（公式Rive Editor風 3ペイン構成）
// - 左: 階層ツリー / 中央: ステージ+タイムライン / 右: インスペクタ
// - 公式高レベルランタイムでライブプレビュー（リスナー/ポインタ操作もそのまま動く）
// - .riv / シーンJSON のファイル監視 → SSE でホットリロード
// - シーンJSONモード: クリック選択・ドラッグ移動・インスペクタ編集 → 自動再ビルド
// - rivのみモード: /tree で構造展開、/edit（editRiv）で生プロパティ編集
// - 「AIへの指示」ボックス: UIから指示を積む → MCPツール riv_studio_notes で取得
import { safePath } from "./pathGuard.js";
import { createServer, type Server } from "node:http";
import { readFileSync, writeFileSync, existsSync, watch, mkdirSync, mkdtempSync, rmSync, unlinkSync, type FSWatcher } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir, networkInterfaces } from "node:os";
import { createStudioGuard, MAX_BODY_BYTES } from "./studioGuard.js";
import { randomUUID, randomBytes, createHash, timingSafeEqual } from "node:crypto";
import { paintImagesOf, createRiv, pngSize, type SceneSpec } from "./rivWriter.js";
import { readRiv, propInfo, isLayerStateType, type RivObject } from "./rivBinary.js";
import { editRiv, setKeyframeCurve, type EditOp } from "./rivEdit.js";
import { extractAssets, replaceAssetBytes } from "./rivAssets.js";
import { encodeApng } from "./apng.js";
import { encodeGif } from "./gif.js";
import { handleTemplateGallery } from "./studioTemplates.js";
import { I18N, LANG_ORDER, LANG_NAMES } from "./studioI18n.js";
import {
  askAgent,
  AgentError,
  validateAgentConfig,
  validateAgentEndpoint,
  type AgentConfig,
  type AgentMessage,
} from "./agentProviders.js";

const ASSETS_DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), "assets");

export interface StudioOptions {
  rivPath: string;
  scenePath?: string; // シーンJSON（あれば編集→再ビルドUIが有効化）
  port?: number;
  // 読み取り専用のLAN共有。明示したときだけ有効（既定は 127.0.0.1 のみ）
  share?: boolean;
  sharePort?: number; // 既定: port + 1
  shareHost?: string; // 待ち受けるローカルIP。既定: 自動選択したLANのIPv4
}

export interface StudioShareInfo {
  url: string; // トークン入りの読み取り専用URL
  host: string; // 待ち受けアドレス
  port: number;
  alternatives: string[]; // 他のLAN IPで同じ共有を開く場合のURL（host が 0.0.0.0 のときのみ）
}

export interface StudioHandle {
  url: string; // 認証トークン入りの入口 URL（ブラウザで開く）
  authHeader: string; // 同じプロセスから Studio を叩くための Authorization ヘッダ値
  port: number;
  close: () => void;
  /** Resolves only after the editable loopback server is listening. */
  ready: Promise<void>;
  share?: Promise<StudioShareInfo>; // share:true のときだけ。待ち受け開始で解決、失敗で reject
}

export interface StudioNoteContext {
  selection?: string | null; // 選択中オブジェクトの名前/id
  artboard?: string | null;
  animation?: string | null;
  timeSec?: number | null; // タイムライン上の現在時刻（秒）
}

export interface StudioNote {
  text: string;
  time: string; // ISO
  context?: StudioNoteContext; // 任意付加情報（後方互換: 既存フィールドはそのまま）
}

// Studio の Agent パネルは一方通行の投稿箱ではなく会話。
// user = 人間がUIから書いた指示、assistant = AI が riv_studio_notes(reply) で返した結果、
// system = 「受け取りました」等のサーバー由来の状態通知。
export interface StudioChatMessage {
  role: "user" | "assistant" | "system";
  text: string;
  time: string; // ISO
  context?: StudioNoteContext;
}

// シーンJSON内の pngPath / fonts[].path を bytes に解決（シーンファイルの場所基準）
export function resolveSceneAssets(spec: SceneSpec, baseDir: string): void {
  const imageLists = [spec.images ?? [], ...(spec.artboards ?? []).map((a) => a.images ?? [])];
  const shapeLists = [spec.shapes ?? [], ...(spec.artboards ?? []).map((a) => a.shapes ?? [])];
  const pngByPath = new Map<string, Uint8Array>();
  for (const img of [...imageLists.flat(), ...paintImagesOf(shapeLists.flat())]) {
    if (!img.bytes && img.pngPath) {
      const p = safePath(img.pngPath, baseDir);
      if (!existsSync(p)) throw new Error(`Image file not found: ${p}`);
      let bytes = pngByPath.get(p);
      if (!bytes) pngByPath.set(p, (bytes = new Uint8Array(readFileSync(p))));
      img.bytes = bytes;
    }
  }
  for (const font of spec.fonts ?? []) {
    if (!font.bytes) {
      const p = font.path ? safePath(font.path, baseDir) : join(ASSETS_DIR, "inter.ttf");
      if (!existsSync(p)) throw new Error(`Font file not found: ${p}`);
      font.bytes = new Uint8Array(readFileSync(p));
    }
  }
}

// /tree: .riv を構造ツリーに変換（rivのみモードの階層/インスペクタ用）
// アートボード内ローカルindex（parentId の参照先）はブロック内の全オブジェクトで数える
const TREE_SKIP =
  /^(Keyed|KeyFrame|Cubic|LinearAnimation|StateMachine|AnimationState|EntryState|AnyState|ExitState|StateTransition|Transition|Blend|Listener|Backboard|FileAsset|ImageAsset|FontAsset|FileAssetContents|MeshVertex|Weight|Tendon|CustomProperty)/;

function buildTreeJson(bytes: Uint8Array): unknown {
  const dump = readRiv(bytes, { tolerant: true });
  const artboards: Array<Record<string, unknown>> = [];
  let ab: Record<string, unknown> | null = null;
  let localIndex = 0;
  for (const o of dump.objects) {
    if (o.typeName === "Artboard") {
      ab = {
        name: o.properties.name ?? `Artboard ${artboards.length}`,
        width: o.properties.width ?? 500,
        height: o.properties.height ?? 500,
        index: o.index,
        nodes: [] as unknown[],
      };
      artboards.push(ab);
      localIndex = 0;
      continue;
    }
    if (!ab) continue;
    localIndex++;
    if (TREE_SKIP.test(o.typeName)) continue;
    // raw プロパティから編集可能な値と型を抽出
    const props: Array<{ name: string; value: unknown; kind: string }> = [];
    for (const rp of o.raw) {
      const info = propInfo(rp.key);
      if (!info) continue;
      let kind = "number";
      let value = rp.value;
      const dt = info.type.toLowerCase();
      if (dt === "color") {
        kind = "color";
        const v = Number(rp.value) >>> 0;
        value = "#" + [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((x) => x.toString(16).padStart(2, "0")).join("");
      } else if (dt === "string") kind = "string";
      else if (dt === "bool") kind = "bool";
      else if (dt === "bytes") continue;
      props.push({ name: info.name, value, kind });
    }
    (ab.nodes as unknown[]).push({
      index: o.index, // グローバルindex（/edit の対象指定に使う）
      local: localIndex,
      type: o.typeName,
      name: o.properties.name ?? null,
      parentId: o.properties.parentId ?? null,
      props,
    });
  }
  return { artboards };
}

// /anim: 指定アートボード/アニメーションのトラック+キーフレーム+補間器をJSON化（rivのみモードのカーブエディタ用）
// KeyFrame の interpolationType/interpolatorId は「そのフレームから次フレームへの区間」に適用される
// ため、UI上「キーフレームkへ向かう区間」として提示する値は
// 直前キーフレームの生プロパティから読む（editTargetIndex = 直前キーフレームのグローバルindex）。
// 先頭キーフレームには入ってくる区間が無いため editTargetIndex は null。
const KEYFRAME_LIKE = new Set(["KeyFrameDouble", "KeyFrameColor", "KeyFrameId", "KeyFrameBool", "KeyFrameString", "KeyFrameUint", "KeyFrameInt"]);
function buildAnimJson(bytes: Uint8Array, artboardName: string, animationName: string): unknown | null {
  const dump = readRiv(bytes, { tolerant: true });
  const objs = dump.objects; // 配列position === .index（readRivは欠番なく逐次採番）
  const abPos = objs.findIndex((o) => o.typeName === "Artboard" && (o.properties.name ?? "") === artboardName);
  if (abPos === -1) return null;
  let abEnd = objs.length;
  for (let i = abPos + 1; i < objs.length; i++) {
    if (objs[i].typeName === "Artboard") { abEnd = i; break; }
  }
  let animPos = -1;
  for (let i = abPos + 1; i < abEnd; i++) {
    if (objs[i].typeName === "LinearAnimation" && objs[i].properties.name === animationName) { animPos = i; break; }
  }
  if (animPos === -1) return null;
  let blockEnd = abEnd;
  for (let i = animPos + 1; i < abEnd; i++) {
    if (objs[i].typeName === "LinearAnimation" || objs[i].typeName === "StateMachine") { blockEnd = i; break; }
  }
  const anim = objs[animPos];
  const interpKeyName = (o: RivObject) => {
    if (o.typeName === "CubicEaseInterpolator" || o.typeName === "CubicInterpolator" || o.typeName === "CubicInterpolatorComponent") {
      return { kind: "cubic", index: o.index, x1: o.properties.x1, y1: o.properties.y1, x2: o.properties.x2, y2: o.properties.y2 };
    }
    if (o.typeName === "ElasticInterpolator") {
      return { kind: "elastic", index: o.index, amplitude: o.properties.amplitude, period: o.properties.period, easingValue: o.properties.easingValue };
    }
    return { kind: "unknown", index: o.index, type: o.typeName };
  };
  const tracks: unknown[] = [];
  let i = animPos + 1;
  while (i < blockEnd) {
    if (objs[i].typeName !== "KeyedObject") { i++; continue; }
    const ko = objs[i];
    const kp = objs[i + 1];
    if (!kp || kp.typeName !== "KeyedProperty") { i++; continue; }
    const objectIdLocal = ko.properties.objectId as number | undefined;
    const targetObj = objectIdLocal !== undefined ? objs[abPos + objectIdLocal] : undefined;
    const propertyKey = kp.properties.propertyKey as number | undefined;
    const propInfoRes = propertyKey !== undefined ? propInfo(propertyKey) : null;
    let j = i + 2;
    const kfPositions: number[] = [];
    while (j < blockEnd && KEYFRAME_LIKE.has(objs[j].typeName)) { kfPositions.push(j); j++; }
    kfPositions.sort((a, b) => ((objs[a].properties.frame as number) ?? 0) - ((objs[b].properties.frame as number) ?? 0));
    const keyframes = kfPositions.map((pos, idx) => {
      const o = objs[pos];
      const prevPos = idx > 0 ? kfPositions[idx - 1] : null;
      let editTargetIndex: number | null = null;
      let segment: unknown = null;
      if (prevPos !== null) {
        const prevObj = objs[prevPos];
        editTargetIndex = prevObj.index;
        const it = (prevObj.properties.interpolationType as number | undefined) ?? 1;
        let interpolator: unknown = null;
        if (it === 2) {
          const localId = prevObj.properties.interpolatorId as number | undefined;
          const interpObj = localId !== undefined ? objs[abPos + localId] : undefined;
          if (interpObj) interpolator = interpKeyName(interpObj);
        }
        segment = { interpolationType: it, interpolator };
      }
      return {
        index: o.index,
        frame: (o.properties.frame as number) ?? 0,
        kind: o.typeName,
        value: o.properties.value ?? null,
        editTargetIndex,
        segment,
      };
    });
    tracks.push({
      targetIndex: targetObj?.index ?? null,
      targetName: (targetObj?.properties?.name as string | undefined) ?? null,
      targetType: targetObj?.typeName ?? null,
      propertyKey: propertyKey ?? null,
      propertyName: propInfoRes?.name ?? (propertyKey !== undefined ? `prop#${propertyKey}` : "?"),
      keyframes,
    });
    i = j;
  }
  return {
    fps: anim.properties.fps ?? 60,
    duration: anim.properties.duration ?? 60,
    loop: anim.properties.loopValue ?? 1,
    tracks,
  };
}

// /sm: 全アートボード×ステートマシンをノードグラフ用JSONへ変換（SMグラフビュー用）
// state id 採番: Entry=0/Any=1/Exit=2固定、以降はAnimationState/BlendState1DInputの出現順(3~)。
// source=直前に書いたstate、target=stateToId。rivLint.ts の lintStateMachinesAndKeyframes と同一の
// トラバース規約（docs/riv-format.md の参照semantics表で検証済み）。
// リント連動: 到達不能state(unreachable)・条件/exitTime無しの自己遷移(selfLoopRisk)はここで判定して埋め込む。
const CONDITION_OP_LABELS = ["==", "!=", "<=", ">=", "<", ">"];
function conditionOpLabel(op: unknown): string {
  return typeof op === "number" && CONDITION_OP_LABELS[op] !== undefined ? CONDITION_OP_LABELS[op] : "?";
}

export function buildSmJson(bytes: Uint8Array): unknown {
  const dump = readRiv(bytes, { tolerant: true });
  const artboards: Array<Record<string, unknown>> = [];

  let abName = "";
  let abStateMachines: Array<Record<string, unknown>> = [];
  let inAb = false;
  let animNames: string[] = [];

  let smName = "";
  let smInputs: Array<{ name: string; type: string }> = [];
  let smLayers: Array<Record<string, unknown>> = [];
  let inSm = false;
  let declaringInputs = false;

  let layerName = "";
  let layerCounter = 0;
  let inLayer = false;
  let stateCounter = 3;
  let states: Array<Record<string, unknown>> = [];
  let currentStateIdx: number | null = null;
  let incoming = new Map<number, number>();
  let transitions: Array<Record<string, unknown>> = [];
  let lastTransition: Record<string, unknown> | null = null;

  const finalizeLayer = () => {
    if (!inLayer) return;
    for (const s of states) {
      // Entry は入口・Any は常時有効・Exit は終端なので到達不能判定の対象外
      if (s.kind === "EntryState" || s.kind === "AnyState" || s.kind === "ExitState") continue;
      s.unreachable = (incoming.get(s.id as number) ?? 0) === 0;
    }
    for (const tr of transitions) {
      const conds = tr.conditions as unknown[];
      tr.selfLoopRisk = tr.source === tr.target && conds.length === 0 && !tr.hasExitTime;
    }
    smLayers.push({ name: layerName, states, transitions });
    inLayer = false;
  };
  const finalizeSm = () => {
    finalizeLayer();
    if (inSm) abStateMachines.push({ name: smName, inputs: smInputs, layers: smLayers });
    inSm = false;
    declaringInputs = false;
  };
  const finalizeAb = () => {
    finalizeSm();
    if (inAb) artboards.push({ name: abName, stateMachines: abStateMachines });
    inAb = false;
  };

  for (const o of dump.objects) {
    if (o.typeName === "Artboard") {
      finalizeAb();
      abName = (o.properties.name as string) ?? `Artboard ${artboards.length}`;
      abStateMachines = [];
      animNames = [];
      inAb = true;
      continue;
    }
    if (!inAb) continue;
    if (o.typeName === "LinearAnimation") {
      animNames.push((o.properties.name as string) ?? `animation${animNames.length}`);
      continue;
    }
    if (o.typeName === "StateMachine") {
      finalizeSm();
      smName = (o.properties.name as string) ?? "StateMachine";
      smInputs = [];
      smLayers = [];
      layerCounter = 0;
      inSm = true;
      declaringInputs = true;
      continue;
    }
    if (!inSm) continue;
    if (declaringInputs && ["StateMachineBool", "StateMachineNumber", "StateMachineTrigger"].includes(o.typeName)) {
      smInputs.push({
        name: (o.properties.name as string) ?? `input${smInputs.length}`,
        type: o.typeName.replace("StateMachine", "").toLowerCase(),
      });
      continue;
    }
    if (o.typeName === "StateMachineLayer") {
      finalizeLayer();
      declaringInputs = false;
      layerCounter++;
      layerName = (o.properties.name as string) ?? `Layer ${layerCounter}`;
      inLayer = true;
      // stateToId は「レイヤー内の出現順」。Entry/Any/Exit も同じ列に並ぶので
      // 0/1/2 を決め打ちで先頭に置いてはいけない（置くと順序が違うファイルで遷移先が全部ずれる）
      stateCounter = 0;
      states = [];
      currentStateIdx = null;
      incoming = new Map();
      transitions = [];
      lastTransition = null;
      continue;
    }
    if (!inLayer) continue;
    if (isLayerStateType(o.typeName)) {
      currentStateIdx = stateCounter++;
      let name = `state#${currentStateIdx}`;
      let animationName: string | null = null;
      if (o.typeName === "EntryState") name = "Entry";
      else if (o.typeName === "AnyState") name = "Any";
      else if (o.typeName === "ExitState") name = "Exit";
      else if (o.typeName === "AnimationState" && typeof o.properties.animationId === "number") {
        animationName = animNames[o.properties.animationId as number] ?? null;
        if (animationName) name = animationName;
      } else if (o.typeName.startsWith("BlendState")) name = `blend#${currentStateIdx}`;
      states.push({ id: currentStateIdx, kind: o.typeName, name, animationName, objectIndex: o.index });
      continue;
    }
    if (o.typeName === "StateTransition" && currentStateIdx !== null) {
      const target = o.properties.stateToId as number;
      incoming.set(target, (incoming.get(target) ?? 0) + 1);
      const tr = {
        source: currentStateIdx,
        target,
        duration: (o.properties.duration as number) ?? 0,
        exitTime: (o.properties.exitTime as number | undefined) ?? null,
        hasExitTime: o.properties.exitTime !== undefined,
        conditions: [] as unknown[],
        selfLoopRisk: false,
        objectIndex: o.index,
      };
      transitions.push(tr);
      lastTransition = tr;
      continue;
    }
    if (/^Transition(Bool|Number|Trigger)Condition$/.test(o.typeName) && lastTransition) {
      const inputId = o.properties.inputId as number | undefined;
      const input = typeof inputId === "number" ? smInputs[inputId] : undefined;
      (lastTransition.conditions as unknown[]).push({
        inputName: input?.name ?? (typeof inputId === "number" ? `input#${inputId}` : "?"),
        inputType: input?.type ?? "?",
        op: (o.properties.opValue as number | undefined) ?? null,
        opLabel: conditionOpLabel(o.properties.opValue),
        value: o.properties.value ?? null,
      });
      continue;
    }
  }
  finalizeAb();
  return { artboards };
}

// /bones: 全アートボードのボーン階層（Bone/RootBone）+ ワールド変換に必要な祖先ノードをJSON化
// （Web StudioのFKボーン編集オーバーレイ用）。rotation はバイナリ生の値（ラジアン）のまま返す。
// ワールド変換の合成（親チェーンの行列積）はクライアント側で行う（rivWriter.ts の matMul/matTRS と
// 同じ規約: RootBoneは自分のx/yを平行移動→回転、非rootのBoneは親ボーンのtip（親のlength分だけ
// 平行移動）→自分のrotationのみ、を適用してワールド行列を合成する）
function buildBonesJson(bytes: Uint8Array): unknown {
  const dump = readRiv(bytes, { tolerant: true });
  const objs = dump.objects;
  const abPositions: number[] = [];
  objs.forEach((o, i) => {
    if (o.typeName === "Artboard") abPositions.push(i);
  });
  const artboards: Array<Record<string, unknown>> = [];
  for (let a = 0; a < abPositions.length; a++) {
    const abStartPos = abPositions[a];
    const abEndPos = abPositions[a + 1] ?? objs.length;
    const abObj = objs[abStartPos];
    const blockLen = abEndPos - abStartPos;
    const byLocal = (local: number) => (local >= 1 && local < blockLen ? objs[abStartPos + local] : undefined);
    const isBoneType = (ty: string) => ty === "Bone" || ty === "RootBone";

    const boneLocals: number[] = [];
    for (let local = 1; local < blockLen; local++) {
      if (isBoneType(byLocal(local)!.typeName)) boneLocals.push(local);
    }

    // 各ボーンの祖先チェーン（間に挟まるNode等のペアレントも含む）をワールド変換に必要な分だけ収集
    const included = new Set<number>();
    for (const bl of boneLocals) {
      let cur: number | null = bl;
      let guard = 0;
      while (cur !== null && cur !== 0 && !included.has(cur) && guard++ < 128) {
        included.add(cur);
        const o = byLocal(cur);
        const pid = (o?.properties.parentId as number | undefined) ?? 0;
        cur = pid === 0 ? null : pid;
      }
    }

    const nodes = [...included].sort((x, y) => x - y).map((local) => {
      const o = byLocal(local)!;
      const bone = isBoneType(o.typeName);
      const node: Record<string, unknown> = {
        id: local,
        parentId: (o.properties.parentId as number | undefined) ?? 0,
        globalIndex: o.index,
        type: o.typeName,
        name: (o.properties.name as string | undefined) ?? null,
        x: (o.properties.x as number | undefined) ?? 0,
        y: (o.properties.y as number | undefined) ?? 0,
        rotation: (o.properties.rotation as number | undefined) ?? 0,
        scaleX: (o.properties.scaleX as number | undefined) ?? 1,
        scaleY: (o.properties.scaleY as number | undefined) ?? 1,
      };
      if (bone) {
        node.length = (o.properties.length as number | undefined) ?? 0;
        node.isRoot = o.typeName === "RootBone";
      }
      return node;
    });

    artboards.push({
      name: (abObj.properties.name as string | undefined) ?? `Artboard ${a}`,
      width: (abObj.properties.width as number | undefined) ?? 500,
      height: (abObj.properties.height as number | undefined) ?? 500,
      nodes,
    });
  }
  return { artboards };
}

export interface StudioSnapshot {
  id: string;
  name: string;
  time: string; // ISO
  file: string; // snapDir 内の絶対パス
}

let current: {
  server: Server;
  watchers: FSWatcher[];
  port: number;
  notes: StudioNote[];
  chat: StudioChatMessage[];
  notify: (msg: string) => void;
  snapDir: string;
  snapshots: StudioSnapshot[];
  shareServer: Server | null;
  close: () => void;
} | null = null;

export function stopStudio(): void { current?.close(); }

// 同一プロセス内のスタジオから未取得の指示を取り出す（MCPツール用フォールバック）
export function takeStudioNotes(): StudioNote[] | null {
  if (!current) return null;
  const out = current.notes.splice(0, current.notes.length);
  if (out.length) {
    current.chat.push({ role: "system", text: "notes-taken", time: new Date().toISOString() });
    current.notify("notes-taken");
  }
  return out;
}

// AI からの返信を会話に積む（MCPツール用フォールバック。HTTP経路は POST /chat）
export function postStudioReply(text: string): boolean {
  if (!current) return false;
  current.chat.push({ role: "assistant", text, time: new Date().toISOString() });
  current.notify("chat");
  return true;
}

// POSTボディの文字コード復元。正はUTF-8で、strictに通ればそれ以外は絶対に試さない。
// UTF-8として不正だったときだけ、シェル(日本語WindowsのPowerShell=CP932 等)から
// 送られたレガシーエンコーディングを救済する。JSONとして成立したものだけ採用する。
function decodeRequestBody(buf: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    for (const enc of ["shift_jis", "euc-jp", "gbk", "windows-1252"]) {
      try {
        const s = new TextDecoder(enc, { fatal: true }).decode(buf);
        JSON.parse(s);
        return s;
      } catch {
        /* 次の候補へ */
      }
    }
    return buf.toString("utf8");
  }
}

// ---- 読み取り専用のLAN共有 ----------------------------------------------------
// 共有サーバーは編集用サーバーとは別のポート・別のハンドラ。編集用は常に 127.0.0.1 のみ。
// 共有側は「許可リスト方式」: トークンが合い、メソッドが GET で、下の固定パスのときだけ応答する。
// それ以外（/edit /rebuild /notes /chat /api/* /export/* /curve /riv-restore と未知のパス）は全て 403。
// ファイルパスはリクエストから一切受け取らない（読むのは起動時に決めた rivPath と同梱アセットだけ）。
const SHARE_GET_PATHS = new Set(["/", "/rive.js", "/rive.wasm", "/inter.ttf", "/file.riv", "/state", "/tree", "/anim", "/sm", "/bones", "/events"]);
const SHARE_MAX_SSE = 32;
const SHARE_MAX_CONNECTIONS = 64;

interface LanAddress { name: string; address: string }

// 仮想NIC（WSL/Hyper-V/Docker/VPN 等）は共有先として不適なので後回しにし、192.168 > 10 > 172.16-31 の順に選ぶ
export function listLanAddresses(): LanAddress[] {
  const out: Array<LanAddress & { rank: number }> = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== "IPv4" || a.internal) continue;
      const parts = a.address.split(".").map(Number);
      if (parts[0] === 169 && parts[1] === 254) continue; // リンクローカル
      let rank = 3;
      if (parts[0] === 192 && parts[1] === 168) rank = 0;
      else if (parts[0] === 10) rank = 1;
      else if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) rank = 2;
      if (/vethernet|wsl|virtualbox|vmware|docker|hyper-v|tailscale|zerotier|loopback|vpn/i.test(name)) rank += 10;
      out.push({ name, address: a.address, rank });
    }
  }
  out.sort((x, y) => x.rank - y.rank);
  return out.map(({ name, address }) => ({ name, address }));
}

function ownIpv4Addresses(): Set<string> {
  const set = new Set<string>();
  for (const addrs of Object.values(networkInterfaces())) for (const a of addrs ?? []) if (a.family === "IPv4") set.add(a.address);
  return set;
}

function tokenMatches(presented: string, expected: string): boolean {
  // 長さの違いで比較時間が変わらないよう、固定長のハッシュ同士を timingSafeEqual で比べる
  const a = createHash("sha256").update(presented).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function readCookie(header: string | undefined, name: string): string {
  if (!header) return "";
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

// riv_studio_notes など同一プロセスの MCP ツールが、実行中の Studio に認証付きで話しかけるための値
let currentStudioAuth: { port: number; header: string } | null = null;
export function studioAuthHeaders(port: number): Record<string, string> {
  return currentStudioAuth && currentStudioAuth.port === port ? { Authorization: currentStudioAuth.header } : {};
}

export function startStudio(opts: StudioOptions): StudioHandle {
  stopStudio();
  return startStudioSession(opts);
}

// Isolated generated project sessions never replace MCP's current Studio.
function startStudioSession(opts: StudioOptions, temporary?:{dir:string;onClose:()=>void}): StudioHandle {
  const rivPath = resolve(opts.rivPath);
  const scenePath = opts.scenePath ? resolve(opts.scenePath) : undefined;
  const port = opts.port ?? 8787;
  const sseClients = new Set<import("node:http").ServerResponse>();
  const shareClients = new Set<import("node:http").ServerResponse>();
  let shareHost = "";
  let shareUrlHost = "";
  const sharePort = opts.sharePort ?? port + 1;
  const shareToken = opts.share ? randomBytes(24).toString("base64url") : "";
  const lanAddrs = opts.share ? listLanAddresses() : [];
  if (opts.share) {
    if (sharePort === port) throw new Error("sharePort must differ from the Studio port");
    if (opts.shareHost) {
      if (opts.shareHost !== "0.0.0.0" && !ownIpv4Addresses().has(opts.shareHost)) {
        throw new Error(`shareHost ${opts.shareHost} is not an address of this machine`);
      }
      shareHost = opts.shareHost;
    } else if (lanAddrs.length) {
      shareHost = lanAddrs[0].address;
    } else {
      throw new Error("No LAN IPv4 address found for sharing. Connect to a network, or pass shareHost explicitly.");
    }
    shareUrlHost = shareHost === "0.0.0.0" ? (lanAddrs[0]?.address ?? "127.0.0.1") : shareHost;
  }
  const notes: StudioNote[] = [];
  const chat: StudioChatMessage[] = [];
  let agentConfig: AgentConfig | null = null;
  let agentHistory: AgentMessage[] = [];
  let agentBusy = false;
  let agentGeneration = 0;
  const agentControllers = new Set<AbortController>();

  const resetAgent = () => {
    agentGeneration++;
    for (const controller of agentControllers) controller.abort();
    agentControllers.clear();
    agentConfig = null;
    agentHistory = [];
    agentBusy = false;
  };
  // スナップショット履歴: undoとは別に名前付きで .riv 全体をコピー保存する作業ディレクトリ（セッション終了時にrmSync）
  const snapDir = join(tmpdir(), `rive-mcp-studio-${randomUUID()}`);
  const snapshots: StudioSnapshot[] = [];

  const notify = (msg = "reload") => {
    for (const res of sseClients) res.write(`data: ${msg}\n\n`);
    // 共有側にはチャット・指示の通知を流さない（reload だけ）
    if (msg === "reload") for (const res of shareClients) res.write(`data: ${msg}\n\n`);
  };

  const watchers: FSWatcher[] = [];
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let suppressWatch = 0; // /edit・/rebuild 直後の二重リロード抑止
  const watchFile = (p: string) => {
    if (!existsSync(p)) return;
    try {
      const w = watch(p, () => {
        if (Date.now() < suppressWatch) return;
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => notify(), 150);
      });
      watchers.push(w);
    } catch {
      /* watch非対応環境は手動リロード */
    }
  };
  watchFile(rivPath);
  if (scenePath) watchFile(scenePath);

  const guard = createStudioGuard(port);
  let verifyHost: { close(): Promise<void> } | null = null;
  let verifyOutDir: string | null = null;
  let closed=false;
  const children=new Set<StudioHandle>();
  const gallery=handleTemplateGallery(temporary?undefined:async (id,scene,bytes)=>{
    if(closed||children.size>=3)throw Error("project_limit");
    const dir=mkdtempSync(join(tmpdir(),"rive-mcp-project-"));
    let child:StudioHandle|undefined;
    try{
      const output=join(dir,id+".riv"),source=join(dir,id+".scene.json");
      writeFileSync(output,bytes,{flag:"wx"});writeFileSync(source,JSON.stringify(scene,null,2),{flag:"wx"});
      const probe=createServer();
      const childPort=await new Promise<number>((resolveP,rejectP)=>{
        probe.once("error",rejectP);
        probe.listen(0,"127.0.0.1",()=>{
          const address=probe.address();
          if(!address||typeof address==="string"){probe.close();rejectP(Error("No loopback port"));return;}
          const p=address.port;probe.close(e=>e?rejectP(e):resolveP(p));
        });
      });
      if(closed)throw Error("session_closed");
      child=startStudioSession({rivPath:output,scenePath:source,port:childPort},{dir,onClose:()=>{if(child)children.delete(child);}});
      children.add(child);
      await child.ready;
      if(closed)throw Error("session_closed");
      return {url:child.url,temporary:true};
    }catch(e){child?.close();rmSync(dir,{recursive:true,force:true});throw e;}
  });
  if(!temporary)currentStudioAuth={port,header:guard.bearer};
  const server = createServer((req, res) => {
    if (!guard.check(req, res)) return;
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    const send = (status: number, type: string, body: string | Uint8Array) => {
      res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
      res.end(body);
    };
    // チャンク境界でマルチバイト文字が割れるので、必ず全部集めてから一度にデコードする
    const readBody = (cb: (body: string) => void) => {
      const chunks: Buffer[] = [];
      let total = 0;
      req.on("data", (c: Buffer | string) => {
        const b = Buffer.isBuffer(c) ? c : Buffer.from(c, "utf8");
        total += b.length;
        if (total > MAX_BODY_BYTES) {
          // 上限超過: 以降は読まずに切る（巨大 POST によるメモリ枯渇の対策）
          if (!res.headersSent) {
            res.setHeader("Connection", "close"); // クライアントがこの接続を使い回さないようにする
            send(413, "text/plain", "payload too large");
          }
          req.destroy();
          return;
        }
        chunks.push(b);
      });
      req.on("end", () => { if (total <= MAX_BODY_BYTES) cb(decodeRequestBody(Buffer.concat(chunks))); });
    };
    try {
      if (gallery(req,res,url)) return;
      if (url.pathname === "/api/project/close" && req.method === "POST" && temporary) {
        res.once("finish",()=>setImmediate(closeSession));
        return send(200,"application/json",JSON.stringify({ok:true}));
      }
      if (url.pathname === "/agent/config") {
        if (req.method === "GET") {
          return send(200, "application/json; charset=utf-8", JSON.stringify({
            enabled: agentConfig !== null,
            provider: agentConfig?.provider ?? null,
            endpoint: agentConfig?.endpoint ?? null,
            model: agentConfig?.model ?? null,
          }));
        }
        if (req.method === "POST") {
          readBody((body) => {
            try {
              const value = JSON.parse(body);
              if (value?.enabled === false) {
                resetAgent();
                return send(200, "application/json; charset=utf-8",
                  JSON.stringify({ ok: true, enabled: false }));
              }
              if (value?.enabled !== true) throw new AgentError("invalid_config");
              const config = validateAgentConfig(value);
              const { insecure } = validateAgentEndpoint(config.endpoint);
              if (insecure && value.allowInsecureHttp !== true) {
                throw new AgentError("insecure_http_confirmation_required");
              }
              resetAgent();
              agentConfig = config;
              return send(200, "application/json; charset=utf-8",
                JSON.stringify({ ok: true, enabled: true }));
            } catch (error) {
              const status = error instanceof AgentError ? error.status : 400;
              const code = error instanceof AgentError
                ? error.code : "invalid_config";
              send(status, "application/json; charset=utf-8",
                JSON.stringify({ ok: false, error: code }));
            }
          });
          return;
        }
      }
      if (url.pathname === "/agent/ask" && req.method === "POST") {
        readBody((body) => {
          void (async () => {
            if (!agentConfig) {
              return send(403, "application/json; charset=utf-8",
                JSON.stringify({ ok: false, error: "agent_disabled" }));
            }
            if (agentBusy) {
              return send(409, "application/json; charset=utf-8",
                JSON.stringify({ ok: false, error: "agent_busy" }));
            }
            let text: string;
            let spec: unknown;
            try {
              const value = JSON.parse(body);
              if (
                typeof value?.text !== "string" ||
                !value.text.trim() || value.text.length > 16000
              ) {
                throw new AgentError("invalid_messages");
              }
              text = value.text.trim();
              // The authoritative document is read on the server, not supplied by the model.
              spec = scenePath && existsSync(scenePath)
                ? JSON.parse(readFileSync(scenePath, "utf8"))
                : existsSync(rivPath)
                  ? buildTreeJson(new Uint8Array(readFileSync(rivPath)))
                  : { artboards: [] };
            } catch {
              return send(400, "application/json; charset=utf-8",
                JSON.stringify({ ok: false, error: "invalid_messages" }));
            }
            const config = agentConfig;
            const generation = agentGeneration;
            const controller = new AbortController();
            agentControllers.add(controller);
            agentBusy = true;
            try {
              const history: AgentMessage[] = [
                ...agentHistory.slice(-28),
                { role: "user", content: text },
              ];
              const result = await askAgent(config, history, spec, controller.signal);
              if (generation !== agentGeneration || !agentConfig) {
                throw new AgentError("agent_disabled", 403);
              }
              agentHistory = [
                ...history,
                { role: "assistant" as const, content: result.text },
              ].slice(-28);
              const now = new Date().toISOString();
              chat.push({ role: "user", text, time: now });
              chat.push({ role: "assistant", text: result.text, time: now });
              notify("chat");
              send(200, "application/json; charset=utf-8", JSON.stringify({
                ok: true,
                text: result.text,
                usage: result.usage,
              }));
            } catch (error) {
              const status = error instanceof AgentError ? error.status : 502;
              const code = error instanceof AgentError
                ? error.code : "provider_unavailable";
              send(status, "application/json; charset=utf-8",
                JSON.stringify({ ok: false, error: code }));
            } finally {
              agentControllers.delete(controller);
              if (generation === agentGeneration) agentBusy = false;
            }
          })();
        });
        return;
      }
      if (url.pathname === "/") {
        return send(200, "text/html; charset=utf-8", temporary?STUDIO_HTML.replace('<div class="ab-right">','<div class="ab-right"><span class="badge" data-i18n="tempProjectNotice"></span><button class="mini" id="saveTempProject" data-i18n="saveTempProject" onclick="const a=document.createElement(\'a\');a.href=\'/file.riv\';a.download=\'generated.riv\';a.click()"></button><button class="mini" id="closeTempProject" data-i18n="closeTempProject" onclick="if(confirm(t(\'closeTempConfirm\')))fetch(\'/api/project/close\',{method:\'POST\'}).then(r=>{if(r.ok){document.body.textContent=t(\'tempProjectClosed\')}})"></button>'):STUDIO_HTML);
      }
      if (url.pathname === "/rive.js") {
        return send(200, "text/javascript", readFileSync(join(ASSETS_DIR, "rive-canvas.js")));
      }
      if (url.pathname === "/rive.wasm") {
        return send(200, "application/wasm", readFileSync(join(ASSETS_DIR, "rive-canvas.wasm")));
      }
      if (url.pathname === "/inter.ttf") {
        return send(200, "font/ttf", readFileSync(join(ASSETS_DIR, "inter.ttf")));
      }
      if (url.pathname === "/file.riv") {
        if (!existsSync(rivPath)) return send(404, "text/plain", "riv not found yet");
        return send(200, "application/octet-stream", readFileSync(rivPath));
      }
      if (url.pathname === "/state") {
        const state: Record<string, unknown> = {
          rivPath,
          rivName: basename(rivPath),
          scenePath: scenePath ?? null,
          pendingNotes: notes.length,
        };
        if (existsSync(rivPath)) {
          const bytes = readFileSync(rivPath);
          const d = readRiv(new Uint8Array(bytes), { tolerant: true });
          state.objects = d.objects.length;
          state.version = `${d.major}.${d.minor}`;
          state.bytes = bytes.length;
        }
        if (scenePath && existsSync(scenePath)) {
          const spec = JSON.parse(readFileSync(scenePath, "utf8")) as SceneSpec;
          state.scene = spec;
          // 画像の natural size（クリック選択・選択枠のbbox計算用）
          const sizes: Record<string, { width: number; height: number }> = {};
          const lists = [spec.images ?? [], ...(spec.artboards ?? []).map((a) => a.images ?? [])];
          for (const img of lists.flat()) {
            try {
              if (img.pngPath) {
                const p = safePath(img.pngPath, dirname(scenePath));
                if (existsSync(p)) sizes[img.id] = pngSize(new Uint8Array(readFileSync(p)));
              }
            } catch {
              /* サイズ不明はUI側で概算 */
            }
          }
          state.imageSizes = sizes;
        }
        return send(200, "application/json; charset=utf-8", JSON.stringify(state));
      }
      if (url.pathname === "/tree") {
        if (!existsSync(rivPath)) return send(404, "application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
        return send(200, "application/json; charset=utf-8", JSON.stringify(buildTreeJson(new Uint8Array(readFileSync(rivPath)))));
      }
      // /anim: カーブエディタ用のトラック+キーフレーム+補間器情報（rivのみモード）
      if (url.pathname === "/anim") {
        if (!existsSync(rivPath)) return send(404, "application/json; charset=utf-8", JSON.stringify({ error: "riv not found" }));
        const artboard = url.searchParams.get("artboard") ?? "";
        const animation = url.searchParams.get("animation") ?? "";
        const data = buildAnimJson(new Uint8Array(readFileSync(rivPath)), artboard, animation);
        if (!data) return send(404, "application/json; charset=utf-8", JSON.stringify({ error: "artboard/animation not found" }));
        return send(200, "application/json; charset=utf-8", JSON.stringify(data));
      }
      // /sm: SMグラフビュー用の全アートボード×ステートマシン構造
      if (url.pathname === "/sm") {
        if (!existsSync(rivPath)) return send(404, "application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
        return send(200, "application/json; charset=utf-8", JSON.stringify(buildSmJson(new Uint8Array(readFileSync(rivPath)))));
      }
      // /bones: ボーンオーバーレイ用の全アートボードのボーン階層（Bone/RootBone + 祖先ノード）
      if (url.pathname === "/bones") {
        if (!existsSync(rivPath)) return send(200, "application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
        return send(200, "application/json; charset=utf-8", JSON.stringify(buildBonesJson(new Uint8Array(readFileSync(rivPath)))));
      }
      if (url.pathname === "/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          Connection: "keep-alive",
        });
        res.write("data: connected\n\n");
        sseClients.add(res);
        req.on("close", () => sseClients.delete(res));
        return;
      }
      // AIへの指示: UIがPOST→積む / MCPツールがGET(consume=1)→取得して消化。
      // 同じ内容は chat にも user 発言として積まれ、Agent パネルに会話として残る。
      // /api/verify: 開いている .riv に riv_verify を実行する。動的探索は
      // ブラウザがある場合のみ（無ければ skipped と正直に返す）。
      if (url.pathname === "/api/verify" && req.method === "POST") {
        if (!existsSync(rivPath)) return send(404, "application/json; charset=utf-8", JSON.stringify({ error: "riv not found" }));
        void (async () => {
          try {
            const [{ verifyRiv }, { RiveHost }, { PAGE_SCRIPT }] = await Promise.all([
              import("./rivVerify.js"), import("./riveHost.js"), import("./pageScript.js"),
            ]);
            if (!verifyHost) verifyHost = new RiveHost(PAGE_SCRIPT);
            if (!verifyOutDir) verifyOutDir = mkdtempSync(join(tmpdir(), "rive-mcp-verify-"));
            const report = await verifyRiv(verifyHost as never, readFileSync(rivPath), rivPath, { outDir: verifyOutDir });
            send(200, "application/json; charset=utf-8", JSON.stringify(report));
          } catch (e) {
            send(500, "application/json; charset=utf-8", JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
          }
        })();
        return;
      }
      if (url.pathname === "/api/contract" && req.method === "GET") {
        if (!existsSync(rivPath)) return send(404, "application/json; charset=utf-8", JSON.stringify({ error: "riv not found" }));
        void (async () => {
          try {
            const { buildContract, generateContractCode } = await import("./rivContract.js");
            const contract = buildContract(readFileSync(rivPath), basename(rivPath));
            send(200, "application/json; charset=utf-8", JSON.stringify({
              contract,
              typescript: generateContractCode(contract, "typescript"),
              swift: generateContractCode(contract, "swift"),
              kotlin: generateContractCode(contract, "kotlin"),
              dart: generateContractCode(contract, "dart"),
            }));
          } catch (e) {
            send(500, "application/json; charset=utf-8", JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
          }
        })();
        return;
      }
      if (url.pathname === "/api/verify/frame" && req.method === "GET") {
        const name = basename(url.searchParams.get("name") ?? "");
        const p = verifyOutDir ? join(verifyOutDir, "frames", name) : "";
        if (!name.endsWith(".png") || !p || !existsSync(p)) return send(404, "text/plain", "frame not found");
        return send(200, "image/png", readFileSync(p));
      }
      if (url.pathname === "/notes") {
        if (req.method === "POST") {
          readBody((body) => {
            try {
              const { text, context } = JSON.parse(body) as { text?: string; context?: StudioNoteContext };
              if (typeof text === "string" && text.trim()) {
                const note: StudioNote = { text: text.trim(), time: new Date().toISOString() };
                if (context && typeof context === "object") note.context = context;
                notes.push(note);
                chat.push({ role: "user", text: note.text, time: note.time, context: note.context });
                notify("chat");
              }
              send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, pending: notes.length }));
            } catch (e) {
              send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: String(e) }));
            }
          });
          return;
        }
        const consume = url.searchParams.get("consume") === "1";
        const out = consume ? notes.splice(0, notes.length) : [...notes];
        if (consume && out.length) {
          chat.push({ role: "system", text: "notes-taken", time: new Date().toISOString() });
          notify("notes-taken");
        }
        return send(200, "application/json; charset=utf-8", JSON.stringify({ notes: out, pending: notes.length }));
      }
      // 会話: UIがGETで履歴を取得 / AI(MCPツール)がPOSTで返信を積む
      if (url.pathname === "/chat") {
        if (req.method === "POST") {
          readBody((body) => {
            try {
              const { text, role } = JSON.parse(body) as { text?: string; role?: string };
              if (typeof text === "string" && text.trim()) {
                chat.push({
                  role: role === "system" ? "system" : "assistant",
                  text: text.trim(),
                  time: new Date().toISOString(),
                });
                notify("chat");
              }
              send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, count: chat.length }));
            } catch (e) {
              send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: String(e) }));
            }
          });
          return;
        }
        // 履歴は上限を設けて青天井にしない
        return send(200, "application/json; charset=utf-8", JSON.stringify({ chat: chat.slice(-200), pending: notes.length }));
      }
      // rivのみモードの直接編集（editRiv の set をそのまま通す）
      if (url.pathname === "/edit" && req.method === "POST") {
        readBody((body) => {
          try {
            const edits = JSON.parse(body) as EditOp[];
            const { bytes, log } = editRiv(new Uint8Array(readFileSync(rivPath)), edits);
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, bytes);
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, log }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      // カーブエディタ: 既存 .riv の1キーフレームの補間を無損失で書き換える（rivEdit.setKeyframeCurve）
      if (url.pathname === "/curve" && req.method === "POST") {
        readBody((body) => {
          try {
            const { keyframeIndex, type, cubic } = JSON.parse(body) as {
              keyframeIndex: number;
              type: "hold" | "linear" | "cubic";
              cubic?: [number, number, number, number];
            };
            const { bytes, log } = setKeyframeCurve(new Uint8Array(readFileSync(rivPath)), { keyframeIndex, type, cubic });
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, bytes);
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, log }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      // Undo/Redo（rivのみモード）: クライアントが保持するスナップショットへ丸ごと差し戻す
      if (url.pathname === "/riv-restore" && req.method === "POST") {
        readBody((body) => {
          try {
            const { bytesBase64 } = JSON.parse(body) as { bytesBase64: string };
            const bytes = Buffer.from(bytesBase64, "base64");
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, bytes);
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      if (url.pathname === "/rebuild" && req.method === "POST") {
        readBody((body) => {
          try {
            const spec = JSON.parse(body) as SceneSpec;
            resolveSceneAssets(spec, scenePath ? dirname(scenePath) : dirname(rivPath));
            const { bytes, warnings } = createRiv(spec);
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, bytes);
            // 画面からは詰めた JSON を受け取る（整形すると大きな場面が本文の上限を超える）。ファイルは整形して残す
            if (scenePath) writeFileSync(scenePath, JSON.stringify(JSON.parse(body), null, 2));
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, bytes: bytes.length, warnings }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      // エクスポート: クライアントがキャプチャしたフレーム列を APNG / GIF に合成して返す
      if (url.pathname === "/export/apng" && req.method === "POST") {
        readBody((body) => {
          try {
            const { frames, delayMs, loops } = JSON.parse(body) as { frames: string[]; delayMs?: number; loops?: number };
            if (!Array.isArray(frames) || !frames.length) throw new Error("frames required");
            const bytes = encodeApng(frames.map((f) => new Uint8Array(Buffer.from(f, "base64"))), { delayMs, loops: loops ?? 0 });
            res.writeHead(200, { "Content-Type": "image/apng", "Cache-Control": "no-store" });
            res.end(Buffer.from(bytes));
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      if (url.pathname === "/export/gif" && req.method === "POST") {
        readBody((body) => {
          try {
            const { frames, width, height, delayMs } = JSON.parse(body) as { frames: string[]; width: number; height: number; delayMs?: number };
            if (!Array.isArray(frames) || !frames.length || !width || !height) throw new Error("frames/width/height required");
            const fps = Math.max(1, Math.round(1000 / (delayMs || 33)));
            const bytes = encodeGif(frames.map((f) => Buffer.from(f, "base64")), width, height, fps);
            res.writeHead(200, { "Content-Type": "image/gif", "Cache-Control": "no-store" });
            res.end(bytes);
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      // アセット差し替え(ドラッグ&ドロップ): 埋め込み画像アセットの一覧をサムネイル(base64)付きで返す
      if (url.pathname === "/api/assets") {
        if (!existsSync(rivPath)) return send(200, "application/json; charset=utf-8", JSON.stringify({ assets: [] }));
        const list = extractAssets(new Uint8Array(readFileSync(rivPath)))
          .filter((a) => a.typeName === "ImageAsset")
          .map((a) => ({
            index: a.index,
            name: a.name,
            ext: a.ext,
            width: a.width ?? null,
            height: a.height ?? null,
            dataBase64: Buffer.from(a.bytes).toString("base64"),
          }));
        return send(200, "application/json; charset=utf-8", JSON.stringify({ assets: list }));
      }
      // アセット差し替え: 指定index(ExtractedAsset.index)のFileAssetContentsバイト列を無損失で置換
      if (url.pathname === "/api/replace-asset" && req.method === "POST") {
        readBody((body) => {
          try {
            const { index, dataBase64 } = JSON.parse(body) as { index: number; dataBase64: string };
            if (typeof index !== "number" || typeof dataBase64 !== "string" || !dataBase64) {
              throw new Error("index and dataBase64 are required");
            }
            const newBytes = new Uint8Array(Buffer.from(dataBase64, "base64"));
            const { bytes, log } = replaceAssetBytes(new Uint8Array(readFileSync(rivPath)), index, newBytes);
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, bytes);
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true, log }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      // スナップショット履歴: 名前付きで .riv 全体のコピーをセッション作業ディレクトリに保存/一覧/復元/削除
      if (url.pathname === "/api/snapshots" && req.method === "GET") {
        return send(
          200,
          "application/json; charset=utf-8",
          JSON.stringify({ snapshots: snapshots.map(({ id, name, time }) => ({ id, name, time })) })
        );
      }
      if (url.pathname === "/api/snapshots" && req.method === "POST") {
        readBody((body) => {
          try {
            if (!existsSync(rivPath)) throw new Error("riv not found yet");
            const { name } = JSON.parse(body) as { name?: string };
            mkdirSync(snapDir, { recursive: true });
            const id = randomUUID();
            const file = join(snapDir, `${id}.riv`);
            writeFileSync(file, readFileSync(rivPath));
            const snap: StudioSnapshot = {
              id,
              name: name && name.trim() ? name.trim() : new Date().toLocaleString(),
              time: new Date().toISOString(),
              file,
            };
            snapshots.push(snap);
            send(
              200,
              "application/json; charset=utf-8",
              JSON.stringify({ ok: true, snapshots: snapshots.map(({ id: sid, name: sn, time: st }) => ({ id: sid, name: sn, time: st })) })
            );
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      if (url.pathname === "/api/snapshots/restore" && req.method === "POST") {
        readBody((body) => {
          try {
            const { id } = JSON.parse(body) as { id: string };
            const snap = snapshots.find((s) => s.id === id);
            if (!snap) throw new Error(`Snapshot ${id} not found`);
            suppressWatch = Date.now() + 400;
            writeFileSync(rivPath, readFileSync(snap.file));
            send(200, "application/json; charset=utf-8", JSON.stringify({ ok: true }));
            notify();
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      if (url.pathname === "/api/snapshots/delete" && req.method === "POST") {
        readBody((body) => {
          try {
            const { id } = JSON.parse(body) as { id: string };
            const idx = snapshots.findIndex((s) => s.id === id);
            if (idx === -1) throw new Error(`Snapshot ${id} not found`);
            const [snap] = snapshots.splice(idx, 1);
            try { unlinkSync(snap.file); } catch { /* already gone */ }
            send(
              200,
              "application/json; charset=utf-8",
              JSON.stringify({ ok: true, snapshots: snapshots.map(({ id: sid, name: sn, time: st }) => ({ id: sid, name: sn, time: st })) })
            );
          } catch (e) {
            send(400, "application/json; charset=utf-8", JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }));
          }
        });
        return;
      }
      send(404, "text/plain", "not found");
    } catch (e) {
      send(500, "text/plain", e instanceof Error ? e.message : String(e));
    }
  });
  // 編集用は常にループバックのみ（以前は全インターフェースで待ち受けていた）
  server.on("error", (e) => console.error(`[studio] server error: ${e instanceof Error ? e.message : String(e)}`));
  server.headersTimeout = 15_000;
  server.requestTimeout = 120_000; // 受信側のみ。SSE など応答側の長時間接続には効かない
  const ready = new Promise<void>((resolveReady, rejectReady) => {
    const cleanup = () => {
      server.off("listening", onListening);
      server.off("error", onError);
      server.off("close", onClose);
    };
    const onListening = () => { cleanup(); resolveReady(); };
    const onError = (e: Error) => { cleanup(); rejectReady(e); };
    const onClose = () => { cleanup(); rejectReady(new Error("Studio closed before listening")); };
    server.once("listening", onListening);
    server.once("error", onError);
    server.once("close", onClose);
  });
  // Direct callers may not await ready, but MCP must not return a dead URL.
  void ready.catch(() => closeSession());
  server.once("close",gallery.close);
  server.listen(port, "127.0.0.1");

  let shareServer: Server | null = null;
  let sharePromise: Promise<StudioShareInfo> | undefined;
  if (opts.share) {
    const cookieName = `rivestudio_share_${sharePort}`;
    shareServer = createServer((req, res) => {
      const deny = (status: number, msg: string) => {
        res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
        res.end(msg);
      };
      const secureHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" };
      const sendOk = (type: string, body: string | Uint8Array, extra: Record<string, string> = {}) => {
        res.writeHead(200, { "Content-Type": type, ...secureHeaders, ...extra });
        res.end(body);
      };
      try {
        const u = new URL(req.url ?? "/", "http://share.invalid");
        // 認証: URL の /s/<token>/ プレフィックス（初回アクセス用。Cookie を発行する）か、その Cookie
        let rest = u.pathname;
        let presented = "";
        const m = /^\/s\/([A-Za-z0-9_-]{1,128})(\/.*)?$/.exec(u.pathname);
        if (m) {
          presented = m[1];
          rest = m[2] ?? "/";
        } else {
          presented = readCookie(req.headers.cookie, cookieName);
          if (presented.length > 128) presented = "";
        }
        if (!presented || !tokenMatches(presented, shareToken)) return deny(403, "forbidden");
        if (req.method !== "GET") return deny(403, "forbidden: read-only");
        if (!SHARE_GET_PATHS.has(rest)) return deny(403, "forbidden: read-only");
        switch (rest) {
          case "/":
            return sendOk("text/html; charset=utf-8", getReadOnlyHtml(), {
              "Set-Cookie": `${cookieName}=${shareToken}; Path=/; HttpOnly; SameSite=Strict`,
            });
          case "/rive.js":
            return sendOk("text/javascript", readFileSync(join(ASSETS_DIR, "rive-canvas.js")));
          case "/rive.wasm":
            return sendOk("application/wasm", readFileSync(join(ASSETS_DIR, "rive-canvas.wasm")));
          case "/inter.ttf":
            return sendOk("font/ttf", readFileSync(join(ASSETS_DIR, "inter.ttf")));
          case "/file.riv":
            if (!existsSync(rivPath)) return deny(404, "riv not found yet");
            return sendOk("application/octet-stream", readFileSync(rivPath));
          case "/state": {
            // 編集用と違い、ローカルのパス・シーンJSON・未取得の指示数は返さない
            const state: Record<string, unknown> = { rivName: basename(rivPath) };
            if (existsSync(rivPath)) {
              const bytes = readFileSync(rivPath);
              const d = readRiv(new Uint8Array(bytes), { tolerant: true });
              state.objects = d.objects.length;
              state.version = `${d.major}.${d.minor}`;
              state.bytes = bytes.length;
            }
            return sendOk("application/json; charset=utf-8", JSON.stringify(state));
          }
          case "/tree":
            if (!existsSync(rivPath)) return sendOk("application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
            return sendOk("application/json; charset=utf-8", JSON.stringify(buildTreeJson(new Uint8Array(readFileSync(rivPath)))));
          case "/anim": {
            if (!existsSync(rivPath)) return deny(404, "riv not found");
            const data = buildAnimJson(new Uint8Array(readFileSync(rivPath)), u.searchParams.get("artboard") ?? "", u.searchParams.get("animation") ?? "");
            if (!data) return deny(404, "artboard/animation not found");
            return sendOk("application/json; charset=utf-8", JSON.stringify(data));
          }
          case "/sm":
            if (!existsSync(rivPath)) return sendOk("application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
            return sendOk("application/json; charset=utf-8", JSON.stringify(buildSmJson(new Uint8Array(readFileSync(rivPath)))));
          case "/bones":
            if (!existsSync(rivPath)) return sendOk("application/json; charset=utf-8", JSON.stringify({ artboards: [] }));
            return sendOk("application/json; charset=utf-8", JSON.stringify(buildBonesJson(new Uint8Array(readFileSync(rivPath)))));
          case "/events": {
            if (shareClients.size >= SHARE_MAX_SSE) return deny(503, "too many viewers");
            res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "keep-alive", ...secureHeaders });
            res.write("data: connected\n\n");
            shareClients.add(res);
            req.on("close", () => shareClients.delete(res));
            return;
          }
          default:
            return deny(403, "forbidden: read-only");
        }
      } catch (e) {
        console.error(`[studio:share] ${e instanceof Error ? e.message : String(e)}`);
        deny(500, "error");
      }
    });
    shareServer.maxConnections = SHARE_MAX_CONNECTIONS;
    const sv = shareServer;
    sharePromise = new Promise<StudioShareInfo>((resolveP, rejectP) => {
      sv.once("error", (e) => rejectP(e));
      sv.listen(sharePort, shareHost, () => {
        const addr = sv.address();
        const actualPort = typeof addr === "object" && addr ? addr.port : sharePort;
        const mk = (h: string) => `http://${h}:${actualPort}/s/${shareToken}/`;
        resolveP({
          url: mk(shareUrlHost),
          host: shareHost,
          port: actualPort,
          alternatives: shareHost === "0.0.0.0" ? lanAddrs.map((a) => mk(a.address)).filter((x) => x !== mk(shareUrlHost)) : [],
        });
      });
    });
    sharePromise.catch((e) => console.error(`[studio:share] listen failed: ${e instanceof Error ? e.message : String(e)}`));
  }

  function closeSession(){
    if(closed)return;closed=true;
    if(current?.server===server){current=null;currentStudioAuth=null;}
    for(const child of children)child.close();children.clear();
    gallery.close();
    for(const w of watchers)w.close();
    if(debounce)clearTimeout(debounce);
    server.close();server.closeAllConnections?.();
    if(shareServer){shareServer.close();shareServer.closeAllConnections?.();}
    try{rmSync(snapDir,{recursive:true,force:true});}catch{/* best effort */}
    if(verifyHost)void verifyHost.close().catch(()=>{});
    if(verifyOutDir)try{rmSync(verifyOutDir,{recursive:true,force:true});}catch{/* best effort */}
    if(temporary){try{rmSync(temporary.dir,{recursive:true,force:true});}catch{/* best effort */}temporary.onClose();}
  }
  if(!temporary)current={server,watchers,port,notes,chat,notify,snapDir,snapshots,shareServer,close:closeSession};
  return {url:guard.entryUrl,authHeader:guard.bearer,port,close:closeSession,ready,share:sharePromise};
}

// 読み取り専用ビュー: 同じ STUDIO_HTML に「編集系UIを隠すCSS」「書き込み系の fetch を拒否するガード」を差し込む。
// ここは見た目の層で、本当の拒否はサーバー側（上の許可リスト）。STUDIO_HTML 本体は書き換えない。
let readOnlyHtmlCache: string | null = null;
function getReadOnlyHtml(): string {
  if (readOnlyHtmlCache) return readOnlyHtmlCache;
  if (!STUDIO_HTML.includes("</style></head><body>") || !STUDIO_HTML.endsWith("</script></body></html>")) {
    throw new Error("STUDIO_HTML layout changed: update getReadOnlyHtml()");
  }
  readOnlyHtmlCache = STUDIO_HTML.replace("</style></head><body>", () => `</style>${RO_HEAD}</head><body class="ro">`).replace(
    /<\/script><\/body><\/html>$/,
    () => `</script>${RO_TAIL}</body></html>`
  );
  return readOnlyHtmlCache;
}

const RO_HEAD = String.raw`<style>
/* 読み取り専用ビュー: 編集・保存・チャット・書き出し(サーバー合成)の入口を隠す */
body.ro #templatesBtn, body.ro #undoBtn, body.ro #redoBtn, body.ro #addRect, body.ro #addEllipse, body.ro #addText,
body.ro #modeSeg, body.ro #helpBtn, body.ro #helpWrap, body.ro #guide,
body.ro #accAssetsItem, body.ro #rightTabs, body.ro #agentPane, body.ro #verifyPane, body.ro #contractPane, body.ro #assetPickWrap, body.ro #dropOverlay,
body.ro #inspector, body.ro #timeline, body.ro #boneCv, body.ro #selBox, body.ro #gutterR,
body.ro #expApng, body.ro #expGif, body.ro #boneToggle, body.ro #toolbar label,
body.ro .sbTab[data-dock="Changes"], body.ro #sbScene, body.ro #dockChanges, body.ro #dockScene { display:none !important; }
body.ro:not(.graphOn) #right { display:none !important; }
body.ro #roBadge { color:var(--warn); border:1px solid var(--warn); background:transparent; white-space:nowrap; flex-shrink:0; }
@media (max-width: 820px) {
  body.ro { height:auto; min-height:100vh; overflow:auto; }
  body.ro #appbar .ab-center { display:none; }
  body.ro #appbar { gap:8px; }
  body.ro #main { flex-direction:column; min-height:0; }
  body.ro #left { width:auto !important; max-height:38vh; border-right:0; border-bottom:1px solid var(--border); }
  body.ro .gutter { display:none; }
  body.ro #center { min-height:70vh; }
  body.ro #right { width:auto !important; max-height:40vh; }
}
</style>
<script>
window.__RO__ = true;
(function () {
  // 書き込み系の呼び出しを手元で止める（サーバー側でも 403 になる。これは余計な通信とエラー表示を出さないための層）
  var okGet = { '/file.riv':1, '/state':1, '/tree':1, '/anim':1, '/sm':1, '/bones':1, '/rive.js':1, '/rive.wasm':1, '/inter.ttf':1 };
  var nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    var p = '';
    try { p = new URL(typeof input === 'string' ? input : input.url, location.href).pathname; } catch (e) {}
    if (method !== 'GET' || !okGet[p]) return Promise.reject(new Error('read-only view'));
    return nativeFetch.apply(this, arguments);
  };
  // キー操作（Undo/Redo/Delete/矢印移動/コピペ）とファイルのドロップは丸ごと無効化。文字入力そのものは妨げない
  window.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopImmediatePropagation(); }, true);
  ['dragenter', 'dragover', 'drop'].forEach(function (n) {
    window.addEventListener(n, function (e) { e.preventDefault(); e.stopImmediatePropagation(); }, true);
  });
})();
</script>`;

const RO_TAIL = String.raw`<script>
(function () {
  var badge = document.createElement('span');
  badge.className = 'badge'; badge.id = 'roBadge';
  badge.dataset.i18n = 'roBadge'; badge.textContent = t('roBadge');
  var right = document.querySelector('#appbar .ab-right');
  if (right) right.insertBefore(badge, right.firstChild);
  // SMグラフ表示のときだけ右パネル（遷移の詳細）を出す
  var orig = window.showStagePane;
  if (typeof orig === 'function') {
    window.showStagePane = function (which) { orig(which); document.body.classList.toggle('graphOn', which === 'graph'); };
  }
})();
</script>`;

// ---- スタジオUI（自己完結・ダークテーマ・日英対応・3ペイン） ----------------
// 辞書をブラウザへ JSON で埋め込む。"<" は \u003c に逃がし、script 要素が途中で閉じないようにする
const I18N_DATA_JSON = JSON.stringify({ dict: I18N, order: LANG_ORDER, names: LANG_NAMES }).replace(/</g, "\\u003c");
const STUDIO_HTML = /* html */ `<!DOCTYPE html>
<html lang="ja"><head>
<meta charset="utf-8"><title>rive-mcp Studio</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  @font-face { font-family:'Inter'; src:url('/inter.ttf') format('truetype'); font-display:swap; }
  :root {
    /* 配色: 公式 Rive エディタに合わせ「無彩色ベース + 青1色」。赤は異常表示にのみ使う */
    --bg:#0f0f0f; --panel:#1a1a1a; --panel-2:#232323; --panel-3:#2b2b2b; --border:#2e2e2e;
    --text:#e6e6e6; --text-dim:#8a8a8a; --text-faint:#5c5c5c;
    --accent:#3d8bfd; --accent-soft:rgba(61,139,253,.16); --accent-2:#e5484d; --ok:#3ecf8e; --warn:#ffb454;
    /* タイプスケール: 3段に固定（公式はほぼ単一サイズ）。これ以外の数値をCSSに書かない */
    --fs-body:11px; --fs-head:12px; --fs-small:10px;
    --row-h:24px;
    --radius:6px; --radius-s:4px;
    --font:'Inter', system-ui, sans-serif;
    --mono:ui-monospace, 'Cascadia Code', Consolas, monospace;
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:var(--fs-body)/1.45 var(--font); display:flex; flex-direction:column; height:100vh; overflow:hidden; }
  ::placeholder { color:var(--text-faint); }
  :focus-visible { outline:2px solid var(--accent); outline-offset:1px; }
  /* ---- アプリバー (44px) ---- */
  #appbar { height:40px; flex-shrink:0; display:flex; align-items:center; gap:16px; padding:0 12px;
    background:var(--panel); border-bottom:1px solid var(--border); }
  #appbar .ab-left { display:flex; align-items:center; gap:8px; min-width:0; flex:1; }
  #appbar .ab-center { display:flex; align-items:center; gap:4px; }
  #appbar .ab-right { display:flex; align-items:center; gap:8px; flex:1; justify-content:flex-end; }
  #logo { font-size:var(--fs-head); font-weight:600; letter-spacing:.02em; white-space:nowrap; display:flex; align-items:center; gap:6px; }
  #logo .dot { width:8px; height:8px; border-radius:50%; background:var(--accent-2); display:inline-block; }
  #fileinfo { font-size:var(--fs-body); color:var(--text-dim); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  #dirtyBadge { color:var(--warn); font-size:var(--fs-head); line-height:1; display:none; }
  #connDot { width:8px; height:8px; border-radius:50%; background:var(--ok); display:inline-block; transition:background .12s ease; }
  #connDot.off { background:var(--accent-2); }
  /* ---- アートボードタブ (マルチアートボード切替。2枚以上のときのみ表示) ---- */
  #artboardTabs { display:none; gap:4px; padding:6px 12px; background:var(--panel); border-bottom:1px solid var(--border);
    overflow-x:auto; flex-shrink:0; }
  #artboardTabs.show { display:flex; }
  .abTab { height:26px; display:inline-flex; align-items:center; gap:6px; padding:0 12px; background:var(--panel-2);
    border:1px solid var(--border); border-radius:var(--radius-s); color:var(--text-dim); font-size:var(--fs-body); cursor:pointer;
    white-space:nowrap; flex-shrink:0; transition:border-color .12s ease, color .12s ease, background .12s ease; }
  .abTab:hover { border-color:var(--accent); color:var(--text); }
  .abTab.on { background:var(--accent-soft); border-color:var(--accent); color:#fff; }
  .abTab .abTabIcon { width:12px; height:12px; flex-shrink:0; opacity:.8; }
  .abTab .abTabIcon svg { width:12px; height:12px; }
  /* ---- レイアウト ---- */
  #main { flex:1; display:flex; min-height:0; }
  #left { width:248px; background:var(--panel); border-right:1px solid var(--border); display:flex; flex-direction:column; flex-shrink:0; }
  #right { width:300px; background:var(--panel); border-left:1px solid var(--border); padding:0; display:flex; flex-direction:column; min-height:0; flex-shrink:0; }
  #rightTabs { display:flex; flex-shrink:0; border-bottom:1px solid var(--border); }
  .rtTab { flex:1; height:30px; display:flex; align-items:center; justify-content:center; gap:6px; background:transparent; border:0;
    border-bottom:2px solid transparent; border-radius:0; color:var(--text-dim); font-size:var(--fs-head); cursor:pointer; }
  .rtTab:hover { background:var(--panel-2); color:var(--text); }
  .rtTab.on { color:var(--text); border-bottom-color:var(--accent); }
  #rightBody { flex:1; min-height:0; overflow-y:auto; }
  #agentPane { flex:1; min-height:0; display:flex; flex-direction:column; padding:8px 10px 10px; overflow-y:auto; }
  #right.tab-agent #rightBody, #right.tab-agent #verifyPane, #right.tab-agent #contractPane, #right.tab-inspector #agentPane, #right.tab-inspector #verifyPane, #right.tab-inspector #contractPane, #right.tab-verify #rightBody, #right.tab-verify #agentPane, #right.tab-verify #contractPane, #right.tab-contract #rightBody, #right.tab-contract #agentPane, #right.tab-contract #verifyPane { display:none; }
  #verifyPane, #contractPane { flex:1; min-height:0; overflow-y:auto; padding:8px 10px 14px; }
  #contractPane pre { white-space:pre-wrap; word-break:break-word; font-size:11px; background:var(--panel-2); border-radius:var(--radius-s); padding:7px; }
  #verifyPane .vHead { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; }
  #verifyPane .vSummary { font-weight:600; }
  #verifyPane .vPass { color:var(--ok); } #verifyPane .vFail { color:#f85149; }
  #verifyPane .vFinding { background:var(--panel-2); border-radius:var(--radius-s); padding:5px 7px; margin:4px 0; word-break:break-word; }
  #verifyPane .vFrames { display:grid; grid-template-columns:repeat(auto-fill,minmax(84px,1fr)); gap:6px; margin-top:8px; }
  #verifyPane .vFrames figure { margin:0; } #verifyPane .vFrames img { width:100%; display:block; border:1px solid var(--border); border-radius:var(--radius-s); }
  #verifyPane .vFrames figcaption { font-size:11px; color:var(--text-dim); word-break:break-all; }
  #inspector, #graphDetails { padding:8px 10px 14px; }
  #center { flex:1; display:flex; flex-direction:column; min-width:0; }
  .gutter { width:5px; margin:0 -2px; cursor:col-resize; flex-shrink:0; z-index:5; }
  .gutter:hover { background:rgba(61,139,253,.35); }
  #stage { flex:1; min-width:0; min-height:0; display:flex; align-items:center; justify-content:center; background:
    repeating-conic-gradient(#181818 0 25%, #121212 0 50%) 0 0/32px 32px; position:relative; overflow:hidden; }
  canvas { max-width:92%; max-height:92%; min-width:0; min-height:0; box-shadow:0 8px 24px rgba(0,0,0,.4); border-radius:4px; background:transparent; }
  #onionCv { position:absolute; max-width:none; max-height:none; pointer-events:none; border-radius:4px; box-shadow:none; }
  #boneCv { position:absolute; max-width:none; max-height:none; pointer-events:none; border-radius:4px; box-shadow:none; touch-action:none; }
  #boneCv.editable { pointer-events:auto; cursor:grab; }
  #boneCv.dragging { cursor:grabbing; }
  button.toggled { border-color:var(--accent); background:var(--accent-soft); color:#fff; }
  /* ---- アセットドラッグ&ドロップ ---- */
  #dropOverlay { position:absolute; inset:0; display:none; align-items:center; justify-content:center; z-index:6;
    background:rgba(20,20,25,.82); border:2px dashed var(--accent); border-radius:4px; pointer-events:none; }
  #dropOverlay.show { display:flex; }
  #dropOverlay span { font-size:var(--fs-head); color:var(--accent); font-weight:600; }
  /* ---- 選択枠 ---- */
  #selBox { position:absolute; border:1px solid var(--accent); border-radius:2px; pointer-events:none; display:none; }
  #selBox.dragging { border-style:dashed; }
  #selBox::after { content:''; position:absolute; left:50%; top:50%; width:6px; height:6px; margin:-3px;
    background:var(--accent); border-radius:50%; }
  .rzHandle { position:absolute; width:7px; height:7px; margin:-3.5px; background:#fff; border:1px solid var(--accent);
    border-radius:1.5px; pointer-events:auto; display:none; }
  #selBox.rz .rzHandle { display:block; }
  .rzHandle.nw { left:0; top:0; cursor:nwse-resize; }
  .rzHandle.se { left:100%; top:100%; cursor:nwse-resize; }
  .rzHandle.ne { left:100%; top:0; cursor:nesw-resize; }
  .rzHandle.sw { left:0; top:100%; cursor:nesw-resize; }
  body.grabbing, body.grabbing * { cursor:grabbing !important; }
  .toolbarSep { width:1px; height:18px; background:var(--border); margin:0 4px; }
  /* ---- 見出し・ラベル ---- */
  h2 { font-size:var(--fs-body); font-weight:500; color:var(--text-dim); margin:16px 0 8px; }
  h2:first-child { margin-top:0; }
  /* ---- 入力 ---- */
  select, input[type=text], input[type=number], textarea { width:100%; height:24px; background:var(--panel-2); color:var(--text);
    border:1px solid var(--border); border-radius:var(--radius-s); padding:4px 8px; font:inherit; transition:border-color .12s ease, box-shadow .12s ease; }
  textarea { height:auto; }
  select:focus, input:focus, textarea:focus { outline:none; border-color:var(--accent); box-shadow:0 0 0 2px rgba(61,139,253,.35); }
  input[type=color] { width:24px; height:24px; background:var(--panel-2); border:1px solid var(--border); border-radius:var(--radius-s); padding:2px; flex-shrink:0; }
  textarea { font:var(--fs-body)/1.4 var(--mono); resize:vertical; }
  #scene { min-height:140px; }
  #aiText { min-height:60px; font-family:var(--font); font-size:var(--fs-body); }
  #agentSettings { display:flex; flex-direction:column; gap:5px; margin-bottom:8px; }
  #agentSettings input:not([type=checkbox]), #agentSettings select {
    width:100%; min-width:0; box-sizing:border-box;
  }
  #agentSettings label { font-size:var(--fs-small); color:var(--text-dim); }
  #agentSettings .row { align-items:center; }
  /* ---- ボタン ---- */
  button { height:24px; background:var(--panel-2); color:var(--text); border:1px solid var(--border); border-radius:var(--radius-s);
    padding:0 12px; font:inherit; font-size:var(--fs-body); cursor:pointer; margin:2px 4px 2px 0;
    transition:border-color .12s ease, background .12s ease, color .12s ease; }
  button:hover { border-color:var(--accent); background:rgba(61,139,253,.10); }
  button:active { transform:translateY(1px); }
  button:disabled { opacity:.45; cursor:default; transform:none; }
  button.primary { background:var(--accent); border-color:var(--accent); color:#fff; }
  button.primary:hover { background:#6fb2ff; }
  button.danger { background:transparent; border-color:var(--accent-2); color:var(--accent-2); }
  button.mini { height:22px; padding:0 8px; font-size:var(--fs-body); }
  #langWrap { position:relative; display:inline-flex; }
  #langMenu { position:absolute; top:calc(100% + 4px); right:0; min-width:150px; background:var(--panel-2); border:1px solid var(--border);
    border-radius:6px; padding:4px; z-index:60; box-shadow:0 6px 18px rgba(0,0,0,.45); }
  #langMenu button { display:flex; width:100%; height:28px; align-items:center; gap:8px; padding:0 8px; background:transparent; border:0; text-align:left; }
  #langMenu button:hover { background:var(--panel-3); }
  #langMenu .chk { width:12px; color:var(--accent); }
  button.icon { width:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; }
  button.icon svg { width:14px; height:14px; }
  .row { display:flex; align-items:center; gap:8px; margin:6px 0; }
  .row label { flex:1; color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  /* ---- インスペクタ ---- */
  .isec { font-size:var(--fs-body); font-weight:500; color:var(--text-dim); margin:16px 0 6px; }
  .isec:first-of-type { margin-top:8px; }
  .prop { display:grid; grid-template-columns:68px 1fr auto; align-items:center; gap:6px; margin:3px 0; }
  .prop > label { color:var(--text-dim); font-size:var(--fs-body);
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .prop > label.dragv { cursor:ew-resize; user-select:none; }
  .prop2 { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin:3px 0; }
  .prop2.titled { grid-template-columns:52px 1fr 1fr; }
  .prop2 .prowLabel { color:var(--text-dim); font-size:var(--fs-body); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .pcell { display:flex; align-items:center; gap:4px; min-width:0; }
  .pcell input { min-width:0; }
  .pcell > label { color:var(--text-dim); font-size:var(--fs-body); min-width:10px; flex-shrink:0; }
  .pcell > label.dragv { cursor:ew-resize; user-select:none; }
  .colorCombo { display:flex; align-items:center; gap:6px; }
  .prop > label.driven::before, .pcell > label.driven::before, .prop2 .prowLabel.driven::before {
    content:''; display:inline-block; width:6px; height:6px; margin-right:3px; border-radius:50%; background:var(--warn); }
  .drivenNote { border:1px solid var(--border); border-left:2px solid var(--warn); border-radius:4px; padding:6px 8px; margin:0 0 8px; color:var(--text-dim); }
  .drivenNote .dRow { display:flex; align-items:center; justify-content:space-between; gap:6px; margin-top:4px; color:var(--text); }
  .drivenNote .dRow span { min-width:0; overflow-wrap:anywhere; }
  .gstop { display:grid; grid-template-columns:68px 1fr 56px; align-items:center; gap:6px; margin:3px 0; }
  .gstop > label { color:var(--text-dim); font-size:var(--fs-body); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .gstop input { min-width:0; width:100%; }
  .gstop .colorCombo input[type=color] { flex-shrink:0; width:28px; }
  .colorCombo input[type=text] { font-family:var(--mono); font-size:var(--fs-body); }
  input[type=range] { height:auto; flex:1.4; accent-color:var(--accent); padding:0; border:0; background:transparent; box-shadow:none !important; }
  input[type=checkbox] { width:15px; height:15px; accent-color:var(--accent); }
  /* ---- イベントログ ---- */
  #log { font:var(--fs-body)/1.6 var(--mono); color:var(--text-dim); }
  .lrow { display:flex; gap:6px; align-items:baseline; white-space:pre-wrap; word-break:break-all; }
  .ldot { width:6px; height:6px; border-radius:50%; flex-shrink:0; position:relative; top:-1px; background:var(--text-faint); }
  .ldot.state { background:var(--accent); }
  .ldot.event { background:var(--warn); }
  .ldot.error { background:var(--accent-2); }
  /* ---- ツールバー（再生列） ---- */
  #toolbar { padding:8px 12px; background:var(--panel); border-top:1px solid var(--border); display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
  #toolbar input[type=range] { flex:1; min-width:110px; }
  #toolbar select { width:auto; height:24px; padding:0 4px; font-size:var(--fs-body); }
  .badge { display:inline-block; background:var(--panel-2); border:1px solid var(--border); border-radius:4px; padding:1px 8px; font-size:var(--fs-body); color:var(--accent); }
  .num { width:64px !important; }
  .hint { font-size:var(--fs-body); color:var(--text-dim); margin:4px 0; }
  /* ---- 階層ツリー ---- */
  #treeWrap { flex:1; overflow-y:auto; padding:2px 0 8px; min-height:40px; }
  .tnode { height:var(--row-h); display:flex; align-items:center; gap:5px; padding:0 8px; cursor:pointer; white-space:nowrap;
    overflow:hidden; font-size:var(--fs-body); border-left:3px solid transparent; transition:background .12s ease; }
  .tnode:hover { background:var(--panel-2); }
  .tnode.on { border-left-color:var(--accent); background:var(--accent-soft); color:#fff; }
  .tnode .chev { width:12px; height:12px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-dim); transition:transform .12s ease; transform:rotate(90deg); }
  .tnode .chev.closed { transform:rotate(0deg); }
  .tnode .chev svg { width:8px; height:8px; }
  .tnode .ticon { width:14px; height:14px; flex-shrink:0; color:var(--accent); display:inline-flex; }
  .tnode .ticon svg { width:14px; height:14px; }
  .tnode .tname { overflow:hidden; text-overflow:ellipsis; }
  .tnode .ttype { color:var(--text-dim); font-size:var(--fs-body); margin-left:auto; padding-left:6px; }
  #graphTools { display:none; align-items:center; gap:8px; }
  #graphTools.show { display:flex; }
  .legendRow { display:flex; align-items:center; gap:6px; margin:4px 0; font-size:var(--fs-body); color:var(--text-dim); }
  .legendSwatch { width:12px; height:12px; border-radius:3px; flex-shrink:0; border:1.5px solid var(--border); }
  .findRow { padding:5px 6px; border-radius:var(--radius-s); font-size:var(--fs-body); cursor:pointer; margin:2px 0; border-left:3px solid transparent; }
  .findRow:hover { background:var(--panel-2); }
  .findRow.err { border-left-color:var(--accent-2); color:var(--accent-2); }
  .findRow.warn { border-left-color:var(--warn); color:var(--warn); }
  #graphDetails .gdTitle { font-weight:600; color:var(--accent); margin-bottom:4px; }
  #graphDetails .gdRow { display:flex; justify-content:space-between; gap:8px; padding:2px 0; color:var(--text-dim); }
  #graphDetails .gdCond { background:var(--panel-2); border-radius:var(--radius-s); padding:4px 6px; margin:3px 0; font-family:var(--mono); font-size:var(--fs-body); }
  /* ---- SM グラフ (ステージ上のSVGオーバーレイ) ---- */
  #smGraphSvg { position:absolute; inset:0; width:100%; height:100%; display:none; touch-action:none; background:var(--bg); }
  .smNode rect { fill:var(--panel-2); stroke:var(--border); stroke-width:1.5; }
  .smNode.entry rect, .smNode.exit rect, .smNode.any rect { stroke:var(--text-dim); stroke-dasharray:3,2; }
  .smNode text { fill:var(--text); font:var(--fs-body)/1 var(--font); }
  .smNode .smBadge { fill:var(--text-dim); font:var(--fs-small) var(--mono); }
  .smNode.unreachable rect { stroke:var(--accent-2); stroke-width:2; }
  .smNode.active rect { stroke:var(--ok); stroke-width:2.5; }
  .smNode.selected rect { stroke:var(--accent); stroke-width:2.5; }
  .smNode { cursor:grab; }
  .smNode:active { cursor:grabbing; }
  .smEdge path { fill:none; stroke:var(--text-faint); stroke-width:1.4; cursor:pointer; }
  .smEdge:hover path { stroke:var(--accent); }
  .smEdge.selfLoopRisk path { stroke:var(--warn); stroke-width:2; }
  .smEdge.selected path { stroke:var(--accent); stroke-width:2.5; }
  .smLayerLabel { fill:var(--text-dim); font:var(--fs-body) var(--font); letter-spacing:.06em; }
  /* ---- 初回ガイド（右下カード） ---- */
  #guide { position:fixed; right:16px; bottom:16px; z-index:8; width:300px; background:var(--panel);
    border:1px solid var(--border); border-radius:var(--radius); padding:12px; font-size:var(--fs-body);
    box-shadow:0 8px 24px rgba(0,0,0,.4); animation:panelIn .15s ease; }
  #guide .ghead { display:flex; align-items:center; margin-bottom:8px; }
  #guide .ghead b { font-size:var(--fs-head); }
  #guideClose { margin-left:auto; width:22px; height:22px; padding:0; border:0; background:transparent; color:var(--text-dim); font-size:var(--fs-head); }
  #guideClose:hover { color:var(--text); background:transparent; }
  .gstep { display:flex; gap:8px; margin:6px 0; color:var(--text-dim); align-items:baseline; }
  .gstep .gcheck { width:14px; height:14px; flex-shrink:0; border:1px solid var(--border); border-radius:50%;
    display:inline-flex; align-items:center; justify-content:center; font-size:var(--fs-small); color:transparent; position:relative; top:2px;
    transition:background .12s ease, color .12s ease; }
  .gstep.done { color:var(--text); }
  .gstep.done .gcheck { background:var(--ok); border-color:var(--ok); color:#0c2a1c; }
  #notesBadge { background:var(--accent-2); border-color:var(--accent-2); color:#fff; display:none; }
  /* ---- タイムライン ---- */
  #timeline { background:var(--panel); border-top:1px solid var(--border); height:180px; overflow-y:auto; overflow-x:hidden; display:none; flex-shrink:0; }
  .trow { display:grid; grid-template-columns:150px 1fr; align-items:center; border-bottom:1px solid var(--border); }
  .trow .tlabel { font-size:var(--fs-body); color:var(--text-dim); padding:3px 8px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .tlane { position:relative; height:22px; background:var(--bg); transition:background .12s ease; }
  .trow:hover .tlane { background:#171717; }
  .tlane.ruler { height:20px; background:var(--panel-2); cursor:ew-resize; }
  .rtick { position:absolute; top:0; bottom:0; width:1px; background:var(--border); pointer-events:none; }
  .rtick span { position:absolute; top:2px; left:3px; font-size:var(--fs-small); color:var(--text-dim); font-family:var(--mono); }
  .tkey { position:absolute; top:50%; width:9px; height:9px; margin:-4.5px 0 0 -4.5px; background:#9a9a9a;
    transform:rotate(45deg); cursor:ew-resize; transition:transform .12s ease, background .12s ease; }
  .tkey:hover { transform:rotate(45deg) scale(1.25); background:var(--text); }
  .tkey.sel { background:var(--accent); box-shadow:0 0 0 2px rgba(61,139,253,.35); }
  .tcur { position:absolute; top:0; bottom:0; width:1px; background:var(--accent); pointer-events:none; }
  .phead { position:absolute; top:0; width:11px; height:8px; margin-left:-5.5px; background:var(--accent);
    clip-path:polygon(0 0, 100% 0, 50% 100%); pointer-events:none; }
  /* ---- ドープシート: 矩形選択 / 複数選択ツールバー ---- */
  .marquee { position:fixed; z-index:15; border:1px solid var(--accent); background:var(--accent-soft); pointer-events:none; }
  .tlToolbar { display:flex; align-items:center; gap:8px; padding:5px 8px; background:var(--panel-2);
    border-bottom:1px solid var(--border); font-size:var(--fs-body); color:var(--text-dim); }
  .tlToolbar b { color:var(--text); font-weight:600; }
  .tlToolbar input[type=number] { width:56px; background:var(--bg); border:1px solid var(--border); color:var(--text);
    border-radius:4px; padding:3px 5px; font:var(--fs-body) var(--mono); }
  .tlToolbar .mini { padding:3px 8px; font-size:var(--fs-body); }
  .tlToolbar .spacer { flex:1; }
  /* ---- トースト ---- */
  #toasts { position:fixed; right:16px; bottom:16px; z-index:20; display:flex; flex-direction:column; gap:8px; align-items:flex-end; pointer-events:none; }
  .toast { background:var(--panel); border:1px solid var(--border); border-left:4px solid var(--ok); border-radius:var(--radius-s);
    padding:8px 14px; font-size:var(--fs-body); box-shadow:0 8px 24px rgba(0,0,0,.4); animation:panelIn .15s ease; transition:opacity .4s ease; }
  .toast.err { border-left-color:var(--accent-2); }
  .toast.fade { opacity:0; }
  @keyframes panelIn { from { opacity:0; transform:translateY(4px); } to { opacity:1; transform:none; } }
  /* ---- ヘルプ ---- */
  #helpWrap { position:fixed; inset:0; background:#000a; display:none; align-items:center; justify-content:center; z-index:10; }
  #helpWrap.open { display:flex; }
  #help { background:var(--panel); border:1px solid var(--border); border-radius:var(--radius); max-width:660px; width:92%;
    max-height:86vh; overflow-y:auto; padding:24px; animation:panelIn .15s ease; }
  #help h3 { color:var(--accent); margin:0 0 8px; font-size:var(--fs-head); }
  #help h4 { margin:16px 0 4px; font-size:var(--fs-head); }
  #help p, #help li { font-size:var(--fs-body); color:var(--text); }
  #help code { background:var(--panel-2); padding:1px 5px; border-radius:4px; font-size:var(--fs-body); font-family:var(--mono); color:var(--accent); }
  /* ---- アセット選択モーダル (差し替え先が複数のとき) ---- */
  #assetPickWrap { position:fixed; inset:0; background:#000a; display:none; align-items:center; justify-content:center; z-index:11; }
  #assetPickWrap.open { display:flex; }
  #assetPick { background:var(--panel); border:1px solid var(--border); border-radius:var(--radius); max-width:420px; width:92%;
    max-height:80vh; overflow-y:auto; padding:16px; animation:panelIn .15s ease; }
  #assetPick h3 { color:var(--accent); margin:0 0 4px; font-size:var(--fs-head); }
  #assetPick .hint { margin-bottom:10px; }
  #assetPickGrid { display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; }
  .assetPickItem { background:var(--panel-2); border:1px solid var(--border); border-radius:var(--radius-s); padding:8px;
    cursor:pointer; text-align:center; transition:border-color .12s ease; }
  .assetPickItem:hover { border-color:var(--accent); }
  .assetPickItem img { width:100%; height:56px; object-fit:contain; background:var(--bg); border-radius:4px; margin-bottom:6px; }
  .assetPickItem .apName { font-size:var(--fs-body); color:var(--text-dim); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  /* ---- スナップショット履歴 ---- */
  #snapList { display:flex; flex-direction:column; gap:4px; margin-bottom:8px; }
  .snapRow { display:flex; align-items:center; gap:6px; background:var(--panel-2); border:1px solid var(--border);
    border-radius:var(--radius-s); padding:5px 8px; }
  .snapRow .snapInfo { flex:1; min-width:0; }
  .snapRow .snapName { font-size:var(--fs-body); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .snapRow .snapTime { font-size:var(--fs-small); color:var(--text-faint); }
  .snapRow.confirming { border-color:var(--accent-2); background:rgba(229,72,77,.10); }
  /* ---- Animate モードのキーボタン（公式: プロパティ横のダイヤ） ---- */
  .keyBtn { width:16px; height:16px; padding:0; margin:0; border:0; background:transparent; flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center; }
  .keyBtn:hover { background:transparent; border:0; }
  .keyBtn svg { width:10px; height:10px; fill:none; stroke:#8a8a8a; stroke-width:1.3; }
  .keyBtn.animated svg { stroke:var(--accent); }
  .keyBtn.keyed svg { stroke:var(--accent); fill:var(--accent); }
  .keyBtn:hover svg { stroke:var(--text); }
  .tlEmpty { display:flex; align-items:center; gap:10px; padding:14px 16px; font-size:var(--fs-body); color:var(--text-dim); }
  /* ---- タイムラインのツールバー（公式準拠） ---- */
  .tlBar { display:flex; align-items:center; gap:2px; padding:3px 6px; background:var(--panel-2);
    border-bottom:1px solid var(--border); position:sticky; top:0; z-index:2; }
  .tlBar .spacer { flex:1; }
  .tlIcon { width:22px; height:22px; padding:0; margin:0; border:0; background:transparent; color:var(--text-dim);
    display:inline-flex; align-items:center; justify-content:center; border-radius:var(--radius-s); }
  .tlIcon:hover { background:var(--panel-3); color:var(--text); border:0; }
  .tlIcon svg { width:13px; height:13px; }
  .tlTime { height:22px; margin:0 0 0 6px; padding:0 10px; background:var(--panel-3); border:1px solid var(--border);
    border-radius:var(--radius-s); font:var(--fs-body) var(--mono); color:var(--text); }
  .tlPop { position:fixed; z-index:30; background:#111; border:1px solid var(--border); border-radius:var(--radius);
    padding:10px 12px; box-shadow:0 12px 32px rgba(0,0,0,.6); min-width:220px; }
  .tlPopRow { display:grid; grid-template-columns:1fr 76px 26px; align-items:center; gap:8px; margin:6px 0; }
  .tlPopRow > span:first-child { color:var(--text-dim); font-size:var(--fs-body); }
  .tlPopRow input { height:22px; background:transparent; border:0; border-bottom:1px solid var(--border);
    border-radius:0; font:var(--fs-body) var(--mono); text-align:left; }
  .tlPopRow input:disabled { color:var(--text-faint); }
  .tlPopUnit { color:var(--text-faint); font-size:var(--fs-small); }
  /* ---- Agent パネルの会話 ---- */
  #chatLog { flex:1; min-height:120px; overflow-y:auto; margin-bottom:8px;
    display:flex; flex-direction:column; gap:8px; }
  .chatMsg { border-radius:var(--radius); padding:6px 8px; background:var(--panel-2); }
  .chatMsg.assistant { background:rgba(61,139,253,.10); border-left:2px solid var(--accent); }
  .chatWho { display:flex; align-items:baseline; gap:6px; font-size:var(--fs-small); color:var(--text-dim); margin-bottom:3px; }
  .chatTime { margin-left:auto; color:var(--text-faint); }
  .chatBody { font-size:var(--fs-body); color:var(--text); white-space:pre-wrap; word-break:break-word; }
  .chatCtx { margin-top:4px; font-size:var(--fs-small); color:var(--text-faint); }
  .chatSys { font-size:var(--fs-small); color:var(--text-faint); text-align:center; }
  #transportGroup { display:inline-flex; align-items:center; gap:8px; }
  /* タイムラインのツールバーが再生を握っているときは、下段の再生系を二重に出さない */
  body.tlHasTransport #transportGroup { display:none; }
  #toolbar { flex-wrap:nowrap; overflow-x:auto; }
  #toolbar > *, #transportGroup > * { flex-shrink:0; white-space:nowrap; }
  #toolbar label, #toolbar .hint { white-space:nowrap; }
  /* ドープシートのラベル列とレーンの境界（公式は縦の区切り線が入る） */
  .trow .tlabel { border-right:1px solid var(--border); }
  /* ---- Design / Animate モード切替（公式: ツールバー右端のセグメント） ---- */
  #modeSeg { display:flex; background:var(--panel-2); border:1px solid var(--border); border-radius:var(--radius-s); overflow:hidden; }
  #modeSeg button { height:22px; margin:0; border:0; border-radius:0; background:transparent; color:var(--text-dim);
    font-size:var(--fs-body); padding:0 16px; }
  #modeSeg button:hover { background:var(--panel-3); color:var(--text); }
  #modeSeg button.on { background:var(--panel-3); color:var(--text); }
  /* ---- 階層パネルの見出し（公式: Hierarchy ⋯ 🔍 ⤡） ---- */
  #hierHead { height:26px; display:flex; align-items:center; gap:4px; padding:0 8px; flex-shrink:0;
    border-bottom:1px solid var(--border); }
  #hierHead .hTitle { flex:1; font-size:var(--fs-head); color:var(--text); }
  #hierHead button { width:22px; height:22px; margin:0; padding:0; border:0; background:transparent; color:var(--text-dim);
    display:inline-flex; align-items:center; justify-content:center; border-radius:var(--radius-s); }
  #hierHead button:hover { background:var(--panel-2); color:var(--text); }
  #hierHead button svg { width:12px; height:12px; }
  #hierSearchWrap { display:none; padding:4px 6px; border-bottom:1px solid var(--border); flex-shrink:0; }
  #hierSearchWrap.show { display:block; }
  #hierSearch { height:22px; font-size:var(--fs-body); }
  /* ---- 左パネル下部アコーディオン（公式: Data / Assets / Animations / Agent） ---- */
  #leftAcc { flex-shrink:0; display:flex; flex-direction:column; min-height:0; }
  .accItem { border-top:1px solid var(--border); display:flex; flex-direction:column; min-height:0; }
  .accItem.open { flex:1; }
  .accHead { height:26px; display:flex; align-items:center; gap:6px; padding:0 8px; cursor:pointer; flex-shrink:0;
    font-size:var(--fs-head); color:var(--text-dim); user-select:none; }
  .accHead:hover { background:var(--panel-2); color:var(--text); }
  .accItem.open > .accHead { color:var(--text); }
  .accHead .accChev { width:9px; height:9px; color:var(--text-faint); transition:transform .12s ease; }
  .accItem.open > .accHead .accChev { transform:rotate(90deg); }
  .accHead .accBadge { margin-left:auto; font-size:var(--fs-small); color:var(--text-faint); }
  .accBody { display:none; overflow-y:auto; padding:6px 8px 10px; min-height:0; }
  .accItem.open > .accBody { display:block; }
  /* ---- ステージのタブ列（公式: ⌗ Stage ... 107.8%⌄） ---- */
  #stageTabs { height:28px; display:flex; align-items:center; gap:2px; padding:0 6px; flex-shrink:0;
    background:var(--panel); border-bottom:1px solid var(--border); }
  .stTab { height:22px; display:inline-flex; align-items:center; gap:5px; padding:0 10px; border-radius:var(--radius-s);
    font-size:var(--fs-body); color:var(--text-dim); cursor:pointer; white-space:nowrap; }
  .stTab:hover { color:var(--text); background:var(--panel-2); }
  .stTab.on { color:var(--text); background:var(--panel-3); }
  .stTab svg { width:11px; height:11px; }
  #stageTabs .stRight { margin-left:auto; display:flex; align-items:center; gap:6px; font-size:var(--fs-body); color:var(--text-dim); }
  /* ---- 下部ステータスバー（公式: Console / Problems / Changes …） ---- */
  #statusbar { height:26px; flex-shrink:0; display:flex; align-items:center; gap:2px; padding:0 6px;
    background:var(--panel); border-top:1px solid var(--border); }
  .sbTab { height:20px; display:inline-flex; align-items:center; gap:5px; padding:0 9px; border-radius:var(--radius-s);
    font-size:var(--fs-body); color:var(--text-dim); cursor:pointer; white-space:nowrap; }
  .sbTab:hover { color:var(--text); background:var(--panel-2); }
  .sbTab.on { color:var(--text); background:var(--panel-3); }
  .sbTab svg { width:11px; height:11px; opacity:.85; }
  .sbCount { font-size:var(--fs-small); color:var(--text-faint); }
  .sbCount.bad { color:var(--accent-2); }
  #statusbar .sbRight { margin-left:auto; display:flex; align-items:center; gap:8px; font-size:var(--fs-small); color:var(--text-faint); }
  /* ---- 下部ドック（ステータスバーのタブで開く） ---- */
  #dock { display:none; height:180px; flex-shrink:0; background:var(--panel); border-top:1px solid var(--border); overflow:hidden; }
  #dock.open { display:block; }
  .dockPane { display:none; height:100%; overflow-y:auto; padding:8px 10px; }
  .dockPane.on { display:block; }
  #dockGutter { height:5px; margin-bottom:-5px; cursor:row-resize; position:relative; z-index:5; }
  #dockGutter:hover { background:var(--accent-soft); }
  .probRow { display:flex; gap:6px; align-items:baseline; padding:3px 6px; border-radius:var(--radius-s); cursor:pointer;
    font-size:var(--fs-body); }
  .probRow:hover { background:var(--panel-2); }
  .probRow .probSev { flex-shrink:0; width:38px; font-size:var(--fs-small); }
  .probRow.err .probSev { color:var(--accent-2); }
  .probRow.warn .probSev { color:var(--warn); }
  .probRow .probWhere { color:var(--text-faint); font-size:var(--fs-small); margin-left:auto; padding-left:8px; }
  /* ---- 右クリックメニュー（公式の階層メニューに準拠） ---- */
  .ctxMenu { position:fixed; z-index:30; min-width:180px; background:var(--panel-2); border:1px solid var(--border);
    border-radius:var(--radius); padding:4px 0; box-shadow:0 8px 24px rgba(0,0,0,.5); }
  .ctxItem { height:24px; display:flex; align-items:center; padding:0 12px; font-size:var(--fs-body); color:var(--text); cursor:pointer; }
  .ctxItem:hover { background:var(--accent); color:#fff; }
  .ctxItem.off { color:var(--text-faint); cursor:default; }
  .ctxItem.off:hover { background:transparent; color:var(--text-faint); }
  .ctxSep { height:1px; background:var(--border); margin:4px 0; }
  .snapConfirmText { font-size:var(--fs-body); color:var(--accent-2); flex:1; }
</style></head><body>
<div id="appbar">
  <div class="ab-left">
    <span id="logo"><span class="dot"></span>rive-mcp studio</span>
    <span id="fileinfo">-</span>
    <span id="dirtyBadge" data-i18n-title="dirtyT">●</span>
  </div>
  <div class="ab-center">
    <button id="undoBtn" class="icon" data-i18n-aria="undoA" data-i18n-title="undoA"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 4 3 7l3 3"/><path d="M3 7h7a3 3 0 0 1 0 6H8"/></svg></button>
    <button id="redoBtn" class="icon" data-i18n-aria="redoA" data-i18n-title="redoA"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 4l3 3-3 3"/><path d="M13 7H6a3 3 0 0 0 0 6h2"/></svg></button>
    <span class="toolbarSep"></span>
    <button id="addRect" class="mini" data-i18n="addRectBtn"></button>
    <button id="addEllipse" class="mini" data-i18n="addEllipseBtn"></button>
    <button id="addText" class="mini" data-i18n="addTextBtn"></button>
    <button id="templatesBtn" class="mini" data-i18n="templatesBtn" onclick="window.open('/templates','_blank','noopener')"></button>
  </div>
  <div class="ab-right">
    <span class="badge" id="status">…</span>
    <div id="langWrap"><button class="mini icon" id="langBtn" data-i18n-aria="langA" data-i18n-title="langA" aria-haspopup="menu" aria-expanded="false"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><circle cx="8" cy="8" r="6.2"/><path d="M1.8 8h12.4M8 1.8c1.8 1.8 2.7 3.9 2.7 6.2S9.8 12.4 8 14.2C6.2 12.4 5.3 10.3 5.3 8S6.2 3.6 8 1.8z"/></svg></button><div id="langMenu" role="menu" hidden></div></div>
    <button class="mini icon" id="helpBtn" data-i18n-aria="helpA">?</button>
    <span id="connDot" data-i18n-title="connT"></span>
    <span class="toolbarSep"></span>
    <div id="modeSeg">
      <button id="modeDesign" class="on" data-i18n="modeDesign"></button>
      <button id="modeAnimate" data-i18n="modeAnimate"></button>
    </div>
  </div>
</div>
<div id="artboardTabs"></div>
<div id="main">
<div id="left">
  <div id="hierHead">
    <span class="hTitle" data-i18n="hHierarchy"></span>
    <button id="hierSearchBtn" data-i18n-title="hierSearchT"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7" cy="7" r="4.2"/><path d="M10.2 10.2 14 14"/></svg></button>
    <button id="hierCollapseBtn" data-i18n-title="collapseAll"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 6.5 8 3l4 3.5"/><path d="M4 9.5 8 13l4-3.5"/></svg></button>
  </div>
  <div id="hierSearchWrap"><input type="text" id="hierSearch" data-i18n-ph="hierSearchPh"></div>
  <div id="treeWrap"></div>
  <div id="leftAcc">
    <div class="accItem" id="accDataItem">
      <div class="accHead" data-acc="Data"><svg class="accChev" viewBox="0 0 8 8" fill="currentColor"><path d="M2 0l4 4-4 4z"/></svg><span data-i18n="accData"></span><span class="accBadge" id="accDataBadge"></span></div>
      <div class="accBody">
        <div class="hint" data-i18n="accDataHint"></div>
        <select id="smSel"></select>
        <div id="inputs"><span class="hint">-</span></div>
      </div>
    </div>
    <div class="accItem" id="accAssetsItem">
      <div class="accHead" data-acc="Assets"><svg class="accChev" viewBox="0 0 8 8" fill="currentColor"><path d="M2 0l4 4-4 4z"/></svg><span data-i18n="accAssets"></span><span class="accBadge" id="accAssetsBadge"></span></div>
      <div class="accBody"><div id="assetList"><span class="hint" data-i18n="accAssetsHint"></span></div></div>
    </div>
    <div class="accItem" id="accAnimItem">
      <div class="accHead" data-acc="Animations"><svg class="accChev" viewBox="0 0 8 8" fill="currentColor"><path d="M2 0l4 4-4 4z"/></svg><span data-i18n="accAnimations"></span><span class="accBadge" id="accAnimBadge"></span></div>
      <div class="accBody">
        <select id="artboardSel" style="display:none"></select>
        <select id="animSel"></select>
        <div class="row">
          <button id="playAnim" class="primary" data-i18n="play"></button>
          <button id="backSM" data-i18n="backSM"></button>
        </div>
      </div>
    </div>
  </div>
</div>
<div class="gutter" id="gutterL"></div>
<div id="center">
  <div id="stageTabs">
    <span class="stTab on" id="stTabStage"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 5.5h12M2 10.5h12M5.5 2v12M10.5 2v12"/></svg><span data-i18n="stStage"></span></span>
    <span class="stTab" id="stTabGraph"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="5.5" y="1.5" width="5" height="4" rx="1"/><rect x="1.5" y="10.5" width="5" height="4" rx="1"/><rect x="9.5" y="10.5" width="5" height="4" rx="1"/><path d="M8 5.5v2M8 7.5H4v3M8 7.5h4v3"/></svg><span data-i18n="stGraph"></span></span>
    <span id="graphTools">
      <button id="graphResetLayout" class="mini" data-i18n="graphReset"></button>
      <span class="legendRow" style="margin:0"><span class="legendSwatch" style="border-color:var(--accent-2)"></span><span data-i18n="graphLegendUnreachable"></span></span>
      <span class="legendRow" style="margin:0"><span class="legendSwatch" style="border-color:var(--warn)"></span><span data-i18n="graphLegendSelfLoop"></span></span>
      <span class="legendRow" style="margin:0"><span class="legendSwatch" style="border-color:var(--ok)"></span><span data-i18n="graphLegendActive"></span></span>
    </span>
    <span class="stRight">
      <input type="range" id="zoom" min="0.25" max="3" step="0.05" value="1" style="max-width:90px">
      <span id="zoomLabel">100%</span>
      <button id="zoomReset" class="mini">1:1</button>
    </span>
  </div>
  <div id="stage"><canvas id="cv" width="800" height="600"></canvas><canvas id="onionCv"></canvas><canvas id="boneCv"></canvas><div id="selBox">
    <div class="rzHandle nw" data-corner="nw"></div>
    <div class="rzHandle ne" data-corner="ne"></div>
    <div class="rzHandle sw" data-corner="sw"></div>
    <div class="rzHandle se" data-corner="se"></div>
  </div><svg id="smGraphSvg" xmlns="http://www.w3.org/2000/svg"></svg><div id="dropOverlay"><span data-i18n="dropHint"></span></div></div>
  <div id="timeline"></div>
  <div id="toolbar">
    <span id="transportGroup">
      <button id="pauseBtn" class="mini icon" data-i18n-aria="pauseA">⏸</button>
      <select id="speedSel" data-i18n-aria="speedL">
        <option value="0.25">0.25x</option>
        <option value="0.5">0.5x</option>
        <option value="1" selected>1x</option>
        <option value="2">2x</option>
      </select>
      <span class="hint" data-i18n="scrubL"></span>
      <input type="range" id="scrub" min="0" max="1" step="0.001" value="0" disabled>
      <span id="time" class="badge">0.00s</span>
      <span class="toolbarSep"></span>
    </span>
    <button id="onionToggle" class="mini" data-i18n="onionBtn" data-i18n-title="onionBtnT"></button>
    <input type="range" id="onionRange" min="0" max="5" step="1" value="2" style="max-width:70px" data-i18n-aria="onionRangeL">
    <span id="onionRangeVal" class="badge">2</span>
    <span class="toolbarSep"></span>
    <button id="boneToggle" class="mini" data-i18n="boneBtn" data-i18n-title="boneBtnT"></button>
    <label class="hint" style="display:flex; align-items:center; gap:4px; cursor:pointer;" data-i18n-title="boneKeyT">
      <input type="checkbox" id="boneKeyToggle" style="width:13px; height:13px;"><span data-i18n="boneKeyLabel"></span>
    </label>
    <span class="toolbarSep"></span>
    <span class="hint" data-i18n="expL"></span>
    <button id="snap" class="mini" data-i18n="expPng" data-i18n-title="expPngT"></button>
    <button id="expApng" class="mini">APNG</button>
    <button id="expGif" class="mini">GIF</button>
    <button id="expWebm" class="mini">WebM</button>
  </div>
</div>
<div class="gutter" id="gutterR"></div>
<div id="right" class="tab-agent">
  <div id="rightTabs" role="tablist">
    <button class="rtTab" id="rtInspector" role="tab" data-i18n="hInspector"></button>
    <button class="rtTab on" id="rtAgent" role="tab"><span data-i18n="accAgent"></span><span class="accBadge" id="notesBadge">0</span></button>
    <button class="rtTab" id="rtVerify" role="tab" data-i18n="verifyTab"></button>
    <button class="rtTab" id="rtContract" role="tab" data-i18n="contractTab"></button>
  </div>
  <div id="rightBody">
    <div id="inspector"><div class="hint" data-i18n="noSel"></div></div>
    <div id="graphDetails" style="display:none"><div class="hint" data-i18n="graphNoSel"></div></div>
  </div>
  <div id="verifyPane">
    <div class="vHead"><button id="verifyRun" data-i18n="verifyRun"></button><span class="vSummary" id="verifySummary"></span></div>
    <div class="hint" data-i18n="verifyHint"></div>
    <div id="verifyBody"></div>
  </div>
  <div id="contractPane">
    <div class="vHead"><button id="contractRun" data-i18n="contractRun"></button><span class="vSummary" id="contractSummary"></span></div>
    <div class="hint" data-i18n="contractHint"></div>
    <div id="contractBody"></div>
  </div>
  <div id="agentPane">
    <div id="agentSettings">
      <label>
        <input id="agentDirect" type="checkbox">
        <span data-i18n="agentDirect"></span>
      </label>
      <div id="agentDirectFields" hidden>
        <label for="agentProvider" data-i18n="agentProvider"></label>
        <select id="agentProvider">
          <option value="openai" data-i18n="agentOpenai"></option>
          <option value="anthropic" data-i18n="agentAnthropic"></option>
          <option value="ollama" data-i18n="agentOllama"></option>
        </select>
        <label for="agentEndpoint" data-i18n="agentEndpoint"></label>
        <input id="agentEndpoint" type="url"
          autocomplete="off" spellcheck="false">
        <label for="agentModel" data-i18n="agentModel"></label>
        <input id="agentModel" autocomplete="off" spellcheck="false">
        <label for="agentKey" data-i18n="agentKey"></label>
        <input id="agentKey" type="password"
          autocomplete="new-password" spellcheck="false">
        <div class="hint" data-i18n="agentDisclosure"></div>
        <button id="agentConnect" data-i18n="agentConnect"></button>
        <span class="hint" id="agentUsage"></span>
      </div>
    </div>
    <div id="chatLog"></div>
    <div class="row">
      <input type="checkbox" id="aiCtxCheck" data-i18n-aria="aiCtxCheckA">
      <span class="badge" id="aiCtxChip" style="flex:1; text-align:left; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" data-i18n-title="aiCtxChipT"></span>
    </div>
    <textarea id="aiText" data-i18n-ph="aiPlaceholder"></textarea>
    <div class="row">
      <button id="aiSend" class="primary" data-i18n="aiSend"></button>
      <span class="hint" id="aiState"></span>
    </div>
    <div class="hint" data-i18n="aiHint"></div>
  </div>
</div>
</div>
<div id="dockGutter"></div>
<div id="dock">
  <div class="dockPane" id="dockConsole">
    <div class="row"><span class="hint" style="flex:1" data-i18n="hLog"></span><button class="mini" id="logClear" data-i18n="clear"></button></div>
    <div id="log"></div>
  </div>
  <div class="dockPane" id="dockProblems">
    <div id="problems"><span class="hint" data-i18n="probNone"></span></div>
  </div>
  <div class="dockPane" id="dockChanges">
    <div class="hint" data-i18n="snapHint"></div>
    <div id="snapList"><span class="hint">-</span></div>
    <div class="row">
      <input type="text" id="snapName" data-i18n-ph="snapNamePh">
      <button id="snapSave" class="mini" data-i18n="snapSave"></button>
    </div>
  </div>
  <div class="dockPane" id="dockScene">
    <textarea id="scene" spellcheck="false" data-i18n-ph="scenePlaceholder" style="min-height:96px"></textarea>
    <div class="row">
      <button id="apply" class="primary" data-i18n="rebuild"></button>
      <button id="fmt" class="mini" data-i18n="format"></button>
    </div>
  </div>
</div>
<div id="statusbar">
  <span class="sbTab" data-dock="Console"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M4.5 6.5 6.5 8l-2 1.5M8.5 10h3"/></svg><span data-i18n="dockConsole"></span></span>
  <span class="sbTab" data-dock="Problems"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M8 2.2 14.5 13.5h-13z"/><path d="M8 6.5v3M8 11.4v.1"/></svg><span data-i18n="dockProblems"></span><span class="sbCount" id="probCount"></span></span>
  <span class="sbTab" data-dock="Changes"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="4" cy="4" r="2"/><circle cx="4" cy="12" r="2"/><circle cx="12" cy="8" r="2"/><path d="M4 6v4M6 4h2a2 2 0 0 1 2 2v0"/></svg><span data-i18n="dockChanges"></span><span class="sbCount" id="snapCount"></span></span>
  <span class="sbTab" id="sbScene" data-dock="Scene"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 3 3 8l3 5M10 3l3 5-3 5"/></svg><span data-i18n="dockScene"></span></span>
  <span class="sbRight"><span id="sbInfo"></span></span>
</div>
<div id="guide">
  <div class="ghead"><b data-i18n="guideTitle"></b><button id="guideClose" data-i18n-aria="close">×</button></div>
  <div class="gstep" id="gstep1"><span class="gcheck">✓</span><span data-i18n="guide1"></span></div>
  <div class="gstep" id="gstep2"><span class="gcheck">✓</span><span data-i18n="guide2"></span></div>
  <div class="gstep" id="gstep3"><span class="gcheck">✓</span><span data-i18n="guide3"></span></div>
</div>
<div id="toasts"></div>
<div id="helpWrap"><div id="help">
  <h3 data-i18n="helpTitle"></h3>
  <p data-i18n="helpIntro"></p>
  <h4 data-i18n="helpFlowT"></h4>
  <ul>
    <li data-i18n="helpFlow1"></li>
    <li data-i18n="helpFlow2"></li>
    <li data-i18n="helpFlow3"></li>
    <li data-i18n="helpFlow4"></li>
  </ul>
  <h4 data-i18n="helpPanelT"></h4>
  <ul>
    <li data-i18n="helpP1"></li>
    <li data-i18n="helpP2"></li>
    <li data-i18n="helpP3"></li>
    <li data-i18n="helpP4"></li>
    <li data-i18n="helpP5"></li>
    <li data-i18n="helpP6"></li>
  </ul>
  <p style="text-align:right"><button id="helpClose" data-i18n="close"></button></p>
</div></div>
<div id="assetPickWrap"><div id="assetPick">
  <h3 data-i18n="assetPickTitle"></h3>
  <div class="hint" data-i18n="assetPickHint"></div>
  <div id="assetPickGrid"></div>
  <p style="text-align:right; margin-top:10px"><button id="assetPickCancel" data-i18n="close"></button></p>
</div></div>
<script src="/rive.js"></script>
<script>
// ---- i18n ----------------------------------------------------------------
// 辞書本体は src/studioI18n/ の言語ファイル。TS 側が JSON にしてここへ埋め込む（I18N_DATA）。
// ここは言語の選択・切替・文言の引き当てだけを持つ。
const I18N_DATA = ${I18N_DATA_JSON};
const { dict: I18N, order: LANG_ORDER, names: LANG_NAMES } = I18N_DATA;
const LANGS = LANG_ORDER.filter((c) => I18N[c]); // 辞書があり、切替ボタンに出す言語
// 保存値 → navigator.language（完全一致 → 言語部分一致）の順に採る。辞書の無い言語は選ばない
function matchLang(tag) {
  const want = String(tag || '').toLowerCase();
  if (!want) return null;
  const exact = LANGS.find((c) => c.toLowerCase() === want);
  if (exact) return exact;
  const base = want.split('-')[0];
  return LANGS.find((c) => c.toLowerCase().split('-')[0] === base) || null;
}
let lang = matchLang(localStorage.getItem('rive-mcp-lang')) || matchLang(navigator.language) || 'en';
// 未翻訳キーは en、en にも無ければ ja、それも無ければキー名をそのまま出す
const t = (k) => {
  const v = (I18N[lang] || {})[k] ?? (I18N.en || {})[k] ?? (I18N.ja || {})[k];
  return v ?? k;
};
// data-i18n の静的文言に加え、JS が組み立てた動的部分（一覧・チャット・ステータス・タイムライン等）も
// 毎回すべて作り直す。閉じたアコーディオンの中身も DOM には在るので、ここで更新しておけば開いたとき最新の言語になる。
function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  renderLangMenu();
}
// 動的描画。まだ定義されていない初回呼び出しや、状態が無い間の例外で全体が止まらないよう 1 件ずつ守る
function rerenderDynamic() {
  const steps = [
    () => renderInputs(), () => buildTree(), () => renderInspector(), () => renderTimeline(),
    () => renderGraphFindings(), () => renderGraphDetails(), () => { if (graphMode) renderSmGraph(); },
    () => renderChat(), () => loadSnapshots(), () => updateAiContextChip(),
    () => { const sel = $('artboardSel'); renderArtboardTabs(Array.from(sel.options).map((o) => o.value), sel.value); },
    () => { $('connDot').title = t($('connDot').classList.contains('off') ? 'connOffT' : 'connT'); },
  ];
  for (const f of steps) { try { f(); } catch (e) { console.error('i18n rerender', e); } }
}
function renderLangMenu() {
  const menu = document.getElementById('langMenu');
  menu.textContent = '';
  for (const c of LANGS) {
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', c === lang ? 'true' : 'false');
    const chk = document.createElement('span'); chk.className = 'chk'; chk.textContent = c === lang ? '✓' : '';
    const nm = document.createElement('span'); nm.textContent = LANG_NAMES[c] || c;
    b.appendChild(chk); b.appendChild(nm);
    b.onclick = () => { setLang(c); closeLangMenu(); };
    menu.appendChild(b);
  }
}
function setLang(c) {
  lang = c;
  try { localStorage.setItem('rive-mcp-lang', lang); } catch { /* 保存できなくても切替は有効 */ }
  applyLang();
  rerenderDynamic();
}
function closeLangMenu() {
  document.getElementById('langMenu').hidden = true;
  document.getElementById('langBtn').setAttribute('aria-expanded', 'false');
}
document.getElementById('langBtn').onclick = (e) => {
  e.stopPropagation();
  const menu = document.getElementById('langMenu');
  const open = menu.hidden;
  menu.hidden = !open;
  document.getElementById('langBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
};
document.addEventListener('click', (e) => { if (!e.target.closest('#langWrap')) closeLangMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLangMenu(); });

// ---- 基本状態 ----------------------------------------------------------------
const logEl = document.getElementById('log');
// イベントログ: type別の色ドット付き行（state=accent / event=warn / error=accent-2 / info=faint）
const log = (m, type) => {
  const row = document.createElement('div'); row.className = 'lrow';
  const dot = document.createElement('span'); dot.className = 'ldot' + (type ? ' ' + type : '');
  const tx = document.createElement('span'); tx.textContent = new Date().toLocaleTimeString() + '  ' + m;
  row.appendChild(dot); row.appendChild(tx);
  logEl.prepend(row);
  while (logEl.childNodes.length > 80) logEl.removeChild(logEl.lastChild);
};
// トースト通知（右下・3秒でフェード。ガイドカード表示中はその上に積む）
function toast(m, kind) {
  const box = document.getElementById('toasts');
  const g = document.getElementById('guide');
  box.style.bottom = (g && g.style.display !== 'none' && g.offsetHeight) ? (g.offsetHeight + 28) + 'px' : '16px';
  const d = document.createElement('div');
  d.className = 'toast' + (kind === 'err' ? ' err' : '');
  d.textContent = m;
  box.appendChild(d);
  setTimeout(() => d.classList.add('fade'), 2600);
  setTimeout(() => d.remove(), 3000);
}
// 初回ガイドのステップ達成チェック
function guideStep(n) {
  const el = document.getElementById('gstep' + n);
  if (el) el.classList.add('done');
}
rive.RuntimeLoader.setWasmUrl('/rive.wasm');

let r = null, mode = 'sm', scrubAnim = null, scrubDur = 1, paused = false;
let sceneSpec = null;       // シーンJSONモード時の spec（編集の正本）
let imageSizes = {};        // 画像id → natural size
let gTree = null;           // rivのみモードの構造（/tree）
let gSm = null;             // SMグラフ用の全アートボード×ステートマシン構造（/sm。scene/rivのみ両モード共通）
let gBones = null;          // ボーンオーバーレイ用の全アートボードのボーン階層（/bones。scene/rivのみ両モード共通）
let graphMode = false;      // 左タブ「SMグラフ」がアクティブか（ステージのcanvasに代わりSVGを表示）
let graphSel = null;        // {kind:'state', layerName, id, s} | {kind:'transition', layerName, tr}
let graphActiveNames = [];  // SM実行中: StateChangeイベントで報告された現在アクティブなstate名（ハイライト用）
let sel = null;             // {src:'scene', kind, obj} | {src:'riv', node}
let keySel = null;          // {tr, k, riv?} 選択中キーフレームの「直近操作した1件」（インスペクタ/カーブエディタが参照）
let multiSel = [];          // 選択中キーフレーム群（矩形選択/Shift+クリック）。常に keySel を含む（0件ならkeySelもnull）
let clipboard = null;       // Ctrl+Cでコピーしたキーフレーム群 { riv, items:[...] }（doCopySelection参照）
let rivAnimData = null;     // rivのみモード: /anim のレスポンス（現在のアートボード/アニメーション）
// rivのみモードのUndo/Redo: JSONモデルが無いため、ファイル全体のスナップショット（base64）で代用
let rivUndoStack = [];
let rivRedoStack = [];
const RIV_HISTORY_MAX = 30;
let rivSnapshotPending = null; // Promise<string|null> — ドラッグ/クリック開始時に確保した「編集前」スナップショット
const cv = document.getElementById('cv');
const $ = (id) => document.getElementById(id);

// ---- Undo/Redo（シーンJSONモードのみ・最大50段） -------------------------------
const HISTORY_MAX = 50;
let history = [];
let redoStack = [];
function pushHistory() {
  if (!sceneSpec) return;
  try {
    history.push(JSON.parse(JSON.stringify(sceneSpec)));
    if (history.length > HISTORY_MAX) history.shift();
    redoStack = [];
  } catch {}
}
// spec が作り直されても、同じ id の対象が残っていれば選択し直す
function findSceneSel(was) {
  if (!was || was.src !== 'scene' || !sceneSpec) return null;
  const ab = abSpec();
  if (was.kind === 'artboard') return { src: 'scene', kind: 'artboard', obj: ab };
  const list = { shape: ab.shapes, image: ab.images, text: ab.texts, group: ab.groups, bone: ab.bones, nested: ab.nested }[was.kind];
  const obj = (list ?? []).find((o) => o.id === was.obj.id);
  return obj ? { src: 'scene', kind: was.kind, obj } : null;
}
function findRivSel(was) {
  if (!was || was.src !== 'riv' || !gTree) return null;
  for (const ab of gTree.artboards ?? []) {
    const node = ab.nodes.find((n) => n.index === was.node.index && n.type === was.node.type && n.name === was.node.name);
    if (node) return { src: 'riv', node };
  }
  return null;
}
function afterHistoryChange() {
  sel = findSceneSel(sel); clearKeySel();
  $('scene').value = JSON.stringify(sceneSpec, null, 2);
  buildTree(); renderInspector(); drawSelBox(); renderTimeline();
  doRebuild();
}
function performUndo() {
  if (sceneSpec) {
    if (!history.length) return;
    redoStack.push(JSON.parse(JSON.stringify(sceneSpec)));
    if (redoStack.length > HISTORY_MAX) redoStack.shift();
    sceneSpec = history.pop();
    afterHistoryChange();
    log(t('undoDone'));
    toast(t('undoDone'));
    return;
  }
  performRivUndo();
}
function performRedo() {
  if (sceneSpec) {
    if (!redoStack.length) return;
    history.push(JSON.parse(JSON.stringify(sceneSpec)));
    if (history.length > HISTORY_MAX) history.shift();
    sceneSpec = redoStack.pop();
    afterHistoryChange();
    log(t('redoDone'));
    toast(t('redoDone'));
    return;
  }
  performRivRedo();
}
// rivのみモードのUndo/Redo: ファイル全体のbase64スナップショットを差し戻す。
// 選択中キーフレームの復元はSSE 'reload' ハンドラのcapture/restoreに任せる（一元化）。
async function currentRivBase64() {
  try {
    const buf = new Uint8Array(await (await fetch('/file.riv?' + Date.now())).arrayBuffer());
    return b64FromBytes(buf);
  } catch { return null; }
}
async function performRivUndo() {
  if (!rivUndoStack.length) return;
  const prevB64 = rivUndoStack.pop();
  const curB64 = await currentRivBase64();
  if (curB64) { rivRedoStack.push(curB64); if (rivRedoStack.length > RIV_HISTORY_MAX) rivRedoStack.shift(); }
  await fetch('/riv-restore', { method: 'POST', body: JSON.stringify({ bytesBase64: prevB64 }) });
  log(t('undoDone'));
  toast(t('undoDone'));
}
async function performRivRedo() {
  if (!rivRedoStack.length) return;
  const nextB64 = rivRedoStack.pop();
  const curB64 = await currentRivBase64();
  if (curB64) { rivUndoStack.push(curB64); if (rivUndoStack.length > RIV_HISTORY_MAX) rivUndoStack.shift(); }
  await fetch('/riv-restore', { method: 'POST', body: JSON.stringify({ bytesBase64: nextB64 }) });
  log(t('redoDone'));
  toast(t('redoDone'));
}
async function pushRivUndoSnapshot() {
  if (rivSnapshotPending) return rivSnapshotPending;
  rivSnapshotPending = currentRivBase64();
  return rivSnapshotPending;
}
async function commitRivSnapshot() {
  if (!rivSnapshotPending) return;
  const b64 = await rivSnapshotPending;
  rivSnapshotPending = null;
  if (!b64) return;
  rivUndoStack.push(b64);
  if (rivUndoStack.length > RIV_HISTORY_MAX) rivUndoStack.shift();
  rivRedoStack = [];
}

let rivName = 'scene';
async function loadState() {
  const st = await (await fetch('/state')).json();
  sceneSpec = st.scene ?? null;
  imageSizes = st.imageSizes ?? {};
  if (st.rivName) rivName = st.rivName.toLowerCase().endsWith('.riv') ? st.rivName.slice(0, -4) : st.rivName;
  if (sceneSpec) $('scene').value = JSON.stringify(sceneSpec, null, 2);
  $('fileinfo').textContent = (st.rivName || '-') + (st.bytes ? ' · ' + (st.bytes / 1024).toFixed(1) + ' KB · ' + st.objects + ' obj · v' + st.version : '');
  updateNotesBadge(st.pendingNotes || 0);
  if (!sceneSpec) {
    try { gTree = await (await fetch('/tree')).json(); } catch { gTree = null; }
  }
  try { gSm = await (await fetch('/sm')).json(); } catch { gSm = null; }
  try { gBones = await (await fetch('/bones')).json(); } catch { gBones = null; }
  return st;
}
function updateNotesBadge(n) {
  const b = $('notesBadge');
  b.style.display = n > 0 ? 'inline-block' : 'none';
  b.textContent = n;
}

// ---- 再生速度（アニメ単体再生モード限定・独自rAFループでscrubを駆動） -------------------
let playSpeed = 1;
let animRafId = null;
let animLastTs = null;
let animCurT = 0;
function stopAnimLoop() {
  if (animRafId) cancelAnimationFrame(animRafId);
  animRafId = null; animLastTs = null;
}
function animLoopStep(ts) {
  if (paused || mode !== 'anim' || !r) { animRafId = null; return; }
  if (animLastTs == null) animLastTs = ts;
  const dt = (ts - animLastTs) / 1000 * playSpeed;
  animLastTs = ts;
  animCurT += dt;
  if (scrubDur > 0 && animCurT > scrubDur) animCurT = animCurT % scrubDur;
  seekTo(animCurT, { fromPlayback: true });
  animRafId = requestAnimationFrame(animLoopStep);
}
function startAnimLoopIfNeeded() {
  if (mode === 'anim' && !paused && animRafId == null) {
    clearOnionCanvas(); // 再生中はオニオンスキンを自動オフ
    animLastTs = null;
    animRafId = requestAnimationFrame(animLoopStep);
  }
}

// ---- Rive 起動 ---------------------------------------------------------------
// 非表示（display:none の iframe など）の間はキャンバスの寸法が 0 になる。その値で描画面を作ると
// width=height=0 が残り、表示に戻しても空のままでクリックも当たらないので、大きさが出るまで待つ
let needsFit = false;
function fitCanvas() {
  needsFit = !$('stage').clientWidth || !$('stage').clientHeight;
  if (needsFit || !r) return;
  r.resizeDrawingSurfaceToCanvas();
}
new ResizeObserver(() => {
  if (!needsFit) return;
  fitCanvas();
  if (needsFit || !r) return;
  if (paused || mode === 'anim') { try { r.drawFrame(); } catch {} }
  drawSelBox();
}).observe($('stage'));
let bootSeq = 0; // 連続リロード時に破棄済みインスタンスの stale コールバックを無視する
let playedSec = 0; // ステートマシンを再生した累計秒。読み直し後に同じ所まで早送りする
let pendingResume = null; // 読込前に次の reload が来ても、直前の位置を失わないために持つ
const RESUME_MAX_SEC = 30; // 早送りの上限（同期処理で画面が固まらないように）
function captureResume() {
  if (pendingResume) return pendingResume;
  if (!r) return null;
  const inputs = {};
  if (mode === 'sm') {
    try {
      for (const i of r.stateMachineInputs($('smSel').value) ?? []) {
        if (i.type !== rive.StateMachineInputType.Trigger) inputs[i.name] = i.value;
      }
    } catch {}
  }
  return { t: mode === 'anim' ? curTimeSec : playedSec, paused, inputs };
}
// ステートマシンは任意時刻へ飛べないので、入力値を戻してから経過時間ぶん進める。
// trigger・ポインタ操作で移った状態は再現できない
function resumeStateMachine(res) {
  try {
    for (const i of r.stateMachineInputs($('smSel').value) ?? []) if (i.name in res.inputs) i.value = res.inputs[i.name];
  } catch {}
  let left = Math.min(res.t, RESUME_MAX_SEC);
  // 長く再生した後は刻みを粗くして、大きな作品でも待たせない（30 秒で 180 回）
  const step = Math.max(1 / 30, left / 180);
  while (left > 1e-6) {
    const dt = Math.min(step, left);
    // 途中の刻みでは図形の再計算をしない（advanceAndApply を毎回呼ぶと 1,000 図形の作品で 10 秒かかる）
    for (const sm of r.animator.stateMachines) sm.advance(dt);
    // SM の無いアートボードは既定のアニメーションが流れているので、同じだけ進める
    for (const a of r.animator.animations) { a.advance(dt); a.apply(1); }
    left -= dt;
  }
  for (const sm of r.animator.stateMachines) sm.advanceAndApply(0);
  playedSec = res.t;
  renderInputs();
}
function boot(artboard, smName, animName, resume) {
  if (r) { try { r.cleanup(); } catch {} r = null; }
  const myBoot = ++bootSeq;
  rivAnimData = null; // アートボード/SM/アニメ切替・再読込のたびに /anim キャッシュを破棄
  graphActiveNames = []; // 切替のたびにSMグラフのアクティブstateハイライトをリセット
  stopAnimLoop();
  clearOnionCanvas(); // アートボード/SM/アニメ切替のたびにオニオンスキンの残像を消す
  paused = false; $('pauseBtn').textContent = '⏸';
  playedSec = 0;
  pendingResume = resume ?? null;
  const opts = {
    src: '/file.riv?' + Date.now(),
    canvas: cv,
    autoplay: true,
    autoBind: true,
    onLoad: () => {
      if (myBoot !== bootSeq) return;
      fitCanvas();
      populate();
      updateAiContextChip();
      const defaultSM = $('smSel').value;
      if (mode === 'sm' && !smName && defaultSM && defaultSM !== '-') {
        boot(artboard ?? r.activeArtboard, defaultSM, undefined, resume);
        return;
      }
      pendingResume = null;
      if (resume?.paused) { paused = true; $('pauseBtn').textContent = '▶'; }
      if (mode === 'anim') {
        try { r.pause(); } catch {}
        animCurT = resume?.t ?? 0;
        if (resume) seekTo(animCurT);
        startAnimLoopIfNeeded();
      } else if (resume) {
        try {
          resumeStateMachine(resume);
          if (resume.paused) { r.pause(); r.drawFrame(); }
        } catch (e) { log('resume: ' + e, 'error'); }
      }
      $('status').textContent = 'ready';
      guideStep(1);
      drawSelBox();
      ensureBoneTick();
    },
    onLoadError: (e) => {
      if (myBoot !== bootSeq) return;
      $('status').textContent = 'load error'; log('load error: ' + e, 'error');
    },
  };
  if (artboard) opts.artboard = artboard;
  if (mode === 'sm') { if (smName) opts.stateMachines = smName; }
  else if (animName) { opts.animations = animName; }
  r = new rive.Rive(opts);
  r.on(rive.EventType.Advance, (e) => { if (myBoot === bootSeq && mode === 'sm' && !paused) playedSec += Number(e.data) || 0; });
  r.on(rive.EventType.RiveEvent, (e) => log('event: ' + JSON.stringify(e.data), 'event'));
  r.on(rive.EventType.StateChange, (e) => {
    log('state: ' + JSON.stringify(e.data), 'state');
    graphActiveNames = Array.isArray(e.data) ? e.data : [];
    if (graphMode) updateGraphActiveHighlight();
  });
}

function setOptions(sel_, names, selected) {
  sel_.textContent = '';
  for (const n of names.length ? names : ['-']) {
    const o = document.createElement('option');
    o.textContent = n;
    if (n === selected) o.selected = true;
    sel_.appendChild(o);
  }
}
function populate() {
  const contents = r.contents;
  const abNames = (contents?.artboards ?? []).map(a => a.name);
  setOptions($('artboardSel'), abNames, r.activeArtboard);
  const ab = (contents?.artboards ?? []).find(a => a.name === r.activeArtboard) ?? contents?.artboards?.[0];
  setOptions($('smSel'), (ab?.stateMachines ?? []).map(s => s.name));
  setOptions($('animSel'), ab?.animations ?? []);
  renderInputs();
  buildTree();
  renderGraphFindings();
  if (graphMode) renderSmGraph();
  renderArtboardTabs(abNames, r.activeArtboard);
}

// ---- マルチアートボードタブ（appbar直下。2枚以上のときのみ表示） -----------------------
// 実体は既存の artboardSel(<select>、playPane内)と同じ状態を駆動する。切替の唯一の入口は switchArtboard()。
function renderArtboardTabs(names, active) {
  const bar = $('artboardTabs');
  bar.textContent = '';
  bar.classList.toggle('show', names.length > 1);
  if (names.length <= 1) return;
  for (const n of names) {
    const b = document.createElement('button');
    b.className = 'abTab' + (n === active ? ' on' : '');
    b.textContent = n;
    b.title = t('abTabsHint') + ': ' + n;
    b.onclick = () => switchArtboard(n);
    bar.appendChild(b);
  }
}
function switchArtboard(name) {
  if ($('artboardSel').value === name && r && r.activeArtboard === name) return;
  $('artboardSel').value = name;
  mode = 'sm'; sel = null; clearKeySel();
  boot(name);
  renderTimeline();
}

function renderInputs() {
  const box = $('inputs');
  box.textContent = '';
  const dimSpan = (msg) => { const s = document.createElement('span'); s.className = 'hint'; s.textContent = msg; box.appendChild(s); };
  if (!r) return dimSpan('-');
  if (mode !== 'sm') return dimSpan(t('animOnly'));
  const smName = $('smSel').value;
  let inputs = [];
  try { inputs = r.stateMachineInputs(smName) ?? []; } catch {}
  if (!inputs.length) return dimSpan(t('noInputs'));
  for (const inp of inputs) {
    const row = document.createElement('div'); row.className = 'row';
    const label = document.createElement('label'); label.textContent = inp.name;
    row.appendChild(label);
    if (inp.type === rive.StateMachineInputType.Trigger) {
      const b = document.createElement('button'); b.textContent = t('fire');
      b.onclick = () => { inp.fire(); log('fire: ' + inp.name); };
      row.appendChild(b);
    } else if (inp.type === rive.StateMachineInputType.Boolean) {
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!inp.value;
      c.onchange = () => { inp.value = c.checked; log(inp.name + ' = ' + c.checked); };
      row.appendChild(c);
    } else {
      const s = document.createElement('input'); s.type = 'range'; s.min = -100; s.max = 100; s.step = 1; s.value = inp.value ?? 0;
      const n = document.createElement('input'); n.type = 'text'; n.className = 'num'; n.value = inp.value ?? 0;
      s.oninput = () => { inp.value = Number(s.value); n.value = s.value; };
      n.onchange = () => { inp.value = Number(n.value); s.value = n.value; };
      row.appendChild(s); row.appendChild(n);
    }
    box.appendChild(row);
  }
}

// ---- シーンspec ヘルパー -------------------------------------------------------
function abSpec() {
  if (!sceneSpec) return null;
  if (sceneSpec.artboards?.length) {
    const name = $('artboardSel').value;
    return sceneSpec.artboards.find(a => a.name === name) ?? sceneSpec.artboards[0];
  }
  return sceneSpec; // 単一アートボード形式（トップレベルに shapes 等）
}
function abDims() {
  if (sceneSpec) {
    const ab = abSpec();
    if (ab && ab.width) return { w: ab.width, h: ab.height };
    if (sceneSpec.artboard) return { w: sceneSpec.artboard.width, h: sceneSpec.artboard.height };
  }
  if (gTree) {
    const ab = gTree.artboards.find(a => a.name === $('artboardSel').value) ?? gTree.artboards[0];
    if (ab) return { w: ab.width, h: ab.height };
  }
  return { w: 500, h: 500 };
}
// グループ/ボーン親チェーンの累積オフセット（回転は近似無視）
function parentOffset(parentId, ab) {
  let x = 0, y = 0, guard = 0;
  let cur = parentId;
  while (cur && guard++ < 20) {
    const g = (ab.groups ?? []).find(g => g.id === cur);
    if (g) { x += g.x; y += g.y; cur = g.parent; continue; }
    const b = (ab.bones ?? []).find(b => b.id === cur);
    if (b) { x += b.x ?? 0; y += b.y ?? 0; cur = b.parent; continue; }
    break;
  }
  return { x, y };
}
function bboxOf(kind, o, ab) {
  const po = parentOffset(o.parent, ab);
  const wx = po.x + o.x, wy = po.y + o.y;
  let w = 60, h = 60;
  if (kind === 'shape') { w = o.width ?? 60; h = o.height ?? 60;
    if (o.type === 'polygon' && o.points?.length) {
      const xs = o.points.map(p => p.x), ys = o.points.map(p => p.y);
      w = Math.max(...xs) - Math.min(...xs); h = Math.max(...ys) - Math.min(...ys);
    }
  } else if (kind === 'image') {
    const nat = imageSizes[o.id];
    const s = o.scale ?? 1;
    if (nat) { w = nat.width * s; h = nat.height * s; }
  } else if (kind === 'text') {
    const fs = o.runs?.[0]?.fontSize ?? 32;
    w = o.width ?? Math.max(60, (o.runs?.[0]?.text?.length ?? 4) * fs * 0.55);
    h = o.height ?? fs * 1.4;
  } else if (kind === 'group') { w = 24; h = 24; }
  return { x: wx, y: wy, w, h };
}
// キャンバス座標 ⇔ アートボード座標（Fit.Contain・中央揃え前提）
function stageMap() {
  const rect = cv.getBoundingClientRect();
  const stageRect = $('stage').getBoundingClientRect();
  const { w: aw, h: ah } = abDims();
  const s = Math.min(rect.width / aw, rect.height / ah);
  return {
    s,
    ox: rect.left - stageRect.left + (rect.width - aw * s) / 2,
    oy: rect.top - stageRect.top + (rect.height - ah * s) / 2,
    rect, stageRect,
  };
}
function positionOnionCanvas() {
  const oc = $('onionCv');
  if (!oc) return;
  const rect = cv.getBoundingClientRect();
  const stageRect = $('stage').getBoundingClientRect();
  oc.style.left = (rect.left - stageRect.left) + 'px';
  oc.style.top = (rect.top - stageRect.top) + 'px';
  oc.style.width = rect.width + 'px';
  oc.style.height = rect.height + 'px';
  // 内部解像度が変わった場合のみ更新（キャンバスの内容がクリアされるため頻繁には触らない）
  if (oc.width !== cv.width) oc.width = cv.width;
  if (oc.height !== cv.height) oc.height = cv.height;
}
function drawSelBox() {
  positionOnionCanvas();
  renderBoneOverlay();
  const box = $('selBox');
  if (!sel || sel.src !== 'scene') { box.style.display = 'none'; return; }
  const ab = abSpec();
  const bb = bboxOf(sel.kind, sel.obj, ab);
  const m = stageMap();
  box.style.display = 'block';
  box.style.left = (m.ox + (bb.x - bb.w / 2) * m.s) + 'px';
  box.style.top = (m.oy + (bb.y - bb.h / 2) * m.s) + 'px';
  box.style.width = (bb.w * m.s) + 'px';
  box.style.height = (bb.h * m.s) + 'px';
  box.classList.toggle('rz', ['shape', 'image', 'text'].includes(sel.kind));
}

// ---- 階層ツリー ---------------------------------------------------------------
// タイプ別インラインSVGアイコン（14px・stroke currentColor）
const KIND_ICON = {
  shape: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="2.5" width="9" height="9" rx="1"/></svg>',
  image: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2" y="2.5" width="10" height="9" rx="1"/><circle cx="5.2" cy="5.6" r="1"/><path d="M3 10.5 6 7.5l2 2 1.8-1.8 1.2 1.3"/></svg>',
  text: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3.5 4V3h7v1M7 3v8M5.7 11h2.6"/></svg>',
  group: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M7 2.2 11.8 7 7 11.8 2.2 7z"/></svg>',
  bone: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="3.6" cy="3.6" r="1.6"/><circle cx="10.4" cy="10.4" r="1.6"/><path d="M4.8 4.8 9.2 9.2"/></svg>',
  nested: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="2.5" y="2.5" width="9" height="9" rx="1"/><path d="M7 2.5v9M2.5 7h9"/></svg>',
  artboard: '<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4.5 1.5v11M9.5 1.5v11M1.5 4.5h11M1.5 9.5h11"/></svg>',
};
const CHEV_SVG = '<svg viewBox="0 0 8 8"><path d="M2 1l4 3-4 3z" fill="currentColor"/></svg>';
// .riv の typeKey 名からアイコン種別へ。公式は型ごとにアイコンが違うので、
// 同名の Node と Shape が並んでも見分けが付くようにする
function rivKindIcon(type) {
  const ty = String(type || '').toLowerCase();
  if (ty.includes('bone')) return 'bone';
  if (ty.includes('text')) return 'text';
  if (ty.includes('image') || ty.includes('asset')) return 'image';
  if (ty.includes('nested')) return 'nested';
  if (ty === 'node' || ty.includes('group') || ty.includes('solo') || ty.includes('layout')) return 'group';
  return 'shape';
}
const collapsedTree = new Set();
let treeQuery = '';        // 階層の絞り込み文字列
let treeSeeded = false;    // 既定の折り畳み（アートボード直下まで）を一度だけ適用する
let treeKeys = [];         // 今回の描画で存在した折り畳みキー（Expand All / Collapse All 用）
let treeChildKeys = null;  // key -> 子孫キー配列（Deep Expand / Deep Collapse 用）
let rootKeyForSeed = null; // アートボード行のキー（既定の展開深さを決めるのに使う）

// 公式の階層は「開閉できる木」であることが前提。.riv を直接読んだときも
// parentId から実際の親子関係を組み立てる（以前は深さだけ計算した平坦なリストだった）。
function buildTree() {
  const wrap = $('treeWrap');
  wrap.textContent = '';
  treeKeys = [];
  treeChildKeys = new Map();
  const q = treeQuery.trim().toLowerCase();
  const addNode = (label, type, depth, onClick, isOn, kid) => {
    const d = document.createElement('div');
    d.className = 'tnode' + (isOn ? ' on' : '');
    d.style.paddingLeft = (5 + depth * 12) + 'px';
    if (kid && kid.hasKids) {
      treeKeys.push(kid.key);
      const ch = document.createElement('span');
      ch.className = 'chev' + (collapsedTree.has(kid.key) && !q ? ' closed' : '');
      ch.innerHTML = CHEV_SVG;
      ch.onclick = (ev) => {
        ev.stopPropagation();
        if (collapsedTree.has(kid.key)) collapsedTree.delete(kid.key); else collapsedTree.add(kid.key);
        buildTree();
      };
      d.appendChild(ch);
    } else {
      const sp = document.createElement('span'); sp.className = 'chev'; sp.style.visibility = 'hidden';
      d.appendChild(sp);
    }
    const ic = document.createElement('span'); ic.className = 'ticon'; ic.innerHTML = KIND_ICON[type] ?? KIND_ICON.shape;
    const nm = document.createElement('span'); nm.className = 'tname'; nm.textContent = label;
    d.appendChild(ic); d.appendChild(nm);
    d.onclick = onClick;
    d.oncontextmenu = (ev) => { ev.preventDefault(); openTreeMenu(ev, kid ? kid.key : null); };
    wrap.appendChild(d);
    return d;
  };
  const hit = (name) => !q || String(name ?? '').toLowerCase().includes(q);
  if (sceneSpec) {
    const ab = abSpec();
    if (!ab) return;
    const abName = ab.name ?? sceneSpec.artboard?.name ?? 'Artboard';
    // グループ階層（parent チェーン）
    const groups = ab.groups ?? [];
    const hasChildrenOf = (id) =>
      groups.some(x => x.parent === id) ||
      (ab.bones ?? []).some(b => b.parent === id) ||
      [ab.shapes, ab.images, ab.texts, ab.nested].some(list => (list ?? []).some(o => (o.parent ?? null) === id));
    // 絞り込み中は、一致した要素とその祖先だけを残す
    const leavesOf = (parentId) =>
      [['shape', ab.shapes], ['image', ab.images], ['text', ab.texts], ['nested', ab.nested]]
        .flatMap(([kind, list]) => (list ?? []).filter(o => (o.parent ?? null) === parentId).map(o => [kind, o]));
    const subtreeHit = (id) =>
      hit(id) ||
      groups.filter(x => x.parent === id).some(g => subtreeHit(g.id)) ||
      (ab.bones ?? []).filter(b => b.parent === id).some(b => subtreeHit(b.id)) ||
      leavesOf(id).some(([, o]) => hit(o.id));
    const emitGroup = (g, depth, parentKey) => {
      if (q && !subtreeHit(g.id)) return;
      const key = 'g:' + g.id;
      registerChild(parentKey, key);
      addNode(g.id, 'group', depth, () => selectScene('group', g), sel?.obj === g, { key, hasKids: hasChildrenOf(g.id) });
      if (collapsedTree.has(key) && !q) return;
      for (const c of groups.filter(x => x.parent === g.id)) emitGroup(c, depth + 1, key);
      for (const b of (ab.bones ?? []).filter(b => b.parent === g.id)) emitBone(b, depth + 1, key);
      emitChildren(g.id, depth + 1);
    };
    const emitBone = (b, depth, parentKey) => {
      if (q && !subtreeHit(b.id)) return;
      const key = 'b:' + b.id;
      registerChild(parentKey, key);
      addNode(b.id, 'bone', depth, () => selectScene('bone', b), sel?.obj === b, { key, hasKids: hasChildrenOf(b.id) });
      if (collapsedTree.has(key) && !q) return;
      for (const c of (ab.bones ?? []).filter(x => x.parent === b.id)) emitBone(c, depth + 1, key);
      emitChildren(b.id, depth + 1);
    };
    const emitChildren = (parentId, depth) => {
      for (const [kind, o] of leavesOf(parentId)) {
        if (q && !hit(o.id)) continue;
        addNode(o.id, kind, depth, () => selectScene(kind, o), sel?.obj === o);
      }
    };
    // アートボード行自身も開閉できるようにする（chevron が無いと、グループを持たない
    // フラットなシーンでは「折りたためる行が1つも無い」状態になり操作が効かなく見える）
    const abKey = 'ab:' + abName;
    const abHasKids = groups.length > 0 || (ab.bones ?? []).length > 0 ||
      leavesOf(undefined).length > 0 || leavesOf(null).length > 0;
    addNode(abName, 'artboard', 0, () => selectScene('artboard', ab), sel?.kind === 'artboard',
      { key: abKey, hasKids: abHasKids });
    if (!collapsedTree.has(abKey) || q) {
      for (const g of groups.filter(g => !g.parent)) emitGroup(g, 1, abKey);
      for (const b of (ab.bones ?? []).filter(b => !groups.some(g => g.id === b.parent) && !(ab.bones ?? []).some(x => x.id === b.parent))) {
        if (!groups.some(g => g.id === b.parent)) emitBone(b, 1, abKey);
      }
      emitChildren(undefined, 1);
      emitChildren(null, 1);
    }
    rootKeyForSeed = abKey;
  } else if (gTree) {
    const ab = gTree.artboards.find(a => a.name === $('artboardSel').value) ?? gTree.artboards[0];
    if (!ab) { wrap.textContent = '-'; return; }
    const byLocal = new Map(ab.nodes.map(n => [n.local, n]));
    // parentId から本物の親子関係を組み立てる（親が居ないものはアートボード直下）
    const kidsOf = new Map();
    const roots = [];
    for (const n of ab.nodes) {
      const p = n.parentId;
      if (p !== null && p !== undefined && p !== 0 && byLocal.has(p)) {
        if (!kidsOf.has(p)) kidsOf.set(p, []);
        kidsOf.get(p).push(n);
      } else roots.push(n);
    }
    const nameOf = (n) => n.name ?? n.type;
    const hitCache = new Map();
    const subtreeHit = (n, guard = 0) => {
      if (!q) return true;
      if (hitCache.has(n.local)) return hitCache.get(n.local);
      let r = hit(nameOf(n));
      if (!r && guard < 40) r = (kidsOf.get(n.local) ?? []).some(c => subtreeHit(c, guard + 1));
      hitCache.set(n.local, r);
      return r;
    };
    let emitted = 0;
    const emit = (n, depth, parentKey) => {
      if (emitted > 2000) return;
      if (q && !subtreeHit(n)) return;
      const kids = kidsOf.get(n.local) ?? [];
      const key = 'r:' + n.local;
      registerChild(parentKey, key);
      emitted++;
      addNode(nameOf(n), rivKindIcon(n.type), depth,
        () => selectRiv(n), sel?.node === n, { key, hasKids: kids.length > 0 });
      if (collapsedTree.has(key) && !q) return;
      for (const c of kids) emit(c, depth + 1, key);
    };
    const abKey = 'ab:' + ab.name;
    addNode(ab.name, 'artboard', 0, () => {}, false, { key: abKey, hasKids: roots.length > 0 });
    if (!collapsedTree.has(abKey) || q) for (const n of roots) emit(n, 1, abKey);
    rootKeyForSeed = abKey;
  }
  // 既定は「アートボードとその直下まで開く」。157オブジェクトのファイルを開いた瞬間に破綻させない
  if (!treeSeeded && treeKeys.length) {
    treeSeeded = true;
    // アートボード行自身と、その直下の行は開いたままにする
    const keep = new Set([rootKeyForSeed, ...(treeChildKeys.get(null) ?? []), ...(treeChildKeys.get(rootKeyForSeed) ?? [])]);
    for (const k of treeKeys) if (!keep.has(k)) collapsedTree.add(k);
    if (collapsedTree.size) buildTree();
  }
}
function registerChild(parentKey, key) {
  const k = parentKey ?? null;
  if (!treeChildKeys.has(k)) treeChildKeys.set(k, []);
  treeChildKeys.get(k).push(key);
}
// ---- 階層の一括操作（公式の右クリックメニュー: Expand All / Collapse All / Deep 版） ----
function treeExpandAll() { collapsedTree.clear(); buildTree(); }
function treeCollapseAll() {
  // 見えている階層を畳む→再構築、を繰り返して全段を閉じる
  for (let i = 0; i < 12; i++) {
    const before = collapsedTree.size;
    for (const k of treeKeys) collapsedTree.add(k);
    buildTree();
    if (collapsedTree.size === before) break;
  }
}
function treeDeepSet(key, collapse) {
  if (!key) return;
  // 子孫キーを知るには一度すべて展開した状態で構築する必要がある
  const saved = new Set(collapsedTree);
  collapsedTree.clear();
  buildTree();
  const descendants = [];
  const collect = (k, guard = 0) => { if (guard > 60) return; descendants.push(k); for (const c of (treeChildKeys.get(k) ?? [])) collect(c, guard + 1); };
  collect(key);
  collapsedTree.clear();
  saved.forEach((k) => collapsedTree.add(k));
  for (const k of descendants) { if (collapse) collapsedTree.add(k); else collapsedTree.delete(k); }
  buildTree();
}
let treeMenuEl = null;
function closeTreeMenu() { if (treeMenuEl) { treeMenuEl.remove(); treeMenuEl = null; } }
function openTreeMenu(ev, key) {
  closeTreeMenu();
  const m = document.createElement('div');
  m.className = 'ctxMenu';
  const item = (labelKey, enabled, fn) => {
    const d = document.createElement('div');
    d.className = 'ctxItem' + (enabled ? '' : ' off');
    d.textContent = t(labelKey);
    if (enabled) d.onclick = () => { closeTreeMenu(); fn(); };
    m.appendChild(d);
  };
  item('deepExpand', !!key, () => treeDeepSet(key, false));
  item('deepCollapse', !!key, () => treeDeepSet(key, true));
  const sep = document.createElement('div'); sep.className = 'ctxSep'; m.appendChild(sep);
  item('expandAll', true, treeExpandAll);
  item('collapseAll', true, treeCollapseAll);
  document.body.appendChild(m);
  m.style.left = Math.min(ev.clientX, window.innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = Math.min(ev.clientY, window.innerHeight - m.offsetHeight - 8) + 'px';
  treeMenuEl = m;
}
window.addEventListener('click', closeTreeMenu);
window.addEventListener('blur', closeTreeMenu);

// ---- 選択 & インスペクタ --------------------------------------------------------
function selectScene(kind, obj) { sel = { src: 'scene', kind, obj }; showRightTab('inspector'); clearKeySel(); guideStep(2); buildTree(); renderInspector(); drawSelBox(); }
function selectRiv(node) { sel = { src: 'riv', node }; showRightTab('inspector'); clearKeySel(); buildTree(); renderInspector(); drawSelBox(); }

let rebuildTimer = null;
function scheduleRebuild(delay = 300) {
  $('scene').value = JSON.stringify(sceneSpec, null, 2);
  $('dirtyBadge').style.display = 'inline-block';
  guideStep(2);
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(doRebuild, delay);
}
async function doRebuild() {
  if (!sceneSpec) return;
  $('status').textContent = 'building…';
  const res = await (await fetch('/rebuild', { method: 'POST', body: JSON.stringify(sceneSpec) })).json();
  if (res.ok) { $('status').textContent = 'ready'; $('dirtyBadge').style.display = 'none'; }
  else { log(t('rebuildNg') + res.error, 'error'); toast(t('rebuildNg') + res.error, 'err'); $('status').textContent = 'error'; }
}
async function rivEditSet(index, name, value) {
  const res = await (await fetch('/edit', { method: 'POST', body: JSON.stringify([{ op: 'set', index, set: { [name]: value } }]) })).json();
  if (res.ok) log(t('editOk') + ': ' + name + ' = ' + value);
  else { log(t('editNg') + res.error, 'error'); toast(t('editNg') + res.error, 'err'); }
}

const round2 = (v) => Math.round(v * 100) / 100;
// 数値ラベルの横ドラッグで値変更（Figma/Rive流）
function bindLabelDrag(labelEl, input) {
  if (!input || input.type !== 'number' || !input._set) return;
  labelEl.classList.add('dragv');
  labelEl.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    labelEl.setPointerCapture(e.pointerId);
    const startX = e.clientX;
    const startV = Number(input.value) || 0;
    const step = Number(input.step) || 1;
    let pushed = false, lastApply = 0;
    const move = (ev) => {
      const nv = round2(startV + (ev.clientX - startX) * step);
      input.value = nv;
      if (!pushed) { pushHistory(); pushed = true; }
      const now = Date.now();
      if (now - lastApply > 120) { input._set(nv); lastApply = now; }
    };
    const up = () => {
      try { labelEl.releasePointerCapture(e.pointerId); } catch {}
      labelEl.removeEventListener('pointermove', move);
      labelEl.removeEventListener('pointerup', up);
      if (pushed) input._set(Number(input.value));
    };
    labelEl.addEventListener('pointermove', move);
    labelEl.addEventListener('pointerup', up);
  });
}
// ---- Animate モード: プロパティ行のキーボタン ------------------------------------
// 公式 Rive エディタでは、キーフレームはタイムラインからではなく
// インスペクタの各プロパティ横のダイヤ型ボタンから打つ。「キーの作り方が分からない」を
// 構造的に潰しているのはこの作法なので、そのまま踏襲する。3状態:
//   中空グレー = キーなし / 青枠 = アニメ済みだが再生ヘッド上にキーなし / 青塗り = 再生ヘッド上にキーあり
const ANIMATABLE_PROPS = new Set(['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'width', 'height', 'fillColor']);
const KEY_SVG = '<svg viewBox="0 0 12 12"><path d="M6 1.2 10.8 6 6 10.8 1.2 6z"/></svg>';

function animKeyContext() {
  if (editMode !== 'animate' || mode !== 'anim') return null;
  if (sceneSpec) {
    const ab = abSpec();
    const anim = (ab?.animations ?? []).find((a) => a.name === scrubAnim);
    if (!anim) return null;
    return { kind: 'scene', anim, fps: anim.fps ?? 60, dur: anim.duration ?? 60 };
  }
  if (rivAnimData) return { kind: 'riv', fps: rivAnimData.fps ?? 60, dur: rivAnimData.duration ?? 60 };
  return null;
}
// 再生ヘッドの正本は curTimeSec（animCurT は再生ループ内部のクロック）
function keyFrameNow(ctx) { return Math.max(0, Math.min(ctx.dur, Math.round(curTimeSec * ctx.fps))); }
function findKeyTrack(ctx, target, prop) {
  if (ctx.kind === 'scene') return (ctx.anim.tracks ?? []).find((t2) => t2.target === target && t2.property === prop) ?? null;
  return (rivAnimData.tracks ?? []).find((t2) => (t2.targetName ?? t2.targetType) === target && t2.propertyName === prop) ?? null;
}
function keyBtn(target, prop, read) {
  const ctx = animKeyContext();
  if (!ctx) return null;
  const tr = findKeyTrack(ctx, target, prop);
  // .riv 直接編集では新規トラックを作れないので、既存トラックがある場所にだけ出す
  if (ctx.kind === 'riv' && !tr) return null;
  const f = keyFrameNow(ctx);
  const at = tr ? (tr.keyframes ?? []).find((k) => k.frame === f) : null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'keyBtn ' + (at ? 'keyed' : tr ? 'animated' : 'none');
  b.innerHTML = KEY_SVG;
  b.title = t(ctx.kind === 'riv' ? 'keyBtnRivT' : at ? 'keyBtnRemoveT' : 'keyBtnAddT');
  b.onclick = (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    // 再生中に打つと「どのフレームに入ったか」が分からなくなるので、まず止める
    if (!paused) $('pauseBtn').onclick();
    if (ctx.kind === 'riv') {
      if (at) { setSingleKeySel({ riv: true, tr, k: at }); renderTimeline(); renderInspector(); return; }
      const near = (tr.keyframes ?? []).slice().sort((a, b2) => Math.abs(a.frame - f) - Math.abs(b2.frame - f))[0];
      if (near) { seekTo(near.frame / (ctx.fps || 60)); setSingleKeySel({ riv: true, tr, k: near }); renderTimeline(); renderInspector(); }
      return;
    }
    toggleSceneKey(ctx, target, prop, read);
  };
  return b;
}
function toggleSceneKey(ctx, target, prop, read) {
  const anim = ctx.anim;
  const f = keyFrameNow(ctx);
  pushHistory();
  if (!anim.tracks) anim.tracks = [];
  let tr = anim.tracks.find((t2) => t2.target === target && t2.property === prop);
  if (tr) {
    const i = (tr.keyframes ?? []).findIndex((k) => k.frame === f);
    if (i >= 0) {
      tr.keyframes.splice(i, 1);
      if (!tr.keyframes.length) anim.tracks.splice(anim.tracks.indexOf(tr), 1);
      clearKeySel(); renderTimeline(); renderInspector(); scheduleRebuild(0);
      return;
    }
  } else {
    tr = { target, property: prop, keyframes: [] };
    anim.tracks.push(tr);
  }
  if (!tr.keyframes.length) {
    // 新規トラックの最初のキーは、いま画面に出ている値をそのまま採用する
    tr.keyframes.push(prop === 'fillColor' ? { frame: f, color: read() } : { frame: f, value: round2(Number(read()) || 0) });
  } else {
    addKeyframeAt(tr, f);
  }
  // 公式はキーを打ってもインスペクタをそのオブジェクトのまま保つ（キー選択に飛ばさない）
  renderTimeline(); renderInspector(); scheduleRebuild(0);
}
function attachKey(cell, input) {
  const info = input && input._key;
  if (!info || !ANIMATABLE_PROPS.has(info.prop)) return;
  const b = keyBtn(info.target, info.prop, info.read);
  if (b) cell.appendChild(b);
}

// インスペクタの欄名。辞書に無い名前は生のプロパティ名のまま出す
const PROP_LABEL_KEYS = { x: 'X', y: 'Y', width: 'ipWidth', height: 'ipHeight', rotation: 'ipRotation', opacity: 'ipOpacity',
  cornerRadius: 'ipCornerRadius', scale: 'ipScale', scaleX: 'ipScaleX', scaleY: 'ipScaleY', fill: 'ipFill', fillColor: 'ipFill',
  stroke: 'ipStroke', thickness: 'ipThickness', text: 'ipContent', fontSize: 'ipFontSize', color: 'ipColor',
  background: 'ipBackground', colorValue: 'ipColor', length: 'ipLength', easing: 'ipEasing', amplitude: 'ipAmplitude', period: 'ipPeriod' };
function propLabel(name) {
  const k = PROP_LABEL_KEYS[name];
  return !k ? name : k.length === 1 ? k : t(k);
}
// このプロパティにキーを持つアニメーション（シーンモードのみ）
function animsDriving(target, prop) {
  if (!sceneSpec || !target) return [];
  return (abSpec()?.animations ?? []).filter((a) => (a.tracks ?? []).some((tr) => tr.target === target && tr.property === prop));
}
function markDriven(label, input) {
  const info = input && input._key;
  if (!info) return;
  const anims = animsDriving(info.target, info.prop);
  if (!anims.length) return;
  label.classList.add('driven');
  label.title = t('drivenBy') + anims.map((a) => a.name).join(', ');
}
// アニメが上書きする欄があるときの案内と、キーの編集画面への入口
function drivenNote(box, target) {
  if (!sceneSpec || !target) return;
  const anims = (abSpec()?.animations ?? []).filter((a) => (a.tracks ?? []).some((tr) => tr.target === target));
  if (!anims.length) return;
  const note = document.createElement('div'); note.className = 'drivenNote';
  const msg = document.createElement('div'); msg.textContent = t('drivenNote'); note.appendChild(msg);
  for (const a of anims) {
    for (const tr of (a.tracks ?? []).filter((x) => x.target === target)) {
      const row = document.createElement('div'); row.className = 'dRow';
      const name = document.createElement('span'); name.textContent = a.name + ' · ' + propLabel(tr.property);
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mini drivenFix'; b.textContent = t('drivenFix');
      b.onclick = () => editDrivingKey(a.name, target, tr.property);
      row.appendChild(name); row.appendChild(b); note.appendChild(row);
    }
  }
  box.appendChild(note);
}
function editDrivingKey(animName, target, prop) {
  const anim = (abSpec()?.animations ?? []).find((a) => a.name === animName);
  const tr = anim && (anim.tracks ?? []).find((x) => x.target === target && x.property === prop);
  const k = tr && (tr.keyframes ?? []).slice().sort((a, b) => a.frame - b.frame)[0];
  if (!k) return;
  setEditMode('animate');
  $('animSel').value = animName;
  mode = 'anim';
  scrubAnim = animName;
  const sec = k.frame / (anim.fps ?? 60);
  boot($('artboardSel').value, null, animName, { t: sec, paused: true });
  $('scrub').disabled = false;
  renderTimeline();
  curTimeSec = sec;
  setSingleKeySel({ tr, k });
  renderTimeline(); renderInspector();
}

function propRow(labelText, input) {
  const row = document.createElement('div'); row.className = 'prop';
  const l = document.createElement('label'); l.textContent = propLabel(labelText);
  markDriven(l, input);
  bindLabelDrag(l, input);
  row.appendChild(l); row.appendChild(input);
  attachKey(row, input);
  return row;
}
// 2カラム（x/y・w/h 横並び）行。rowLabel を渡すと公式と同じ「Position  X … Y …」の形になる
function pairRow(aLabel, aInput, bLabel, bInput, rowLabel) {
  const row = document.createElement('div'); row.className = 'prop2' + (rowLabel ? ' titled' : '');
  if (rowLabel) {
    const rl = document.createElement('label'); rl.className = 'prowLabel'; rl.textContent = rowLabel;
    row.appendChild(rl);
  }
  const mk = (lb, inp) => {
    const c = document.createElement('div'); c.className = 'pcell';
    const l = document.createElement('label'); l.textContent = lb;
    markDriven(l, inp);
    bindLabelDrag(l, inp);
    c.appendChild(l); c.appendChild(inp);
    attachKey(c, inp);
    return c;
  };
  row.appendChild(mk(aLabel, aInput));
  if (bInput) row.appendChild(mk(bLabel, bInput));
  return row;
}
function inspSection(box, name) {
  const h = document.createElement('div'); h.className = 'isec'; h.textContent = name;
  box.appendChild(h);
}
function numField(get, set, step = 1) {
  const i = document.createElement('input'); i.type = 'number'; i.step = step; i.value = round2(get() ?? 0);
  i._set = set;
  i.onchange = () => { pushHistory(); set(Number(i.value)); };
  return i;
}
// 色スウォッチ + hex 入力の複合フィールド
function colorField(get, set) {
  const wrap = document.createElement('div'); wrap.className = 'colorCombo';
  const c = document.createElement('input'); c.type = 'color';
  const hx = document.createElement('input'); hx.type = 'text'; hx.spellcheck = false;
  const cur = String(get() ?? '#ffffff');
  // 8桁は #AARRGGBB（rivWriter.parseColor）。ピッカーには RGB だけを渡し、アルファは書き戻す
  const rgbOf = (v) => {
    let h = v.slice(1);
    if (h.length === 3) h = h.split('').map((x) => x + x).join('');
    return '#' + (h.length === 8 ? h.slice(2) : h);
  };
  c.value = rgbOf(cur); hx.value = cur;
  let armed = true;
  c.addEventListener('focus', () => { armed = true; });
  c.oninput = () => {
    if (armed) { pushHistory(); armed = false; }
    const now = String(get() ?? '');
    const v = now.length === 9 ? '#' + now.slice(1, 3) + c.value.slice(1) : c.value;
    hx.value = v; set(v);
  };
  hx.onchange = () => {
    let v = hx.value.trim();
    if (v && v[0] !== '#') v = '#' + v;
    if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v)) { pushHistory(); c.value = rgbOf(v); hx.value = v; set(v); }
    else { hx.value = String(get() ?? '#ffffff'); }
  };
  wrap.appendChild(c); wrap.appendChild(hx);
  return wrap;
}
function textField(get, set) {
  const i = document.createElement('input'); i.type = 'text'; i.value = get() ?? '';
  i.onchange = () => { pushHistory(); set(i.value); };
  return i;
}
// ---- カーブエディタ（ベジェイージングの可視化・ドラッグ編集。両モード共通） -----------------
// 名前付きプリセットの制御点（rivWriter.ts の EASING_BEZIER と同じ値。サーバー側と見た目を一致させる）
const CURVE_PRESETS = {
  ease: [0.25, 0.1, 0.25, 1],
  'ease-in': [0.42, 0, 1, 1],
  'ease-out': [0, 0, 0.58, 1],
  'ease-in-out': [0.42, 0, 0.58, 1],
  'ease-out-back': [0.34, 1.56, 0.64, 1],
  'ease-in-back': [0.36, 0, 0.66, -0.56],
  smooth: [0.4, 0, 0.2, 1],
  snap: [0.7, 0, 0.1, 1],
  'emphasized-decel': [0.05, 0.7, 0.1, 1],
  'emphasized-accel': [0.3, 0, 0.8, 0.15],
};
const CURVE_Y_MIN = -1.0, CURVE_Y_MAX = 2.0, CURVE_PAD = 14;
function curveToCanvas(cv, x, y) {
  const w = cv.width - 2 * CURVE_PAD, h = cv.height - 2 * CURVE_PAD;
  return [CURVE_PAD + x * w, (cv.height - CURVE_PAD) - ((y - CURVE_Y_MIN) / (CURVE_Y_MAX - CURVE_Y_MIN)) * h];
}
function canvasToCurve(cv, cx, cy) {
  const w = cv.width - 2 * CURVE_PAD, h = cv.height - 2 * CURVE_PAD;
  const x = (cx - CURVE_PAD) / (w || 1);
  const y = CURVE_Y_MIN + ((cv.height - CURVE_PAD - cy) / (h || 1)) * (CURVE_Y_MAX - CURVE_Y_MIN);
  return [x, y];
}
function drawCurveCanvas(cv, x1, y1, x2, y2, curveMode) {
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#141419'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#24242d'; ctx.lineWidth = 1;
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    const [gx] = curveToCanvas(cv, f, 0);
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
  }
  const [, y0c] = curveToCanvas(cv, 0, 0), [, y1c] = curveToCanvas(cv, 0, 1);
  ctx.strokeStyle = '#5f5f6b';
  const [bx0] = curveToCanvas(cv, 0, 0), [bx1] = curveToCanvas(cv, 1, 1);
  ctx.strokeRect(Math.min(bx0, bx1), Math.min(y0c, y1c), Math.abs(bx1 - bx0), Math.abs(y1c - y0c));
  if (curveMode === 'hold') {
    ctx.strokeStyle = '#9b9ba6'; ctx.lineWidth = 2;
    const p0 = curveToCanvas(cv, 0, 0), p1 = curveToCanvas(cv, 0.999, 0), p2 = curveToCanvas(cv, 0.999, 1), p3 = curveToCanvas(cv, 1, 1);
    ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...p1); ctx.lineTo(...p2); ctx.lineTo(...p3); ctx.stroke();
    return;
  }
  if (curveMode === 'linear') {
    ctx.strokeStyle = '#5ba7ff'; ctx.lineWidth = 2;
    const p0 = curveToCanvas(cv, 0, 0), p3 = curveToCanvas(cv, 1, 1);
    ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...p3); ctx.stroke();
    return;
  }
  ctx.save(); ctx.setLineDash([3, 3]); ctx.strokeStyle = '#3a3a46';
  const d0 = curveToCanvas(cv, 0, 0), d3 = curveToCanvas(cv, 1, 1);
  ctx.beginPath(); ctx.moveTo(...d0); ctx.lineTo(...d3); ctx.stroke();
  ctx.restore();
  const p0 = curveToCanvas(cv, 0, 0), p1 = curveToCanvas(cv, x1, y1), p2 = curveToCanvas(cv, x2, y2), p3 = curveToCanvas(cv, 1, 1);
  ctx.strokeStyle = '#ff4e6b'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(...p0); ctx.lineTo(...p1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(...p3); ctx.lineTo(...p2); ctx.stroke();
  ctx.strokeStyle = '#5ba7ff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(...p0); ctx.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]); ctx.stroke();
  const dot = (p) => { ctx.beginPath(); ctx.arc(p[0], p[1], 5, 0, Math.PI * 2); ctx.fillStyle = '#ff4e6b'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.stroke(); };
  dot(p1); dot(p2);
}
// model: { editable, readonlyReason?, elasticInfo?, getType(), getCurve(), beginDrag(), setCurve(x1,y1,x2,y2), endDrag(), applyType(type) }
function renderCurvePane(box, model, opts) {
  opts = opts || {};
  if (!model.editable) {
    const hint = document.createElement('div'); hint.className = 'hint'; hint.style.marginTop = '8px';
    hint.textContent = model.readonlyReason || '';
    box.appendChild(hint);
    if (model.elasticInfo) {
      box.appendChild(propRow('amplitude', (() => { const i = document.createElement('input'); i.type = 'number'; i.value = model.elasticInfo.amplitude ?? 1; i.disabled = true; return i; })()));
      box.appendChild(propRow('period', (() => { const i = document.createElement('input'); i.type = 'number'; i.value = model.elasticInfo.period ?? 0.5; i.disabled = true; return i; })()));
    }
    return;
  }
  const wrap = document.createElement('div'); wrap.style.marginTop = '10px';
  if (opts.showTypeButtons) {
    const row = document.createElement('div'); row.className = 'row';
    const mk = (label, val) => {
      const b = document.createElement('button'); b.className = 'mini';
      b.textContent = label;
      if (model.getType() === val) b.classList.add('toggled');
      b.onclick = async () => { await model.beginDrag(); model.applyType(val); await model.endDrag(); renderInspector(); };
      return b;
    };
    row.appendChild(mk(t('curveHold'), 'hold'));
    row.appendChild(mk(t('curveLinear'), 'linear'));
    row.appendChild(mk(t('curveCubic'), 'cubic'));
    wrap.appendChild(row);
  }
  const type = model.getType();
  if (type !== 'cubic') {
    if (opts.showTypeButtons) {
      const cv2 = document.createElement('canvas'); cv2.width = 220; cv2.height = 70;
      cv2.style.cssText = 'width:100%;max-width:220px;border-radius:6px;display:block';
      wrap.appendChild(cv2);
      drawCurveCanvas(cv2, 0, 0, 1, 1, type);
    }
    box.appendChild(wrap);
    return;
  }
  const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = t('curveDragHint');
  wrap.appendChild(hint);
  const cv2 = document.createElement('canvas'); cv2.width = 220; cv2.height = 160;
  cv2.style.cssText = 'width:100%;max-width:220px;border-radius:6px;cursor:crosshair;touch-action:none;display:block';
  wrap.appendChild(cv2);
  const nums = document.createElement('div');
  nums.style.cssText = 'display:flex;gap:10px;margin-top:6px;font:var(--fs-body) var(--mono);color:var(--text-dim)';
  wrap.appendChild(nums);
  const presetsRow = document.createElement('div');
  presetsRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;margin-top:8px';
  for (const [name, pts] of Object.entries(CURVE_PRESETS)) {
    const pb = document.createElement('button'); pb.className = 'mini'; pb.title = pts.join(', '); pb.textContent = name;
    pb.onclick = async () => { await model.beginDrag(); model.setCurve(pts[0], pts[1], pts[2], pts[3]); await model.endDrag(); renderInspector(); };
    presetsRow.appendChild(pb);
  }
  wrap.appendChild(presetsRow);
  box.appendChild(wrap);
  const redraw = () => {
    const c = model.getCurve();
    drawCurveCanvas(cv2, c[0], c[1], c[2], c[3], 'cubic');
    nums.textContent = '';
    [['x1', c[0]], ['y1', c[1]], ['x2', c[2]], ['y2', c[3]]].forEach(([lbl, v]) => {
      const s = document.createElement('span'); s.textContent = lbl + ' ' + v.toFixed(2); nums.appendChild(s);
    });
  };
  redraw();
  let dragH = null, beginPromise = null;
  const toLocal = (e) => {
    const rect = cv2.getBoundingClientRect();
    return [(e.clientX - rect.left) * (cv2.width / rect.width), (e.clientY - rect.top) * (cv2.height / rect.height)];
  };
  const hitTest = (mx, my) => {
    const c = model.getCurve();
    const p1 = curveToCanvas(cv2, c[0], c[1]), p2 = curveToCanvas(cv2, c[2], c[3]);
    if (Math.hypot(mx - p1[0], my - p1[1]) < 11) return 1;
    if (Math.hypot(mx - p2[0], my - p2[1]) < 11) return 2;
    return null;
  };
  cv2.addEventListener('pointerdown', (e) => {
    const [mx, my] = toLocal(e);
    const h = hitTest(mx, my);
    if (!h) return;
    cv2.setPointerCapture(e.pointerId);
    dragH = h;
    beginPromise = model.beginDrag();
  });
  cv2.addEventListener('pointermove', (e) => {
    if (!dragH) return;
    const [mx, my] = toLocal(e);
    let [x, y] = canvasToCurve(cv2, mx, my);
    x = Math.max(0, Math.min(1, round2(x)));
    y = Math.max(CURVE_Y_MIN + 0.5, Math.min(CURVE_Y_MAX - 0.5, round2(y)));
    const c = model.getCurve();
    if (dragH === 1) model.setCurve(x, y, c[2], c[3]); else model.setCurve(c[0], c[1], x, y);
    redraw();
  });
  const finish = async () => {
    if (!dragH) return;
    dragH = null;
    if (beginPromise) { await beginPromise; beginPromise = null; }
    await model.endDrag();
    renderInspector();
  };
  cv2.addEventListener('pointerup', finish);
  cv2.addEventListener('pointercancel', finish);
}
// シーンJSONモード用モデル: k.easing に文字列プリセット/'hold'/'linear'/[x1,y1,x2,y2] を保持
function sceneCurveModel(tr, k) {
  const isElastic = typeof k.easing === 'string' && k.easing.indexOf('elastic') === 0;
  if (isElastic) {
    return {
      editable: false, readonlyReason: t('curveElasticRO'),
      elasticInfo: { amplitude: k.amplitude ?? 1, period: k.period ?? 0.5 },
      getType() { return 'cubic'; }, getCurve() { return [0.42, 0, 0.58, 1]; },
      beginDrag() {}, setCurve() {}, endDrag() {}, applyType() {},
    };
  }
  return {
    editable: true, readonlyReason: null, elasticInfo: null,
    getType() {
      if (Array.isArray(k.easing)) return 'cubic';
      if (!k.easing || k.easing === 'linear') return 'linear';
      if (k.easing === 'hold') return 'hold';
      return 'cubic';
    },
    getCurve() {
      if (Array.isArray(k.easing)) return k.easing;
      if (k.easing && CURVE_PRESETS[k.easing]) return CURVE_PRESETS[k.easing];
      return [0.42, 0, 0.58, 1];
    },
    beginDrag() { pushHistory(); },
    setCurve(x1, y1, x2, y2) { k.easing = [round2(x1), round2(y1), round2(x2), round2(y2)]; },
    endDrag() { scheduleRebuild(0); },
    applyType(type) {
      if (type === 'hold') { k.easing = 'hold'; delete k.amplitude; delete k.period; }
      else if (type === 'linear') { delete k.easing; delete k.amplitude; delete k.period; }
      else { k.easing = Array.isArray(k.easing) ? k.easing : (CURVE_PRESETS[k.easing] || [0.42, 0, 0.58, 1]); delete k.amplitude; delete k.period; }
    },
  };
}
// rivのみモード用モデル: /anim の segment 情報を初期値に、/curve へPOSTして無損失に書き込む
function rivCurveModel(tr, k) {
  const RO = (reason, elasticInfo) => ({
    editable: false, readonlyReason: reason, elasticInfo: elasticInfo ?? null,
    getType() { return 'cubic'; }, getCurve() { return [0.42, 0, 0.58, 1]; },
    beginDrag() {}, setCurve() {}, endDrag() {}, applyType() {},
  });
  if (k.editTargetIndex == null) return RO(t('kfFirstKeyHint'));
  const seg = k.segment;
  const interp = seg && seg.interpolator;
  if (interp && interp.kind === 'elastic') return RO(t('curveElasticRO'), { amplitude: interp.amplitude, period: interp.period });
  if (interp && interp.kind === 'unknown') return RO(t('curveUnknownRO'));
  let live = interp ? [interp.x1, interp.y1, interp.x2, interp.y2] : [0.42, 0, 0.58, 1];
  let liveType = seg.interpolationType === 0 ? 'hold' : seg.interpolationType === 1 ? 'linear' : 'cubic';
  return {
    editable: true, readonlyReason: null, elasticInfo: null,
    getType() { return liveType; },
    getCurve() { return live; },
    beginDrag() { return pushRivUndoSnapshot(); },
    setCurve(x1, y1, x2, y2) { live = [x1, y1, x2, y2]; liveType = 'cubic'; },
    async endDrag() {
      await sendCurveNow(k.editTargetIndex, liveType, liveType === 'cubic' ? live : undefined);
      await commitRivSnapshot();
    },
    applyType(type) {
      liveType = type;
      if (type === 'cubic' && !interp) live = [0.42, 0, 0.58, 1];
    },
  };
}
async function sendCurveNow(keyframeIndex, type, cubic) {
  try {
    const res = await (await fetch('/curve', { method: 'POST', body: JSON.stringify({ keyframeIndex, type, cubic }) })).json();
    if (!res.ok) { log(t('editNg') + res.error, 'error'); toast(t('editNg') + res.error, 'err'); }
    else { log(t('editOk') + ': curve #' + keyframeIndex + ' -> ' + type); rivAnimData = null; }
  } catch (e) { log(t('editNg') + e, 'error'); }
}
async function loadRivAnim() {
  if (sceneSpec || mode !== 'anim' || !scrubAnim) { rivAnimData = null; return; }
  try {
    const abName = $('artboardSel').value;
    rivAnimData = await (await fetch('/anim?artboard=' + encodeURIComponent(abName) + '&animation=' + encodeURIComponent(scrubAnim))).json();
    if (rivAnimData && rivAnimData.error) rivAnimData = null;
  } catch { rivAnimData = null; }
}

// ドロップダウン（キーフレームのeasing選択などに使用）
const EASING_OPTIONS = ['hold', 'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out', 'ease-out-back', 'ease-in-back', 'smooth', 'snap', 'elastic-in', 'elastic-out', 'elastic-in-out'];
function selectField(options, get, set) {
  const s = document.createElement('select');
  for (const opt of options) {
    const o = document.createElement('option'); o.value = opt; o.textContent = opt;
    s.appendChild(o);
  }
  s.value = get() ?? options[0];
  s.onchange = () => { pushHistory(); set(s.value); renderInspector(); };
  return s;
}

function gradientRows(box, g) {
  const head = document.createElement('div'); head.className = 'hint';
  head.textContent = t(g.type === 'radial' ? 'ipGradRadial' : 'ipGradLinear');
  box.appendChild(head);
  const stops = g.stops ?? [];
  stops.forEach((stop, i) => {
    const row = document.createElement('div'); row.className = 'gstop';
    const l = document.createElement('label'); l.textContent = t('ipColor') + ' ' + (i + 1);
    const cf = colorField(() => stop.color, (v) => { stop.color = v; scheduleRebuild(); });
    const pos = numField(() => stop.position ?? i / Math.max(1, stops.length - 1), (v) => { stop.position = Math.max(0, Math.min(1, v)); scheduleRebuild(); }, 0.05);
    pos.title = t('ipStopPos'); pos.setAttribute('aria-label', t('ipStopPos') + ' ' + (i + 1));
    row.appendChild(l); row.appendChild(cf); row.appendChild(pos);
    box.appendChild(row);
  });
}
function renderInspector() {
  updateAiContextChip();
  const box = $('inspector');
  box.textContent = '';
  if (multiSel.length > 1) {
    const notice = document.createElement('div');
    notice.className = 'hint';
    notice.style.cssText = 'margin-bottom:8px;color:var(--accent)';
    notice.textContent = multiSel.length + t('kfSelectedSuffix') + ' — ' + t('kfMarqueeHint');
    box.appendChild(notice);
  }
  if (keySel && keySel.riv) {
    const { tr, k } = keySel;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600;margin-bottom:6px;color:var(--accent)';
    title.textContent = (tr.targetName ?? tr.targetType ?? '?') + ' · ' + tr.propertyName + '  (f' + k.frame + ')';
    box.appendChild(title);
    inspSection(box, t('ipEasing'));
    renderCurvePane(box, rivCurveModel(tr, k), { showTypeButtons: true });
    return;
  }
  if (keySel) {
    const { tr, k } = keySel;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600;margin-bottom:6px;color:var(--accent)';
    title.textContent = tr.target + ' · ' + tr.property + '  (f' + k.frame + ')';
    box.appendChild(title);
    if (typeof k.value === 'number') {
      box.appendChild(propRow(t('ipValue'), numField(() => k.value, (v) => { k.value = v; scheduleRebuild(0); }, 0.05)));
    } else if (typeof k.color === 'string') {
      box.appendChild(propRow(t('ipValue'), colorField(() => k.color, (v) => { k.color = v; scheduleRebuild(); })));
    }
    inspSection(box, t('ipEasing'));
    box.appendChild(propRow('easing', selectField(EASING_OPTIONS, () => k.easing ?? 'linear', (v) => {
      if (v === 'linear') { delete k.easing; delete k.amplitude; delete k.period; }
      else {
        k.easing = v;
        if (!v.startsWith('elastic')) { delete k.amplitude; delete k.period; }
      }
      scheduleRebuild(0);
    })));
    if (k.easing && k.easing.indexOf('elastic') === 0) {
      box.appendChild(propRow('amplitude', numField(() => k.amplitude ?? 1, (v) => { k.amplitude = v; scheduleRebuild(0); }, 0.1)));
      box.appendChild(propRow('period', numField(() => k.period ?? 0.5, (v) => { k.period = v; scheduleRebuild(0); }, 0.05)));
    }
    const sortedKfs = (tr.keyframes ?? []).slice().sort((a, b) => a.frame - b.frame);
    const isFirst = sortedKfs[0] === k;
    const hint = document.createElement('div'); hint.className = 'hint';
    hint.textContent = isFirst ? t('kfFirstKeyHint') : t('kfEasingHint');
    box.appendChild(hint);
    if (!isFirst) renderCurvePane(box, sceneCurveModel(tr, k), { showTypeButtons: false });
    return;
  }
  if (!sel) { const d = document.createElement('div'); d.className = 'hint'; d.textContent = t('noSel'); box.appendChild(d); return; }

  if (sel.src === 'scene') {
    const o = sel.obj, kind = sel.kind;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600;margin-bottom:6px;color:var(--accent)';
    title.textContent = (o.id ?? o.name ?? kind) + '  (' + kind + ')';
    box.appendChild(title);
    drivenNote(box, o.id);
    const NF = (key, step = 1, dflt = 0) => {
      const i = numField(() => o[key] ?? dflt, (v) => { o[key] = v; scheduleRebuild(); }, step);
      i._key = { target: o.id, prop: key, read: () => o[key] ?? dflt };
      return i;
    };
    const N = (label, key, step = 1, dflt = 0) => box.appendChild(propRow(label, NF(key, step, dflt)));
    if (kind === 'artboard') {
      const tgt = sceneSpec.artboard && !sceneSpec.artboards ? sceneSpec.artboard : o;
      inspSection(box, t('ipSize'));
      box.appendChild(pairRow(
        'W', numField(() => tgt.width, (v) => { tgt.width = v; scheduleRebuild(); }),
        'H', numField(() => tgt.height, (v) => { tgt.height = v; scheduleRebuild(); })));
      const bgHolder = sceneSpec.artboards ? o : sceneSpec;
      inspSection(box, t('ipFill'));
      box.appendChild(propRow('background', colorField(() => bgHolder.backgroundColor, (v) => { bgHolder.backgroundColor = v; scheduleRebuild(); })));
      return;
    }
    inspSection(box, t('ipTransform'));
    box.appendChild(pairRow('X', NF('x'), 'Y', NF('y'), t('ipPosition')));
    if (kind === 'shape') {
      if (o.width !== undefined || o.type !== 'polygon') {
        box.appendChild(pairRow('W', NF('width'), 'H', NF('height'), t('ipSize')));
      }
      // 公式と同じく Scale X/Y をペアで置く。アニメーションで最もよく打たれるプロパティなので
      // ここに行が無いとキーボタンからも辿れない
      box.appendChild(pairRow('X', NF('scaleX', 0.05, 1), 'Y', NF('scaleY', 0.05, 1), t('ipScale')));
      N('rotation', 'rotation');
      if (o.type === 'rect') N('cornerRadius', 'cornerRadius');
      N('opacity', 'opacity', 0.05, 1);
      inspSection(box, t('ipFill'));
      // 選んだだけでは定義を変えない。塗りの無い図形は、ボタンを押したときだけ塗りを足す
      if (!o.fill) {
        const none = document.createElement('div'); none.className = 'hint'; none.textContent = t('ipNoFill');
        const add = document.createElement('button'); add.className = 'mini addFill'; add.textContent = t('ipAddFill');
        add.onclick = () => { pushHistory(); o.fill = { color: '#ffffff' }; scheduleRebuild(); renderInspector(); };
        box.append(none, add);
      } else if (o.fill.color !== undefined) {
        const cf = colorField(() => o.fill.color, (v) => { o.fill.color = v; scheduleRebuild(); });
        cf._key = { target: o.id, prop: 'fillColor', read: () => o.fill.color };
        box.appendChild(propRow('fill', cf));
      }
      if (o.fill?.gradient) gradientRows(box, o.fill.gradient);
      if (o.stroke) {
        box.appendChild(propRow('stroke', colorField(() => o.stroke.color, (v) => { o.stroke.color = v; scheduleRebuild(); })));
        box.appendChild(propRow('thickness', numField(() => o.stroke.thickness, (v) => { o.stroke.thickness = v; scheduleRebuild(); })));
      }
    } else if (kind === 'image') {
      N('scale', 'scale', 0.01, 1); N('rotation', 'rotation'); N('opacity', 'opacity', 0.05, 1);
    } else if (kind === 'text') {
      const run = o.runs?.[0];
      if (run) {
        inspSection(box, t('ipText'));
        box.appendChild(propRow('text', textField(() => run.text, (v) => { run.text = v; scheduleRebuild(); })));
        box.appendChild(propRow('fontSize', numField(() => run.fontSize ?? 32, (v) => { run.fontSize = v; scheduleRebuild(); })));
        box.appendChild(propRow('color', colorField(() => run.color ?? '#000000', (v) => { run.color = v; scheduleRebuild(); })));
      }
    } else if (kind === 'group') {
      box.appendChild(pairRow('X', NF('scaleX', 0.05, 1), 'Y', NF('scaleY', 0.05, 1), t('ipScale')));
      N('rotation', 'rotation'); N('opacity', 'opacity', 0.05, 1);
    } else if (kind === 'bone') {
      N('rotation', 'rotation'); N('length', 'length');
    }
  } else {
    // rivのみモード: 生プロパティ編集
    const n = sel.node;
    const title = document.createElement('div');
    title.style.cssText = 'font-weight:600;margin-bottom:2px;color:var(--accent)';
    title.textContent = (n.name ?? n.type) + '  (' + n.type + ')';
    box.appendChild(title);
    const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = t('rivOnlyHint');
    box.appendChild(hint);
    for (const p of n.props) {
      if (p.kind === 'color') {
        box.appendChild(propRow(p.name, colorField(() => p.value, (v) => { p.value = v; rivEditSet(n.index, p.name, v); })));
      } else if (p.kind === 'bool') {
        const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!p.value;
        c.onchange = () => { p.value = c.checked; rivEditSet(n.index, p.name, c.checked); };
        box.appendChild(propRow(p.name, c));
      } else if (p.kind === 'string') {
        box.appendChild(propRow(p.name, textField(() => p.value, (v) => { p.value = v; rivEditSet(n.index, p.name, v); })));
      } else {
        const i = numField(() => Number(p.value), (v) => { p.value = v; rivEditSet(n.index, p.name, v); }, 0.5);
        i._key = { target: n.name ?? n.type, prop: p.name, read: () => Number(p.value) };
        box.appendChild(propRow(p.name, i));
      }
    }
  }
}

// ---- キャンバスのクリック選択 & ドラッグ移動（シーンモード） ---------------------
let drag = null;
let resizeDrag = null;
$('stage').addEventListener('pointerdown', (e) => {
  if (!sceneSpec) return;
  const ab = abSpec();
  const m = stageMap();
  const ax = (e.clientX - m.stageRect.left - m.ox) / m.s;
  const ay = (e.clientY - m.stageRect.top - m.oy) / m.s;
  // 前面から順にヒットテスト（z降順 → texts → images → shapes の順で前面寄り）
  const candidates = [];
  for (const [kind, list] of [['nested', ab.nested], ['text', ab.texts], ['image', ab.images], ['shape', ab.shapes]]) {
    for (const o of (list ?? [])) {
      const bb = bboxOf(kind, o, ab);
      if (ax >= bb.x - bb.w / 2 && ax <= bb.x + bb.w / 2 && ay >= bb.y - bb.h / 2 && ay <= bb.y + bb.h / 2) {
        candidates.push({ kind, o, z: o.z ?? 0, area: bb.w * bb.h });
      }
    }
  }
  if (!candidates.length) { sel = null; buildTree(); renderInspector(); drawSelBox(); return; }
  candidates.sort((a, b) => (b.z - a.z) || (a.area - b.area));
  const hit = candidates[0];
  selectScene(hit.kind, hit.o);
  drag = { startX: ax, startY: ay, ox: hit.o.x, oy: hit.o.y, moved: false, historyPushed: false };
  e.preventDefault();
});
document.querySelectorAll('.rzHandle').forEach((h) => {
  h.addEventListener('pointerdown', (e) => {
    if (!sel || sel.src !== 'scene' || !['shape', 'image', 'text'].includes(sel.kind)) return;
    e.stopPropagation(); e.preventDefault();
    const ab = abSpec();
    const bb = bboxOf(sel.kind, sel.obj, ab);
    const m = stageMap();
    const ax = (e.clientX - m.stageRect.left - m.ox) / m.s;
    const ay = (e.clientY - m.stageRect.top - m.oy) / m.s;
    resizeDrag = {
      corner: h.dataset.corner, kind: sel.kind, o: sel.obj,
      startW: bb.w, startH: bb.h, startCx: sel.obj.x, startCy: sel.obj.y,
      startAx: ax, startAy: ay, historyPushed: false,
    };
  });
});
function applyResize(rd, newW, newH, cx, cy) {
  const o = rd.o;
  if (rd.kind === 'shape') {
    if (o.type === 'polygon' && o.points?.length) {
      const rx = newW / (rd.startW || 1), ry = newH / (rd.startH || 1);
      o.points = o.points.map((p) => ({ ...p, x: round2(p.x * rx), y: round2(p.y * ry) }));
    } else {
      o.width = round2(newW); o.height = round2(newH);
    }
  } else if (rd.kind === 'image') {
    const ratio = (newW / (rd.startW || 1) + newH / (rd.startH || 1)) / 2;
    o.scale = Math.max(0.01, round2((o.scale ?? 1) * ratio * 100) / 100);
  } else if (rd.kind === 'text') {
    if (o.width !== undefined) {
      o.width = round2(newW);
      if (o.height !== undefined) o.height = round2(newH);
    } else if (o.runs?.[0]) {
      const ratio = (newW / (rd.startW || 1) + newH / (rd.startH || 1)) / 2;
      o.runs[0].fontSize = Math.max(4, round2((o.runs[0].fontSize ?? 32) * ratio));
    }
  }
  o.x = round2(cx); o.y = round2(cy);
}
window.addEventListener('pointermove', (e) => {
  if (drag && sel && sel.src === 'scene') {
    if (!drag.historyPushed) { pushHistory(); drag.historyPushed = true; }
    document.body.classList.add('grabbing');
    $('selBox').classList.add('dragging');
    const m = stageMap();
    const ax = (e.clientX - m.stageRect.left - m.ox) / m.s;
    const ay = (e.clientY - m.stageRect.top - m.oy) / m.s;
    sel.obj.x = round2(drag.ox + (ax - drag.startX));
    sel.obj.y = round2(drag.oy + (ay - drag.startY));
    drag.moved = true;
    drawSelBox();
    scheduleRebuild(160);
    return;
  }
  if (resizeDrag) {
    if (!resizeDrag.historyPushed) { pushHistory(); resizeDrag.historyPushed = true; }
    const m = stageMap();
    const ax = (e.clientX - m.stageRect.left - m.ox) / m.s;
    const ay = (e.clientY - m.stageRect.top - m.oy) / m.s;
    const dx = ax - resizeDrag.startAx, dy = ay - resizeDrag.startAy;
    const signX = resizeDrag.corner.includes('e') ? 1 : -1;
    const signY = resizeDrag.corner.includes('s') ? 1 : -1;
    const newW = Math.max(4, resizeDrag.startW + signX * dx);
    const newH = Math.max(4, resizeDrag.startH + signY * dy);
    const cx = resizeDrag.startCx + signX * (newW - resizeDrag.startW) / 2;
    const cy = resizeDrag.startCy + signY * (newH - resizeDrag.startH) / 2;
    applyResize(resizeDrag, newW, newH, cx, cy);
    renderInspector();
    drawSelBox();
    scheduleRebuild(160);
  }
});
window.addEventListener('pointerup', () => {
  if (drag?.moved) { renderInspector(); scheduleRebuild(0); }
  drag = null;
  if (resizeDrag) { scheduleRebuild(0); resizeDrag = null; }
  document.body.classList.remove('grabbing');
  $('selBox').classList.remove('dragging');
});
window.addEventListener('resize', drawSelBox);

// ---- ペインのドラッグリサイズ（min 180/240・localStorage記憶） --------------------
// 注意: #center は min-width:0 のまま維持（canvas の intrinsic width による押し出し防止）
function setupGutter(id, paneId, min, max, storageKey, fromRight) {
  const pane = $(paneId);
  const saved = Number(localStorage.getItem(storageKey));
  if (saved >= min && saved <= max) pane.style.width = saved + 'px';
  $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const g = $(id);
    g.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const w = Math.max(min, Math.min(max, fromRight ? (window.innerWidth - ev.clientX) : ev.clientX));
      pane.style.width = w + 'px';
      drawSelBox();
    };
    const up = () => {
      g.removeEventListener('pointermove', move);
      g.removeEventListener('pointerup', up);
      localStorage.setItem(storageKey, parseInt(pane.style.width, 10));
      drawSelBox();
    };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', up);
  });
}
setupGutter('gutterL', 'left', 180, 480, 'rive-mcp-pane-left', false);
setupGutter('gutterR', 'right', 240, 520, 'rive-mcp-pane-right', true);

// ---- キーボード操作（矢印移動・削除・Undo/Redo。入力欄フォーカス時は無効） ------------
function isEditableFocus() {
  const ae = document.activeElement;
  if (!ae) return false;
  return ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable;
}
function genId(prefix) {
  const ab = abSpec();
  const all = new Set();
  for (const list of [ab?.shapes, ab?.images, ab?.texts, ab?.groups, ab?.bones, ab?.nested]) {
    for (const o of (list ?? [])) all.add(o.id);
  }
  let n = 1;
  while (all.has(prefix + n)) n++;
  return prefix + n;
}
function addShape(type) {
  if (!sceneSpec) return;
  pushHistory();
  const ab = abSpec();
  const { w, h } = abDims();
  const o = { id: genId(type), type, x: round2(w / 2), y: round2(h / 2), width: 80, height: 80, fill: { color: '#e94560' } };
  if (!ab.shapes) ab.shapes = [];
  ab.shapes.push(o);
  selectScene('shape', o);
  scheduleRebuild(0);
}
function addText() {
  if (!sceneSpec) return;
  pushHistory();
  const ab = abSpec();
  const { w, h } = abDims();
  const o = { id: genId('text'), x: round2(w / 2), y: round2(h / 2), runs: [{ text: 'Text', fontSize: 32, color: '#ffffff' }] };
  if (!ab.texts) ab.texts = [];
  ab.texts.push(o);
  selectScene('text', o);
  scheduleRebuild(0);
}
function deleteSelectedObject() {
  if (!sceneSpec || !sel || sel.src !== 'scene') return;
  const listKey = { shape: 'shapes', text: 'texts', image: 'images', group: 'groups' }[sel.kind];
  if (!listKey) return;
  const ab = abSpec();
  const list = ab[listKey];
  const idx = (list ?? []).findIndex((o) => o.id === sel.obj.id);
  if (idx < 0) return;
  pushHistory();
  list.splice(idx, 1);
  sel = null;
  buildTree(); renderInspector(); drawSelBox();
  scheduleRebuild(0);
  log(t('objDeleted'));
  toast(t('objDeleted'));
}
// 選択中の(複数)キーフレームを削除する。rivのみモードのキーフレーム削除は非対応（追加/削除はスコープ外、
// riv側エントリはここでは無視する）。トラックにキーフレームが1つも残らなくなる削除はブロックする
function deleteSelectedKeyframe() {
  const entries = (multiSel.length ? multiSel : (keySel ? [keySel] : [])).filter((s) => !s.riv);
  if (!entries.length) return false;
  const byTrack = new Map();
  for (const s of entries) { if (!byTrack.has(s.tr)) byTrack.set(s.tr, []); byTrack.get(s.tr).push(s.k); }
  let blocked = false;
  const plan = [];
  for (const [tr, ks] of byTrack) {
    const remaining = (tr.keyframes ?? []).length - ks.length;
    if (remaining < 1) { blocked = true; continue; }
    plan.push([tr, ks]);
  }
  if (blocked) { log(t('kfDeleteMin')); toast(t('kfDeleteMin'), 'err'); }
  if (!plan.length) return true;
  pushHistory();
  for (const [tr, ks] of plan) tr.keyframes = tr.keyframes.filter((k) => !ks.includes(k));
  clearKeySel();
  renderTimeline();
  renderInspector();
  scheduleRebuild(0);
  return true;
}
// 選択中キーフレームを矢印キーで ±1 フレーム（Shift で ±10）ずらす。グループは剛体移動（端で潰さない）。
// 選択が無ければ false を返し、従来どおり矢印キーは選択オブジェクトの移動に使われる
function nudgeSelectedKeyframes(delta) {
  if (mode !== 'anim') return false;
  const entries = multiSel.length ? multiSel : (keySel ? [keySel] : []);
  if (!entries.length) return false;
  const isRiv = entries.some((s) => s.riv);
  const anim = isRiv ? null : (abSpec()?.animations ?? []).find((a) => a.name === scrubAnim);
  const maxFrame = isRiv ? (rivAnimData?.duration || 1) : (anim?.duration || 1);
  const usable = isRiv ? entries.filter((s) => s.riv && RIV_EDITABLE_PROPS.has(s.tr.propertyName)) : entries.filter((s) => !s.riv);
  if (!usable.length) return true;
  const frames = usable.map((s) => s.k.frame);
  const d = clampFrame(delta, -Math.min(...frames), maxFrame - Math.max(...frames));
  if (d === 0) return true;
  const items = usable.map((s) => ({ tr: s.tr, k: s.k, startFrame: s.k.frame }));
  if (!isRiv) {
    pushHistory();
    applyGroupTransform(items, (f) => f + d, maxFrame);
    renderTimeline(); renderInspector();
    scheduleRebuild(0);
    return true;
  }
  const snap = pushRivUndoSnapshot();
  applyGroupTransform(items, (f) => f + d, maxFrame);
  renderTimeline(); renderInspector();
  (async () => {
    try {
      await commitRivTrackEdits([...new Set(items.map((it) => it.tr))]);
      await snap; await commitRivSnapshot();
      log(t('editOk') + ': nudged ' + items.length + ' keyframe(s) by ' + d + 'f');
    } catch (e2) { log(t('editNg') + e2, 'error'); toast(t('editNg') + e2, 'err'); }
    renderTimeline();
  })();
  return true;
}
window.addEventListener('keydown', (e) => {
  if (isEditableFocus()) return;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); performUndo(); return; }
  if (mod && ((e.key === 'y' || e.key === 'Y') || (e.shiftKey && (e.key === 'z' || e.key === 'Z')))) { e.preventDefault(); performRedo(); return; }
  if (mod && !e.shiftKey && (e.key === 'c' || e.key === 'C') && mode === 'anim' && multiSel.length) { e.preventDefault(); doCopySelection(); return; }
  if (mod && !e.shiftKey && (e.key === 'v' || e.key === 'V') && mode === 'anim' && clipboard) { e.preventDefault(); doPasteAtPlayhead(); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') {
    if (deleteSelectedKeyframe()) { e.preventDefault(); return; }
    if (sel && sel.src === 'scene') { e.preventDefault(); deleteSelectedObject(); }
    return;
  }
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !mod && nudgeSelectedKeyframes((e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 10 : 1))) { e.preventDefault(); return; }
  if (!sceneSpec || !sel || sel.src !== 'scene' || sel.kind === 'artboard') return;
  const step = e.shiftKey ? 10 : 1;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    pushHistory();
    if (e.key === 'ArrowUp') sel.obj.y = round2(sel.obj.y - step);
    else if (e.key === 'ArrowDown') sel.obj.y = round2(sel.obj.y + step);
    else if (e.key === 'ArrowLeft') sel.obj.x = round2(sel.obj.x - step);
    else sel.obj.x = round2(sel.obj.x + step);
    renderInspector(); drawSelBox();
    scheduleRebuild();
  }
});
$('addRect').onclick = () => addShape('rect');
$('addEllipse').onclick = () => addShape('ellipse');
$('addText').onclick = () => addText();
$('undoBtn').onclick = () => performUndo();
$('redoBtn').onclick = () => performRedo();

// ---- タイムライン --------------------------------------------------------------
// 隣接キーフレーム間の線形補間（ダブルクリック追加時の既定値の近似算出用。イージング形状は無視）
function interpAt(tr, frame) {
  const kfs = (tr.keyframes ?? []).slice().sort((a, b) => a.frame - b.frame);
  if (!kfs.length) return 0;
  if (frame <= kfs[0].frame) return kfs[0].value ?? 0;
  if (frame >= kfs[kfs.length - 1].frame) return kfs[kfs.length - 1].value ?? 0;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i], b = kfs[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const f = (frame - a.frame) / ((b.frame - a.frame) || 1);
      const va = a.value ?? 0, vb = b.value ?? 0;
      return va + (vb - va) * f;
    }
  }
  return kfs[kfs.length - 1].value ?? 0;
}
function nearestColor(tr, frame) {
  const kfs = (tr.keyframes ?? []).slice().sort((a, b) => a.frame - b.frame);
  if (!kfs.length) return '#ffffff';
  let best = kfs[0];
  for (const k of kfs) if (Math.abs(k.frame - frame) < Math.abs(best.frame - frame)) best = k;
  return best.color ?? '#ffffff';
}
function addKeyframeAt(tr, frame) {
  if (!tr.keyframes) tr.keyframes = [];
  let existing = tr.keyframes.find((k) => k.frame === frame);
  if (tr.property === 'fillColor') {
    const col = existing?.color ?? nearestColor(tr, frame);
    if (existing) existing.color = col; else tr.keyframes.push({ frame, color: col });
  } else {
    const val = round2(interpAt(tr, frame));
    if (existing) existing.value = val; else tr.keyframes.push({ frame, value: val });
  }
  tr.keyframes.sort((a, b) => a.frame - b.frame);
  return tr.keyframes.find((k) => k.frame === frame);
}
// ---- キーフレーム複数選択 ---------------------------------------------------------
// multiSel の要素は既存の keySel と同じ形状: {tr, k} (シーンJSON) / {riv:true, tr, k} (rivのみ)。
// keySel は「直近操作した1件」（インスペクタ/カーブエディタが参照）で、常に multiSel に含まれる。
function sameKeyEntry(a, b) { return !!a && !!b && a.tr === b.tr && a.k === b.k; }
function isKeySelected(tr, k) { return multiSel.some((s) => s.tr === tr && s.k === k); }
function setSingleKeySel(entry) { multiSel = entry ? [entry] : []; keySel = entry; }
function toggleKeySel(entry) {
  const i = multiSel.findIndex((s) => sameKeyEntry(s, entry));
  if (i >= 0) { multiSel.splice(i, 1); keySel = multiSel.length ? multiSel[multiSel.length - 1] : null; }
  else { multiSel.push(entry); keySel = entry; }
}
function clearKeySel() { multiSel = []; keySel = null; }

// ---- フレーム変換の共通ヘルパ（複数移動・タイムスケール・ペーストで共用） -------------------------
const clampFrame = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// items: [{k, frame}]（目標フレーム、順不同）。同一トラック内で重複/逆転しないよう最小1フレーム間隔に丸め、
// 末尾から maxFrame でクランプする（4. タイムスケールの要件と共通化）
function resolveFrameCollisions(items, maxFrame) {
  const arr = items.map((it, i) => ({ k: it.k, frame: it.frame, _i: i })).sort((a, b) => (a.frame - b.frame) || (a._i - b._i));
  for (let i = 1; i < arr.length; i++) {
    if (arr[i].frame <= arr[i - 1].frame) arr[i].frame = arr[i - 1].frame + 1;
  }
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i].frame > maxFrame) arr[i].frame = i === arr.length - 1 ? maxFrame : Math.min(arr[i].frame, arr[i + 1].frame - 1);
  }
  return arr;
}
// items: [{tr, k, startFrame}]。mapFrame(startFrame) で選択キーフレームの新フレームを計算し、
// トラックごとに衝突解決してから k.frame へ書き戻し、tr.keyframes をフレーム順に並べ直す
function applyGroupTransform(items, mapFrame, maxFrame) {
  const byTrack = new Map();
  for (const it of items) { if (!byTrack.has(it.tr)) byTrack.set(it.tr, []); byTrack.get(it.tr).push(it); }
  for (const [tr, its] of byTrack) {
    const selK = new Set(its.map((it) => it.k));
    const all = (tr.keyframes ?? []).map((k) => {
      if (!selK.has(k)) return { k, frame: k.frame };
      const it = its.find((x) => x.k === k);
      return { k, frame: clampFrame(Math.round(mapFrame(it.startFrame)), 0, maxFrame) };
    });
    const resolved = resolveFrameCollisions(all, maxFrame);
    for (const { k, frame } of resolved) k.frame = frame;
    tr.keyframes.sort((a, b) => a.frame - b.frame);
  }
}

// ---- rivのみモード: 一括編集(移動/ペースト/タイムスケール)で対応するプロパティ ---------------------
// rivEdit.ts の setKeyframes(KEYFRAME_PROP_MAP) が対応する数値プロパティのみ。色トラック等は対象外
const RIV_EDITABLE_PROPS = new Set(['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity', 'width', 'height']);
// buildAnimJson の k.segment（このキーフレームへ「入ってくる」区間の情報。区間の向きの
// UI向け表現）を rivEdit.ts の KeyframeEditSpec.easing（このキーフレームから次への区間、という
// バイナリそのままの向き）へ変換する
function segmentToEasingSpec(segment) {
  if (!segment) return undefined;
  const it = segment.interpolationType;
  if (it === 0) return 'hold';
  if (it === 1) return 'linear';
  const interp = segment.interpolator;
  if (interp && interp.kind === 'cubic') return [interp.x1, interp.y1, interp.x2, interp.y2];
  console.error('rive-mcp studio: unsupported interpolator kind for bulk keyframe edit (elastic/unknown) — falling back to linear', interp);
  return 'linear';
}
// rivAnimData.tracks の一部（frame/segment がすでに変更/新規作成済みのもの）を setKeyframes(replace)
// としてまとめて /edit へ送る。カーブ(k.segment)は複製元からそのまま引き継がれている前提
async function commitRivTrackEdits(tracks) {
  const ops = [];
  const skipped = [];
  for (const tr of tracks) {
    if (!RIV_EDITABLE_PROPS.has(tr.propertyName)) { skipped.push(tr); continue; }
    const sorted = tr.keyframes.slice().sort((a, b) => a.frame - b.frame);
    const keyframes = sorted.map((k, i) => {
      const easing = i + 1 < sorted.length ? segmentToEasingSpec(sorted[i + 1].segment) : undefined;
      let value = k.value;
      if (tr.propertyName === 'rotation' && typeof value === 'number') value = (value * 180) / Math.PI;
      return { frame: k.frame, value, easing };
    });
    ops.push({ op: 'setKeyframes', index: tr.targetIndex, animation: scrubAnim, property: tr.propertyName, mode: 'replace', keyframes });
  }
  if (skipped.length) { log(t('kfMoveUnsupportedProp')); toast(t('kfMoveUnsupportedProp'), 'err'); }
  if (!ops.length) return { ok: true, skipped: true };
  const res = await (await fetch('/edit', { method: 'POST', body: JSON.stringify(ops) })).json();
  if (!res.ok) throw new Error(res.error || 'edit failed');
  return res;
}

// ---- 複数選択ツールバー: multiSel.length>=2 のときタイムライン先頭行に表示（件数 + タイムスケール入力） --
function renderSelectionToolbar(tl, applyTimescale) {
  if (multiSel.length < 2) return;
  const bar = document.createElement('div'); bar.className = 'tlToolbar';
  const info = document.createElement('b'); info.textContent = multiSel.length + t('kfSelectedSuffix');
  bar.appendChild(info);
  const spacer = document.createElement('span'); spacer.className = 'spacer'; bar.appendChild(spacer);
  const scaleLabel = document.createElement('span'); scaleLabel.textContent = t('kfScaleL'); bar.appendChild(scaleLabel);
  const scaleInput = document.createElement('input');
  scaleInput.type = 'number'; scaleInput.step = '0.1'; scaleInput.min = '0.05'; scaleInput.value = '1';
  bar.appendChild(scaleInput);
  const applyBtn = document.createElement('button'); applyBtn.className = 'mini'; applyBtn.textContent = t('kfScaleApply');
  applyBtn.onclick = () => {
    const factor = Number(scaleInput.value);
    if (!isFinite(factor) || factor <= 0) { toast(t('kfScaleInvalid'), 'err'); return; }
    applyTimescale(factor);
  };
  bar.appendChild(applyBtn);
  const clearBtn = document.createElement('button'); clearBtn.className = 'mini'; clearBtn.textContent = t('kfClearSel');
  clearBtn.onclick = () => { clearKeySel(); renderTimeline(); renderInspector(); };
  bar.appendChild(clearBtn);
  bar.title = t('kfMarqueeHint');
  tl.appendChild(bar);
}

// ---- タイムラインのツールバー（公式: 再生 / 先頭へ / キー移動 / 時刻フィールド） ----------
let tlUnit = localStorage.getItem('rivestudio.tlUnit') || 'frames';
function fmtTimecode(frame, fps) {
  const secs = Math.floor(Math.max(0, frame) / (fps || 60));
  const rem = Math.round(Math.max(0, frame) % (fps || 60));
  const p2 = (n) => String(n).padStart(2, '0');
  return p2(Math.floor(secs / 60)) + ':' + p2(secs % 60) + ':' + p2(rem);
}
// ルーラーの目盛。公式は秒表記(00:00s / 2s / 4s)とフレーム表記(5f / 10f)を切り替えられる
function rulerTicks(durFrames, fps) {
  const out = [];
  if (tlUnit === 'seconds') {
    const durS = durFrames / (fps || 60);
    const step = durS > 20 ? 5 : durS > 8 ? 2 : 1;
    for (let s = 0; s <= durS + 0.001; s += step) {
      out.push({ frame: s * (fps || 60), label: s === 0 ? '00:00s' : s + 's' });
    }
  } else {
    const step = durFrames > 400 ? 60 : durFrames > 150 ? 20 : 10;
    for (let f = 0; f <= durFrames; f += step) out.push({ frame: f, label: f === 0 ? '0' : f + 'f' });
  }
  return out;
}
// いま表示中のタイムラインの fps（無ければ 0）
function animKeyContextFps() {
  if (sceneSpec) {
    const ab = abSpec();
    const anim = (ab?.animations ?? []).find((a) => a.name === scrubAnim);
    return anim ? (anim.fps ?? 60) : 0;
  }
  return rivAnimData ? (rivAnimData.fps ?? 60) : 0;
}
function allKeyFrames(ctx) {
  const tracks = ctx.kind === 'scene' ? (ctx.anim.tracks ?? []) : (rivAnimData?.tracks ?? []);
  const set = new Set();
  for (const tr of tracks) for (const k of (tr.keyframes ?? [])) set.add(k.frame);
  return [...set].sort((a, b) => a - b);
}
function renderTimelineToolbar(tl, ctx) {
  document.body.classList.add('tlHasTransport');
  const bar = document.createElement('div'); bar.className = 'tlBar';
  const iconBtn = (svg, title, fn) => {
    const b = document.createElement('button'); b.className = 'tlIcon'; b.title = title;
    b.innerHTML = svg; b.onclick = fn; bar.appendChild(b); return b;
  };
  const fps = ctx.fps || 60;
  const curFrame = () => Math.round(curTimeSec * fps);
  iconBtn('<svg viewBox="0 0 16 16"><path d="M4 3l9 5-9 5z" fill="currentColor"/></svg>',
    t('play'), () => $('pauseBtn').onclick());
  iconBtn('<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 3h1.6v10H4z"/><path d="M13 3l-6 5 6 5z"/></svg>',
    t('tlToStart'), () => seekTo(0));
  iconBtn('<svg viewBox="0 0 16 16" fill="currentColor"><path d="M12 3l-6 5 6 5z"/><path d="M4 3h1.6v10H4z"/></svg>',
    t('tlPrevKey'), () => {
      const ks = allKeyFrames(ctx).filter((f) => f < curFrame());
      if (ks.length) seekTo(ks[ks.length - 1] / fps);
    });
  iconBtn('<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 3l6 5-6 5z"/><path d="M10.4 3H12v10h-1.6z"/></svg>',
    t('tlNextKey'), () => {
      const ks = allKeyFrames(ctx).filter((f) => f > curFrame());
      if (ks.length) seekTo(ks[0] / fps);
    });
  // 時刻フィールド + ポップオーバー（公式: Current / Duration / Playback Speed / Snap Keys）
  const timeBtn = document.createElement('button'); timeBtn.className = 'tlTime';
  timeBtn.textContent = fmtTimecode(curFrame(), fps);
  timeBtn.onclick = (ev) => { ev.stopPropagation(); openTimePopover(timeBtn, ctx); };
  bar.appendChild(timeBtn);
  const spacer = document.createElement('span'); spacer.className = 'spacer'; bar.appendChild(spacer);
  const unitBtn = document.createElement('button'); unitBtn.className = 'mini';
  unitBtn.textContent = tlUnit === 'frames' ? t('tlUnitFrames') : t('tlUnitSeconds');
  unitBtn.onclick = () => {
    tlUnit = tlUnit === 'frames' ? 'seconds' : 'frames';
    localStorage.setItem('rivestudio.tlUnit', tlUnit);
    renderTimeline();
  };
  bar.appendChild(unitBtn);
  tl.appendChild(bar);
}
let timePopEl = null;
function closeTimePopover() { if (timePopEl) { timePopEl.remove(); timePopEl = null; } }
function openTimePopover(anchor, ctx) {
  closeTimePopover();
  const p = document.createElement('div'); p.className = 'tlPop';
  const fps = ctx.fps || 60;
  const row = (label, value, onSet, unit) => {
    const r2 = document.createElement('div'); r2.className = 'tlPopRow';
    const l = document.createElement('span'); l.textContent = label;
    const i = document.createElement('input'); i.type = 'text'; i.value = value;
    if (!onSet) i.disabled = true;
    else i.onchange = () => { onSet(i.value); closeTimePopover(); renderTimeline(); };
    r2.append(l, i);
    const u = document.createElement('span'); u.className = 'tlPopUnit'; u.textContent = unit || '';
    r2.appendChild(u);
    p.appendChild(r2);
  };
  row(t('tlCurrent'), String(Math.round(curTimeSec * fps)), (v) => {
    const f = Number(v);
    if (isFinite(f)) seekTo(Math.max(0, Math.min(ctx.duration, f)) / fps);
  }, 'f');
  row(t('tlDuration'), String(ctx.duration), ctx.kind === 'scene' ? (v) => {
    const d = Number(v);
    if (isFinite(d) && d > 0) { pushHistory(); ctx.anim.duration = Math.round(d); scheduleRebuild(0); }
  } : null, 'f');
  row(t('tlSpeed'), $('speedSel').value + 'x', (v) => {
    const n = parseFloat(v);
    if (isFinite(n) && n > 0) { $('speedSel').value = String(n); if ($('speedSel').onchange) $('speedSel').onchange(); }
  }, '');
  row(t('tlSnap'), String(fps), ctx.kind === 'scene' ? (v) => {
    const n = Number(v);
    if (isFinite(n) && n > 0) { pushHistory(); ctx.anim.fps = Math.round(n); scheduleRebuild(0); }
  } : null, 'fps');
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  p.style.left = Math.min(r.left, window.innerWidth - p.offsetWidth - 8) + 'px';
  p.style.top = Math.max(8, r.top - p.offsetHeight - 6) + 'px';
  p.onclick = (e) => e.stopPropagation();
  timePopEl = p;
}
window.addEventListener('click', closeTimePopover);

let kfDrag = null;    // シーンJSONモード: グループドラッグ { anim, items:[{tr,k,startFrame}], startClientX, laneWidth, moved, historyPushed }
let rivKfDrag = null; // rivのみモード: グループドラッグ { fps, duration, items, startClientX, laneWidth, moved, snapshotPromise, seekTarget }
function renderTimeline() {
  const tl = $('timeline');
  tl.textContent = '';
  // 公式と同じく、タイムラインは Animate モードにしか存在しない
  document.body.classList.remove('tlHasTransport');
  if (typeof editMode !== 'undefined' && editMode !== 'animate') { tl.style.display = 'none'; return; }
  if (mode !== 'anim') {
    // Animate に入ったのにアニメーション未選択 — 「どこから出すのか」を空状態で明示する
    tl.style.display = 'block';
    const empty = document.createElement('div');
    empty.className = 'tlEmpty';
    const msg = document.createElement('span'); msg.textContent = t('tlPickAnim');
    const btn = document.createElement('button'); btn.className = 'mini'; btn.textContent = t('tlOpenAnims');
    btn.onclick = () => { openAcc('Animations'); $('animSel').focus(); };
    empty.append(msg, btn);
    tl.appendChild(empty);
    return;
  }
  if (!sceneSpec) { renderRivTimelineBody(tl); return; }
  renderSceneTimelineBody(tl);
}
// rivのみモード: /anim のデータからタイムラインを描画。矩形選択/Shift+クリックで複数選択でき、
// 選択したキーフレーム群はドラッグで一括移動 → ドラッグ終了時に /edit(setKeyframes replace) で
// サーバーへ1回だけ反映する（カーブエディタの beginDrag/endDrag と同じ「ドラッグ終了時に確定」方式）
function renderRivTimelineBody(tl) {
  if (!rivAnimData) {
    tl.style.display = 'none';
    loadRivAnim().then(() => renderTimeline());
    return;
  }
  tl.style.display = 'block';
  const { fps, duration, tracks } = rivAnimData;
  const durS = duration / (fps || 60);
  scrubDur = durS;
  renderSelectionToolbar(tl, async (factor) => {
    const items = multiSel.filter((s) => s.riv && RIV_EDITABLE_PROPS.has(s.tr.propertyName)).map((s) => ({ tr: s.tr, k: s.k, startFrame: s.k.frame }));
    if (!items.length) return;
    const anchor = Math.min(...items.map((it) => it.startFrame));
    const snap = pushRivUndoSnapshot();
    applyGroupTransform(items, (f) => anchor + (f - anchor) * factor, duration || 1);
    renderTimeline(); renderInspector();
    try {
      await commitRivTrackEdits([...new Set(items.map((it) => it.tr))]);
      await snap; await commitRivSnapshot();
      log(t('editOk') + ': timescale x' + factor);
    } catch (e2) { log(t('editNg') + e2, 'error'); toast(t('editNg') + e2, 'err'); }
    renderTimeline();
  });
  renderTimelineToolbar(tl, { kind: 'riv', fps: fps || 60, duration: duration || 1 });
  {
    const row = document.createElement('div'); row.className = 'trow';
    const lb = document.createElement('div'); lb.className = 'tlabel'; lb.textContent = scrubAnim + ' · ' + duration + 'f';
    const lane = document.createElement('div'); lane.className = 'tlane ruler';
    for (const tk of rulerTicks(duration || 1, fps || 60)) {
      const tick = document.createElement('div'); tick.className = 'rtick';
      tick.style.left = (100 * tk.frame / (duration || 1)) + '%';
      const num = document.createElement('span'); num.textContent = tk.label;
      tick.appendChild(num);
      lane.appendChild(tick);
    }
    const cur = document.createElement('div'); cur.className = 'tcur'; cur.style.left = '0%';
    const head = document.createElement('div'); head.className = 'phead'; head.style.left = '0%';
    lane.appendChild(cur); lane.appendChild(head);
    lane.addEventListener('pointerdown', (ev) => {
      lane.setPointerCapture(ev.pointerId);
      const scrubAt = (x) => {
        const rect = lane.getBoundingClientRect();
        const tsec = ((x - rect.left) / rect.width) * durS;
        animCurT = Math.max(0, Math.min(durS, tsec));
        seekTo(animCurT);
      };
      scrubAt(ev.clientX);
      const move = (e2) => scrubAt(e2.clientX);
      const up = () => { lane.removeEventListener('pointermove', move); lane.removeEventListener('pointerup', up); };
      lane.addEventListener('pointermove', move);
      lane.addEventListener('pointerup', up);
    });
    row.appendChild(lb); row.appendChild(lane);
    tl.appendChild(row);
  }
  for (const tr of tracks) {
    const row = document.createElement('div'); row.className = 'trow';
    const lb = document.createElement('div'); lb.className = 'tlabel'; lb.textContent = (tr.targetName ?? tr.targetType ?? '?') + ' · ' + tr.propertyName;
    const lane = document.createElement('div'); lane.className = 'tlane';
    for (const k of tr.keyframes) {
      const d = document.createElement('div'); d.className = 'tkey' + (isKeySelected(tr, k) ? ' sel' : '');
      d.style.left = (100 * k.frame / (duration || 1)) + '%';
      d.title = 'f' + k.frame + (k.value !== undefined && k.value !== null ? ' = ' + k.value : '');
      d._tr = tr; d._k = k; d._riv = true;
      d.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation(); ev.preventDefault();
        const entry = { riv: true, tr, k };
        if (ev.shiftKey) { toggleKeySel(entry); renderTimeline(); renderInspector(); return; }
        if (!isKeySelected(tr, k)) setSingleKeySel(entry);
        else keySel = entry;
        const laneRect = lane.getBoundingClientRect();
        const groupEntries = (multiSel.length ? multiSel : [entry]).filter((s) => RIV_EDITABLE_PROPS.has(s.tr.propertyName));
        rivKfDrag = {
          fps, duration, startClientX: ev.clientX, laneWidth: laneRect.width, moved: false, snapshotPromise: null,
          items: groupEntries.map((s) => ({ tr: s.tr, k: s.k, startFrame: s.k.frame })),
          seekTarget: { k, fps },
        };
        renderTimeline();
        renderInspector();
      });
      lane.appendChild(d);
    }
    const cur = document.createElement('div'); cur.className = 'tcur'; cur.style.left = '0%';
    lane.appendChild(cur);
    lane.onclick = (ev) => {
      if (ev.target.classList.contains('tkey')) return;
      const rect = lane.getBoundingClientRect();
      seekTo(((ev.clientX - rect.left) / rect.width) * durS);
    };
    row.appendChild(lb); row.appendChild(lane);
    tl.appendChild(row);
  }
}
function renderSceneTimelineBody(tl) {
  const ab = abSpec();
  const anim = (ab.animations ?? []).find(a => a.name === scrubAnim);
  if (!anim) { tl.style.display = 'none'; return; }
  tl.style.display = 'block';
  const durS = (anim.duration ?? 60) / (anim.fps ?? 60);
  scrubDur = durS;
  renderSelectionToolbar(tl, (factor) => {
    const items = multiSel.filter((s) => !s.riv).map((s) => ({ tr: s.tr, k: s.k, startFrame: s.k.frame }));
    if (!items.length) return;
    const anchor = Math.min(...items.map((it) => it.startFrame));
    pushHistory();
    applyGroupTransform(items, (f) => anchor + (f - anchor) * factor, anim.duration || 1);
    renderTimeline(); renderInspector();
    scheduleRebuild(0);
  });
  renderTimelineToolbar(tl, { kind: 'scene', anim, fps: anim.fps ?? 60, duration: anim.duration ?? 60 });
  // ルーラー行（フレーム/秒の目盛 + 再生ヘッドつまみ）
  {
    const row = document.createElement('div'); row.className = 'trow';
    const lb = document.createElement('div'); lb.className = 'tlabel';
    lb.textContent = anim.name + ' · ' + (anim.duration ?? 60) + 'f';
    const lane = document.createElement('div'); lane.className = 'tlane ruler';
    const durF = anim.duration || 1;
    for (const tk of rulerTicks(durF, anim.fps ?? 60)) {
      const tick = document.createElement('div'); tick.className = 'rtick';
      tick.style.left = (100 * tk.frame / durF) + '%';
      const num = document.createElement('span'); num.textContent = tk.label;
      tick.appendChild(num);
      lane.appendChild(tick);
    }
    const cur = document.createElement('div'); cur.className = 'tcur'; cur.style.left = '0%';
    const head = document.createElement('div'); head.className = 'phead'; head.style.left = '0%';
    lane.appendChild(cur); lane.appendChild(head);
    // ルーラーはドラッグでスクラブ
    lane.addEventListener('pointerdown', (ev) => {
      lane.setPointerCapture(ev.pointerId);
      const scrubAt = (x) => {
        const rect = lane.getBoundingClientRect();
        const tsec = ((x - rect.left) / rect.width) * durS;
        animCurT = Math.max(0, Math.min(durS, tsec));
        seekTo(animCurT);
      };
      scrubAt(ev.clientX);
      const move = (e2) => scrubAt(e2.clientX);
      const up = () => { lane.removeEventListener('pointermove', move); lane.removeEventListener('pointerup', up); };
      lane.addEventListener('pointermove', move);
      lane.addEventListener('pointerup', up);
    });
    row.appendChild(lb); row.appendChild(lane);
    tl.appendChild(row);
  }
  for (const tr of anim.tracks ?? []) {
    const row = document.createElement('div'); row.className = 'trow';
    const lb = document.createElement('div'); lb.className = 'tlabel'; lb.textContent = tr.target + ' · ' + tr.property;
    const lane = document.createElement('div'); lane.className = 'tlane';
    for (const k of tr.keyframes ?? []) {
      const d = document.createElement('div'); d.className = 'tkey' + (isKeySelected(tr, k) ? ' sel' : '');
      d.style.left = (100 * k.frame / (anim.duration || 1)) + '%';
      d.title = 'f' + k.frame + (k.value !== undefined ? ' = ' + k.value : '') + (k.easing ? ' (' + k.easing + ')' : '');
      d._tr = tr; d._k = k; d._riv = false;
      d.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation(); ev.preventDefault();
        const entry = { tr, k };
        if (ev.shiftKey) { toggleKeySel(entry); renderTimeline(); renderInspector(); return; }
        if (!isKeySelected(tr, k)) setSingleKeySel(entry);
        else keySel = entry;
        const laneRect = lane.getBoundingClientRect();
        const groupEntries = multiSel.length ? multiSel : [entry];
        kfDrag = {
          anim, startClientX: ev.clientX, laneWidth: laneRect.width, moved: false, historyPushed: false,
          items: groupEntries.map((s) => ({ tr: s.tr, k: s.k, startFrame: s.k.frame })),
        };
        renderTimeline();
        renderInspector();
      });
      lane.appendChild(d);
    }
    const cur = document.createElement('div'); cur.className = 'tcur'; cur.style.left = '0%';
    lane.appendChild(cur);
    lane.onclick = (ev) => {
      if (ev.target.classList.contains('tkey')) return;
      const rect = lane.getBoundingClientRect();
      seekTo(((ev.clientX - rect.left) / rect.width) * durS);
    };
    lane.ondblclick = (ev) => {
      if (ev.target.classList.contains('tkey')) return;
      const rect = lane.getBoundingClientRect();
      const frac = (ev.clientX - rect.left) / rect.width;
      const frame = Math.max(0, Math.min(anim.duration || 0, Math.round(frac * (anim.duration || 1))));
      pushHistory();
      const k = addKeyframeAt(tr, frame);
      setSingleKeySel({ tr, k });
      renderTimeline();
      renderInspector();
      seekTo(frame / (anim.fps ?? 60));
      scheduleRebuild(0);
    };
    row.appendChild(lb); row.appendChild(lane);
    tl.appendChild(row);
  }
}
// ---- グループドラッグ: シーンJSONモード（デバウンス再ビルド。単発ドラッグと同じ挙動を維持） -----------
window.addEventListener('pointermove', (e) => {
  if (!kfDrag) return;
  const dx = e.clientX - kfDrag.startClientX;
  if (!kfDrag.moved && Math.abs(dx) < 3) return;
  if (!kfDrag.historyPushed) { pushHistory(); kfDrag.historyPushed = true; }
  kfDrag.moved = true;
  const durFrames = kfDrag.anim.duration || 1;
  const deltaFrames = (dx / (kfDrag.laneWidth || 1)) * durFrames;
  applyGroupTransform(kfDrag.items, (f) => f + deltaFrames, durFrames);
  renderTimeline();
  scheduleRebuild(160);
});
window.addEventListener('pointerup', () => {
  if (!kfDrag) return;
  const { items, anim, moved } = kfDrag;
  const last = items[items.length - 1];
  if (last) keySel = { tr: last.tr, k: last.k };
  renderInspector();
  if (!moved) {
    if (last) seekTo(last.k.frame / (anim.fps ?? 60));
    renderTimeline();
  } else {
    scheduleRebuild(0);
    renderTimeline();
  }
  kfDrag = null;
});
// ---- グループドラッグ: rivのみモード（カーブエディタと同じ「ドラッグ終了時に1回だけ確定」方式。
// pushRivUndoSnapshot/commitRivSnapshot は既存のUndo機構をそのまま再利用する） -----------------------
window.addEventListener('pointermove', (e) => {
  if (!rivKfDrag) return;
  const dx = e.clientX - rivKfDrag.startClientX;
  if (!rivKfDrag.moved && Math.abs(dx) < 3) return;
  if (!rivKfDrag.moved) rivKfDrag.snapshotPromise = pushRivUndoSnapshot();
  rivKfDrag.moved = true;
  const durFrames = rivKfDrag.duration || 1;
  const deltaFrames = (dx / (rivKfDrag.laneWidth || 1)) * durFrames;
  applyGroupTransform(rivKfDrag.items, (f) => f + deltaFrames, durFrames);
  renderTimeline();
});
window.addEventListener('pointerup', async () => {
  if (!rivKfDrag) return;
  const drag = rivKfDrag; rivKfDrag = null;
  if (!drag.moved) {
    seekTo(drag.seekTarget.k.frame / (drag.seekTarget.fps || 60));
    renderTimeline();
    return;
  }
  renderInspector();
  const tracks = [...new Set(drag.items.map((it) => it.tr))];
  try {
    await commitRivTrackEdits(tracks);
    if (drag.snapshotPromise) await drag.snapshotPromise;
    await commitRivSnapshot();
    log(t('editOk') + ': moved ' + drag.items.length + ' keyframe(s)');
  } catch (e2) {
    log(t('editNg') + e2, 'error'); toast(t('editNg') + e2, 'err');
  }
  renderTimeline();
});

// ---- 矩形選択（マーキー）: #timeline に1つだけ張るデリゲート pointerdown。
// キーフレームドット/ルーラーは各自 stopPropagation 済みなので、ここに来るのはレーン背景のみ -------------
let marqueeState = null;
function timelineMarqueeInit() {
  const tl = $('timeline');
  tl.addEventListener('pointerdown', (ev) => {
    if (mode !== 'anim' || ev.button !== 0) return;
    const laneEl = ev.target.closest('.tlane');
    if (!laneEl || laneEl.classList.contains('ruler')) return;
    if (ev.target.closest('.tkey')) return;
    ev.preventDefault();
    const additive = ev.shiftKey;
    const el = document.createElement('div');
    el.className = 'marquee';
    document.body.appendChild(el);
    marqueeState = { startX: ev.clientX, startY: ev.clientY, additive, moved: false, baseSel: additive ? multiSel.slice() : [] };
    const updateRect = (x, y) => {
      const left = Math.min(x, marqueeState.startX), top = Math.min(y, marqueeState.startY);
      const w = Math.abs(x - marqueeState.startX), h = Math.abs(y - marqueeState.startY);
      el.style.left = left + 'px'; el.style.top = top + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px';
      return { left, top, right: left + w, bottom: top + h };
    };
    updateRect(ev.clientX, ev.clientY);
    const move = (e2) => {
      if (!marqueeState) return;
      if (Math.abs(e2.clientX - marqueeState.startX) > 3 || Math.abs(e2.clientY - marqueeState.startY) > 3) marqueeState.moved = true;
      const rect = updateRect(e2.clientX, e2.clientY);
      const hits = [];
      $('timeline').querySelectorAll('.tkey').forEach((dot) => {
        const r = dot.getBoundingClientRect();
        const inside = r.left < rect.right && r.right > rect.left && r.top < rect.bottom && r.bottom > rect.top;
        const already = marqueeState.additive && marqueeState.baseSel.some((s) => s.tr === dot._tr && s.k === dot._k);
        const selected = inside || already;
        dot.classList.toggle('sel', selected);
        if (selected) hits.push({ tr: dot._tr, k: dot._k, riv: !!dot._riv });
      });
      multiSel = hits;
      keySel = multiSel.length ? multiSel[multiSel.length - 1] : null;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.remove();
      const moved = marqueeState.moved;
      marqueeState = null;
      if (moved) { renderTimeline(); renderInspector(); }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}
timelineMarqueeInit();

// ---- コピー&ペースト（Ctrl+C / Ctrl+V）: 選択キーフレーム群を再生ヘッド起点に複製する -------------------
// riv/シーンモードいずれも、値・補間タイプ・カーブを保ったままコピーする:
//   - シーンモード: k.easing はそのキーフレーム自身の「入ってくる区間」を表す既存仕様のため、
//     オブジェクトごとコピーするだけで自動的に正しい形状になる
//   - rivのみモード: k.segment（buildAnimJson が返す「入ってくる区間」情報）をそのまま複製し、
//     commitRivTrackEdits が書き込み時に「次のキーフレームへ渡す区間」の向きへ変換する
function doCopySelection() {
  if (!multiSel.length) return;
  const riv = !!multiSel[0].riv;
  const active = multiSel.filter((s) => !!s.riv === riv);
  if (!active.length) return;
  const anchorFrame = Math.min(...active.map((s) => s.k.frame));
  if (riv) {
    const skipped = active.filter((s) => !RIV_EDITABLE_PROPS.has(s.tr.propertyName));
    const usable = active.filter((s) => RIV_EDITABLE_PROPS.has(s.tr.propertyName));
    if (skipped.length) { log(t('kfMoveUnsupportedProp')); toast(t('kfMoveUnsupportedProp'), 'err'); }
    if (!usable.length) return;
    clipboard = {
      riv: true,
      items: usable.map((s) => ({
        trackKey: s.tr.targetIndex + '::' + s.tr.propertyName,
        relFrame: s.k.frame - anchorFrame,
        value: s.k.value,
        segment: s.k.segment ? JSON.parse(JSON.stringify(s.k.segment)) : null,
      })),
    };
    toast(usable.length + t('kfCopiedSuffix'));
    log('copied ' + usable.length + ' keyframe(s)');
  } else {
    clipboard = {
      riv: false,
      items: active.map((s) => {
        const { frame, ...rest } = s.k;
        return { trackKey: s.tr.target + '::' + s.tr.property, relFrame: frame - anchorFrame, rest: JSON.parse(JSON.stringify(rest)) };
      }),
    };
    toast(active.length + t('kfCopiedSuffix'));
    log('copied ' + active.length + ' keyframe(s)');
  }
}
// 貼り付け後のトラックを衝突解決してフレーム順に並べ直す共通処理
function resolveAndSortTrack(tr, maxFrame) {
  const all = (tr.keyframes ?? []).map((k) => ({ k, frame: k.frame }));
  const resolved = resolveFrameCollisions(all, maxFrame);
  for (const { k, frame } of resolved) k.frame = frame;
  tr.keyframes.sort((a, b) => a.frame - b.frame);
}
async function doPasteAtPlayhead() {
  if (!clipboard || !clipboard.items.length || mode !== 'anim') return;
  if (clipboard.riv) {
    if (sceneSpec || !rivAnimData) return;
    const fps = rivAnimData.fps || 60;
    const duration = rivAnimData.duration || 0;
    const baseFrame = Math.round(curTimeSec * fps);
    const byKey = new Map(rivAnimData.tracks.map((tr) => [tr.targetIndex + '::' + tr.propertyName, tr]));
    const touched = new Set();
    const newSel = [];
    let skipped = 0;
    for (const item of clipboard.items) {
      const tr = byKey.get(item.trackKey);
      if (!tr) { skipped++; continue; }
      const frame = clampFrame(baseFrame + item.relFrame, 0, duration);
      const newK = { frame, value: item.value, kind: 'KeyFrameDouble', editTargetIndex: null, segment: item.segment ? JSON.parse(JSON.stringify(item.segment)) : null };
      tr.keyframes.push(newK);
      touched.add(tr);
      newSel.push({ riv: true, tr, k: newK });
    }
    if (skipped) log('paste: ' + skipped + ' keyframe(s) skipped (track not found in current animation)', 'error');
    if (!touched.size) return;
    for (const tr of touched) resolveAndSortTrack(tr, duration);
    renderTimeline();
    const snap = pushRivUndoSnapshot();
    try {
      await commitRivTrackEdits([...touched]);
      await snap; await commitRivSnapshot();
      multiSel = newSel; keySel = newSel[newSel.length - 1];
      log(t('editOk') + ': pasted ' + newSel.length + ' keyframe(s)');
    } catch (e2) { log(t('editNg') + e2, 'error'); toast(t('editNg') + e2, 'err'); }
    renderTimeline(); renderInspector();
  } else {
    if (!sceneSpec) return;
    const anim = (abSpec()?.animations ?? []).find((a) => a.name === scrubAnim);
    if (!anim) return;
    const baseFrame = Math.round(curTimeSec * (anim.fps || 60));
    const byKey = new Map((anim.tracks ?? []).map((tr) => [tr.target + '::' + tr.property, tr]));
    const touched = new Set();
    const newSel = [];
    let skipped = 0;
    pushHistory();
    for (const item of clipboard.items) {
      const tr = byKey.get(item.trackKey);
      if (!tr) { skipped++; continue; }
      const frame = clampFrame(baseFrame + item.relFrame, 0, anim.duration || 0);
      const newK = { frame, ...JSON.parse(JSON.stringify(item.rest)) };
      if (!tr.keyframes) tr.keyframes = [];
      tr.keyframes.push(newK);
      touched.add(tr);
      newSel.push({ tr, k: newK });
    }
    for (const tr of touched) resolveAndSortTrack(tr, anim.duration || 0);
    if (skipped) log('paste: ' + skipped + ' keyframe(s) skipped (track not found in current animation)', 'error');
    multiSel = newSel; keySel = newSel.length ? newSel[newSel.length - 1] : null;
    renderTimeline(); renderInspector();
    if (newSel.length) scheduleRebuild(0);
    log('pasted ' + newSel.length + ' keyframe(s)');
  }
}
let curTimeSec = 0;
function seekTo(tsec, opts) {
  tsec = Math.max(0, Math.min(scrubDur, tsec));
  try { r.scrub(scrubAnim, tsec); } catch {}
  curTimeSec = tsec;
  $('scrub').value = scrubDur ? tsec / scrubDur : 0;
  $('time').textContent = tsec.toFixed(2) + 's';
  const pct = (100 * tsec / scrubDur) + '%';
  document.querySelectorAll('.tcur, .phead').forEach(c => { c.style.left = pct; });
  // タイムラインの時刻フィールドは再構築せずに追従させる（スクラブ中に古い値が残らないように）
  const tf = document.querySelector('.tlTime');
  if (tf && animKeyContextFps()) tf.textContent = fmtTimecode(Math.round(tsec * animKeyContextFps()), animKeyContextFps());
  updateAiContextChip();
  if (!(opts && opts.fromPlayback)) {
    scheduleOnionRender(tsec);
    // キーボタンの3状態は再生ヘッド位置に依存するので、スクラブしたら描き直す
    if (typeof editMode !== 'undefined' && editMode === 'animate' && sel) renderInspector();
  }
  if (!boneDrag) renderBoneOverlay();
}

// ---- オニオンスキン（前後Nフレームを半透明重ね描画。既存の seek→描画パスを多重化） ------------
let onionOn = localStorage.getItem('rive-mcp-onion-on') === '1';
let onionN = Math.max(0, Math.min(5, Number(localStorage.getItem('rive-mcp-onion-n') ?? '2') || 0));
const ONION_ALPHA = [0, 0.30, 0.15, 0.08, 0.04, 0.02]; // index = フレーム距離
let onionBusy = false;
let onionTimer = null;
function clearOnionCanvas() {
  const oc = $('onionCv');
  if (!oc) return;
  oc.getContext('2d').clearRect(0, 0, oc.width, oc.height);
}
function onionEligible() {
  return onionOn && onionN > 0 && mode === 'anim' && !!sceneSpec && !!r;
}
function scheduleOnionRender(centerT) {
  if (!onionEligible()) { clearOnionCanvas(); return; }
  if (onionTimer) clearTimeout(onionTimer);
  onionTimer = setTimeout(() => renderOnionSkin(centerT), 60);
}
async function renderOnionSkin(centerT) {
  if (onionBusy || !onionEligible()) { if (!onionEligible()) clearOnionCanvas(); return; }
  const anim = (abSpec()?.animations ?? []).find(a => a.name === scrubAnim);
  if (!anim) { clearOnionCanvas(); return; }
  onionBusy = true;
  const oc = $('onionCv');
  const octx = oc.getContext('2d');
  octx.clearRect(0, 0, oc.width, oc.height);
  const frameT = 1 / (anim.fps || 60);
  try {
    // 遠いフレームから描画し、近いフレームほど手前(不透明寄り)に重なるようにする
    for (let d = onionN; d >= 1; d--) {
      for (const dir of [-1, 1]) {
        if (!onionEligible()) break;
        const tt = centerT + dir * d * frameT;
        if (tt < 0 || tt > scrubDur) continue;
        try { r.scrub(scrubAnim, tt); } catch {}
        await raf2();
        octx.globalAlpha = ONION_ALPHA[Math.min(d, ONION_ALPHA.length - 1)];
        octx.drawImage(cv, 0, 0, oc.width, oc.height);
        octx.globalAlpha = 1;
      }
    }
  } finally {
    try { r.scrub(scrubAnim, centerT); } catch {}
    await raf2();
    onionBusy = false;
    if (!boneDrag) renderBoneOverlay(); // 前後フレームを読みに行った後の絵に合わせて描き直す
  }
}
function syncOnionUI() {
  $('onionToggle').classList.toggle('toggled', onionOn);
  $('onionRange').value = onionN;
  $('onionRangeVal').textContent = onionN;
}
$('onionToggle').onclick = () => {
  onionOn = !onionOn;
  localStorage.setItem('rive-mcp-onion-on', onionOn ? '1' : '0');
  syncOnionUI();
  if (onionOn) scheduleOnionRender(curTimeSec); else clearOnionCanvas();
};
$('onionRange').oninput = () => {
  onionN = Number($('onionRange').value);
  $('onionRangeVal').textContent = onionN;
  localStorage.setItem('rive-mcp-onion-n', String(onionN));
  if (onionOn) scheduleOnionRender(curTimeSec); else clearOnionCanvas();
};
syncOnionUI();

// ---- ボーンオーバーレイ（RootBone→Boneチェーンを重ね描画・一時停止中のみFKドラッグ回転） --------
// ワールド変換の合成は rivWriter.ts の matMul/matTRS と同じ規約（studio.ts buildBonesJson のコメント参照）:
//  - RootBone: 親のワールド行列 ∘ Translate(x,y) ∘ Rotate(rotation)
//  - Bone（非root）: 親ボーンのワールド行列 ∘ Translate(親のlength, 0) ∘ Rotate(自分のrotation)
// 座標系は internal canvas pixel（cv.width/height）基準。CSS上の位置合わせは onionCv と同じ
// getBoundingClientRect 方式（positionBoneCanvas）で、ズーム(cv.style.transform)にも自動追従する。
const boneCv = $('boneCv');
let boneOn = localStorage.getItem('rive-mcp-bone-on') === '1';
let boneKeyOn = localStorage.getItem('rive-mcp-bone-key') !== '0'; // 既定ON: アニメ単体再生中はキーフレーム化
let boneDrag = null;  // { local, node, ab, frameAngle, joint:{x,y}, startRotation, moved, snapshotPromise, pointerId }
let boneLive = null;  // 直近の描画結果 { byLocal, mats, ab, map, handles } — ヒットテスト/ドラッグで再利用

const MAT_ID = { xx: 1, yx: 0, xy: 0, yy: 1, tx: 0, ty: 0 };
function matMulB(a, b) {
  return {
    xx: a.xx * b.xx + a.xy * b.yx, yx: a.yx * b.xx + a.yy * b.yx,
    xy: a.xx * b.xy + a.xy * b.yy, yy: a.yx * b.xy + a.yy * b.yy,
    tx: a.xx * b.tx + a.xy * b.ty + a.tx, ty: a.yx * b.tx + a.yy * b.ty + a.ty,
  };
}
function matTRSB(x, y, rot, sx, sy) {
  sx = sx == null ? 1 : sx; sy = sy == null ? 1 : sy;
  const c = Math.cos(rot), s = Math.sin(rot);
  return { xx: c * sx, yx: s * sx, xy: -s * sy, yy: c * sy, tx: x, ty: y };
}
function matApplyB(m, x, y) { return { x: x * m.xx + y * m.xy + m.tx, y: x * m.yx + y * m.yy + m.ty }; }

function currentBoneArtboard() {
  if (!gBones || !gBones.artboards || !gBones.artboards.length) return null;
  const name = $('artboardSel') ? $('artboardSel').value : null;
  return gBones.artboards.find(a => a.name === name) ?? gBones.artboards[0];
}
// 祖先チェーン（Node等）+ ボーンのワールド行列をメモ化しながら合成する
// seed: 事前に確定している id→ワールド行列（ランタイム評価値）。rotOverride: id→評価済みローカル回転。
function computeBoneWorldMats(ab, seed, rotOverride) {
  const byLocal = new Map(ab.nodes.map(n => [n.id, n]));
  const mats = new Map(seed || []);
  function worldOf(local) {
    if (!local) return MAT_ID;
    if (mats.has(local)) return mats.get(local);
    const n = byLocal.get(local);
    if (!n) return MAT_ID;
    mats.set(local, MAT_ID); // 循環参照ガード（壊れたデータでも無限再帰しない）
    const parentMat = worldOf(n.parentId || 0);
    let localMat;
    const rot = (rotOverride && rotOverride.has(n.id)) ? rotOverride.get(n.id) : n.rotation;
    if (n.type === 'Bone') {
      const parentNode = byLocal.get(n.parentId || 0);
      const parentLen = (parentNode && parentNode.length != null) ? parentNode.length : 0;
      localMat = matMulB(matTRSB(parentLen, 0, 0), matTRSB(0, 0, rot));
    } else if (n.type === 'RootBone') {
      localMat = matTRSB(n.x, n.y, rot);
    } else {
      localMat = matTRSB(n.x, n.y, rot, n.scaleX, n.scaleY);
    }
    const world = matMulB(parentMat, localMat);
    mats.set(local, world);
    return world;
  }
  for (const n of ab.nodes) worldOf(n.id);
  return { byLocal, mats };
}
// アートボード座標 → boneCv の internal pixel（Fit.Contain・中央揃え前提。CSS位置合わせはpositionBoneCanvas側）
function boneStageMap(ab) {
  const aw = ab.width || 500, ah = ab.height || 500;
  const s = Math.min((boneCv.width || 1) / aw, (boneCv.height || 1) / ah);
  return { s, ox: (boneCv.width - aw * s) / 2, oy: (boneCv.height - ah * s) / 2 };
}
function positionBoneCanvas() {
  const rect = cv.getBoundingClientRect();
  const stageRect = $('stage').getBoundingClientRect();
  boneCv.style.left = (rect.left - stageRect.left) + 'px';
  boneCv.style.top = (rect.top - stageRect.top) + 'px';
  boneCv.style.width = rect.width + 'px';
  boneCv.style.height = rect.height + 'px';
  if (boneCv.width !== cv.width) boneCv.width = cv.width;
  if (boneCv.height !== cv.height) boneCv.height = cv.height;
}
// 現在のアニメ(rivAnimData)にそのボーンのrotationトラックが既にあるか（表示色分けの目安のみ）
function boneHasRotationTrack(n) {
  return !!(rivAnimData && rivAnimData.tracks && rivAnimData.tracks.some(tr => tr.targetIndex === n.globalIndex && tr.propertyName === 'rotation'));
}
// ---- ランタイム評価値の読み取り（再生ヘッド/SMの現在姿勢。補間・IK・SMブレンド込みで絵と一致する） ----
// Rive インスタンスの artboard（canvas-advanced の Artboard）から名前でボーンを引き、
// worldTransform()/rotation を読む。名前が無い/重複するボーンは引けないので定義値にフォールバックする。
function runtimeArtboard() {
  try { return (r && r.artboard && typeof r.artboard.bone === 'function') ? r.artboard : null; } catch { return null; }
}
function runtimeComp(rab, n) {
  if (!n.name) return null;
  try {
    const c = n.type === 'RootBone' ? rab.rootBone(n.name) : n.type === 'Bone' ? rab.bone(n.name) : rab.transformComponent(n.name);
    return c || null;
  } catch { return null; }
}
function runtimeWorld(rab, n, dupNames) {
  if (dupNames && dupNames.has(n.name)) return null;
  const c = runtimeComp(rab, n);
  if (!c) return null;
  try {
    const m = c.worldTransform();
    // ランタイムの Mat2D は (xx,xy)=x軸ベクトル。Studio 内の規約（xx,yx=x軸ベクトル）に直す
    const o = { xx: m.xx, yx: m.xy, xy: m.yx, yy: m.yy, tx: m.tx, ty: m.ty };
    try { if (m.delete) m.delete(); } catch {}
    return Object.values(o).every(Number.isFinite) ? o : null;
  } catch { return null; }
}
function runtimeRotation(rab, n, dupNames) {
  if (dupNames && dupNames.has(n.name)) return null;
  const c = runtimeComp(rab, n);
  try { return (c && Number.isFinite(c.rotation)) ? c.rotation : null; } catch { return null; }
}
function duplicateNames(ab) {
  const seen = new Set(), dup = new Set();
  for (const n of ab.nodes) { if (n.name == null) continue; if (seen.has(n.name)) dup.add(n.name); seen.add(n.name); }
  return dup;
}
// 稼働中のランタイムの現在姿勢でのボーンのワールド行列（取れたものだけ）
function liveBoneSeed(ab, bones) {
  const rab = runtimeArtboard();
  if (!rab) return null;
  const dup = duplicateNames(ab);
  const seed = new Map();
  for (const n of bones) { const m = runtimeWorld(rab, n, dup); if (m) seed.set(n.id, m); }
  return seed.size ? seed : null;
}
// ドラッグ開始時に確定させる: 親のワールド行列（ランタイム）と、全ボーンの評価済みローカル回転
function captureBoneDragBase(ab, bones, node) {
  const rab = runtimeArtboard();
  const base = { seed: null, rotOv: null };
  if (!rab) return base;
  const dup = duplicateNames(ab);
  base.rotOv = new Map();
  for (const n of bones) {
    if (n.id === node.id) continue;
    const rot = runtimeRotation(rab, n, dup);
    if (rot != null) base.rotOv.set(n.id, rot);
  }
  const parent = ab.nodes.find(n => n.id === (node.parentId || 0));
  if (parent) {
    const pm = runtimeWorld(rab, parent, dup);
    if (pm) base.seed = new Map([[parent.id, pm]]);
  }
  return base;
}
// 動いている間（SMの自動再生など、seekTo を通らない経路）にオーバーレイを毎フレーム追従させる
let boneTickId = null;
function ensureBoneTick() {
  const want = boneOn && mode !== 'anim' && !paused && !!r;
  if (want && boneTickId == null) boneTickId = requestAnimationFrame(boneTickStep);
  else if (!want && boneTickId != null) { cancelAnimationFrame(boneTickId); boneTickId = null; }
}
function boneTickStep() {
  boneTickId = null;
  if (!(boneOn && mode !== 'anim' && !paused && r)) return;
  if (!boneDrag) renderBoneOverlay();
  boneTickId = requestAnimationFrame(boneTickStep);
}
function renderBoneOverlay() {
  if (!boneCv.isConnected) return;
  positionBoneCanvas();
  const ctx = boneCv.getContext('2d');
  ctx.clearRect(0, 0, boneCv.width, boneCv.height);
  const editable = boneOn && paused && !!r;
  boneCv.classList.toggle('editable', editable);
  if (!boneOn) { boneLive = null; return; }
  const ab = currentBoneArtboard();
  const bones = ab ? ab.nodes.filter(n => n.type === 'Bone' || n.type === 'RootBone') : [];
  if (!ab || !bones.length) { boneLive = null; return; }
  // 通常: 再生ヘッド/SMの現在姿勢（ランタイム評価）。ドラッグ中: 親のワールド（ランタイム）+評価済み回転で子孫を再計算
  const { byLocal, mats } = boneDrag
    ? computeBoneWorldMats(ab, boneDrag.seed, boneDrag.rotOv)
    : computeBoneWorldMats(ab, liveBoneSeed(ab, bones), null);
  const map = boneStageMap(ab);
  const toCanvas = (wx, wy) => ({ x: map.ox + wx * map.s, y: map.oy + wy * map.s });
  const handles = [];
  ctx.lineCap = 'round';
  for (const n of bones) {
    const m = mats.get(n.id);
    if (!m) continue;
    const tipW = matApplyB(m, n.length || 0, 0);
    const jc = toCanvas(m.tx, m.ty);
    const tc = toCanvas(tipW.x, tipW.y);
    const keyed = boneHasRotationTrack(n);
    ctx.strokeStyle = keyed ? '#ffb454' : '#5ba7ff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(jc.x, jc.y); ctx.lineTo(tc.x, tc.y); ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath(); ctx.arc(jc.x, jc.y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(tc.x, tc.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = (boneDrag && boneDrag.local === n.id) ? '#ff4e6b' : '#fff';
    ctx.fill();
    ctx.strokeStyle = '#5ba7ff'; ctx.lineWidth = 2; ctx.stroke();
    handles.push({ local: n.id, node: n, canvasX: tc.x, canvasY: tc.y });
  }
  boneLive = { byLocal, mats, ab, map, handles };
}
function boneCanvasToInternal(clientX, clientY) {
  const rect = boneCv.getBoundingClientRect();
  const sx = boneCv.width / (rect.width || 1);
  const sy = boneCv.height / (rect.height || 1);
  return { x: (clientX - rect.left) * sx, y: (clientY - rect.top) * sy };
}
function internalToArtboard(px, py, map) { return { x: (px - map.ox) / map.s, y: (py - map.oy) / map.s }; }
boneCv.addEventListener('pointerdown', (e) => {
  if (!boneOn || !paused || !boneLive || !boneLive.handles.length) return;
  const p = boneCanvasToInternal(e.clientX, e.clientY);
  const rect = boneCv.getBoundingClientRect();
  const scale = boneCv.width / (rect.width || 1);
  const R = Math.max(10, 9 * scale);
  let best = null, bestD = R * R;
  for (const h of boneLive.handles) {
    const dx = h.canvasX - p.x, dy = h.canvasY - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD) { best = h; bestD = d2; }
  }
  if (!best) return;
  e.preventDefault();
  try { boneCv.setPointerCapture(e.pointerId); } catch {}
  boneCv.classList.add('dragging');
  const parentLocal = best.node.parentId || 0;
  const pw = boneLive.mats.get(parentLocal) || MAT_ID;
  const frameAngle = Math.atan2(pw.yx, pw.xx);
  const selfMat = boneLive.mats.get(best.local);
  const allBones = boneLive.ab.nodes.filter(n => n.type === 'Bone' || n.type === 'RootBone');
  const base = captureBoneDragBase(boneLive.ab, allBones, best.node);
  const startRotation = best.node.rotation; // 定義値（失敗時の巻き戻し先）
  // 現在フレームの評価済み回転から編集を始める（定義値のままだとドラッグ開始時に姿勢が飛ぶ）
  const rab = runtimeArtboard();
  const evalRot = rab ? runtimeRotation(rab, best.node, duplicateNames(boneLive.ab)) : null;
  if (evalRot != null) best.node.rotation = evalRot;
  boneDrag = {
    local: best.local, node: best.node, ab: boneLive.ab, frameAngle,
    joint: { x: selfMat.tx, y: selfMat.ty },
    startRotation, moved: false, seed: base.seed, rotOv: base.rotOv,
    snapshotPromise: pushRivUndoSnapshot(), pointerId: e.pointerId,
  };
});
boneCv.addEventListener('pointermove', (e) => {
  if (!boneDrag || boneDrag.pointerId !== e.pointerId) return;
  const p = boneCanvasToInternal(e.clientX, e.clientY);
  const map = boneLive ? boneLive.map : boneStageMap(boneDrag.ab);
  const aw = internalToArtboard(p.x, p.y, map);
  const dx = aw.x - boneDrag.joint.x, dy = aw.y - boneDrag.joint.y;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
  boneDrag.node.rotation = Math.atan2(dy, dx) - boneDrag.frameAngle;
  boneDrag.moved = true;
  renderBoneOverlay();
});
async function commitBonePoseKeyframe(node) {
  if (!rivAnimData || rivAnimData.error) await loadRivAnim();
  if (!rivAnimData) throw new Error('no active animation to keyframe');
  const fps = rivAnimData.fps || 60;
  const frame = Math.max(0, Math.round(curTimeSec * fps));
  let tr = rivAnimData.tracks.find(t => t.targetIndex === node.globalIndex && t.propertyName === 'rotation');
  if (!tr) {
    tr = { targetIndex: node.globalIndex, targetName: node.name, targetType: node.type, propertyName: 'rotation', keyframes: [] };
    rivAnimData.tracks.push(tr);
  }
  let kf = tr.keyframes.find(k => k.frame === frame);
  if (kf) kf.value = node.rotation;
  else { kf = { frame, value: node.rotation, segment: null }; tr.keyframes.push(kf); tr.keyframes.sort((a, b) => a.frame - b.frame); }
  await commitRivTrackEdits([tr]);
  await loadRivAnim();
}
async function endBoneDrag(e) {
  if (!boneDrag || (e && e.pointerId !== undefined && boneDrag.pointerId !== e.pointerId)) return;
  const bd = boneDrag;
  boneDrag = null;
  boneCv.classList.remove('dragging');
  try { boneCv.releasePointerCapture(bd.pointerId); } catch {}
  if (!bd.moved) { bd.node.rotation = bd.startRotation; renderBoneOverlay(); return; }
  try {
    if (boneKeyOn && mode === 'anim' && scrubAnim) {
      await commitBonePoseKeyframe(bd.node);
    } else {
      await rivEditSet(bd.node.globalIndex, 'rotation', bd.node.rotation);
    }
    await commitRivSnapshot();
    log(t('boneEditOk') + ' (' + (bd.node.name || bd.node.type) + ')');
  } catch (err) {
    bd.node.rotation = bd.startRotation;
    log(t('boneEditNg') + err, 'error'); toast(t('boneEditNg') + err, 'err');
    renderBoneOverlay();
  }
}
boneCv.addEventListener('pointerup', endBoneDrag);
boneCv.addEventListener('pointercancel', endBoneDrag);
function syncBoneUI() {
  $('boneToggle').classList.toggle('toggled', boneOn);
  $('boneKeyToggle').checked = boneKeyOn;
}
$('boneToggle').onclick = () => {
  boneOn = !boneOn;
  localStorage.setItem('rive-mcp-bone-on', boneOn ? '1' : '0');
  if (!boneOn) boneDrag = null;
  syncBoneUI();
  renderBoneOverlay();
  ensureBoneTick();
};
$('boneKeyToggle').onchange = () => {
  boneKeyOn = $('boneKeyToggle').checked;
  localStorage.setItem('rive-mcp-bone-key', boneKeyOn ? '1' : '0');
};
syncBoneUI();

// ---- SM グラフ（ステートマシンのノードグラフビュー。公式エディタ相当の差別化機能） -------------
// レイアウト: Entry(id0)/Any(id1)を起点にBFSした深さを列とする簡易階層レイアウト（外部ライブラリ不使用）。
// ノード位置はドラッグで上書き可能で、rivファイル名+アートボード+SM+レイヤー+state id単位でlocalStorageへ保存する。
const GRAPH_NODE_W = 148, GRAPH_NODE_H = 44;
function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  if (attrs) for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  return el;
}
function ensureSmGraphDefs() {
  const svg = $('smGraphSvg');
  if (svg.querySelector('defs')) return;
  const defs = svgEl('defs', {});
  const marker = svgEl('marker', { id: 'smArrow', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
  const path = svgEl('path', { d: 'M0,0 L8,4 L0,8 z' });
  path.style.fill = 'var(--text-faint)';
  marker.appendChild(path);
  defs.appendChild(marker);
  svg.appendChild(defs);
}
function graphPosKey(smName, layerName, stateId) {
  return 'rive-mcp-graph-pos:' + rivName + ':' + ($('artboardSel').value || '') + ':' + smName + ':' + layerName + ':' + stateId;
}
function loadGraphPos(smName, layerName, stateId) {
  try {
    const raw = localStorage.getItem(graphPosKey(smName, layerName, stateId));
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p.x === 'number' && typeof p.y === 'number') return p;
  } catch {}
  return null;
}
function saveGraphPos(smName, layerName, stateId, x, y) {
  try { localStorage.setItem(graphPosKey(smName, layerName, stateId), JSON.stringify({ x: x, y: y })); } catch {}
}
function currentSmEntry() {
  if (!gSm || !gSm.artboards || !gSm.artboards.length) return { ab: null, sm: null };
  const ab = gSm.artboards.find((a) => a.name === $('artboardSel').value) || gSm.artboards[0];
  if (!ab || !ab.stateMachines || !ab.stateMachines.length) return { ab: ab || null, sm: null };
  const smv = $('smSel').value;
  const sm = ab.stateMachines.find((s) => s.name === smv) || ab.stateMachines[0];
  return { ab, sm };
}
// Entry/Anyを深さ0として遷移先へBFS。到達できなかったstateは末尾列にまとめる（unreachableと視覚的に符合）
function layoutLayer(layer) {
  const outEdges = new Map();
  for (const s of layer.states) outEdges.set(s.id, []);
  for (const tr of layer.transitions) {
    if (outEdges.has(tr.source) && tr.source !== tr.target) outEdges.get(tr.source).push(tr.target);
  }
  const depth = new Map();
  const queue = [];
  for (const rootId of [0, 1]) {
    if (layer.states.some((s) => s.id === rootId)) { depth.set(rootId, 0); queue.push(rootId); }
  }
  while (queue.length) {
    const cur = queue.shift();
    const d = depth.get(cur);
    for (const next of (outEdges.get(cur) || [])) {
      if (!depth.has(next)) { depth.set(next, d + 1); queue.push(next); }
    }
  }
  let maxDepth = 0;
  for (const d of depth.values()) maxDepth = Math.max(maxDepth, d);
  const cols = new Map();
  for (const s of layer.states) {
    const d = depth.has(s.id) ? depth.get(s.id) : maxDepth + 1;
    if (!cols.has(d)) cols.set(d, []);
    cols.get(d).push(s.id);
  }
  const sortedCols = Array.from(cols.keys()).sort((a, b) => a - b);
  const colGap = 76, rowGap = 24, pad = 20;
  const positions = new Map();
  let maxRows = 1;
  sortedCols.forEach((d, ci) => {
    const ids = cols.get(d);
    maxRows = Math.max(maxRows, ids.length);
    ids.forEach((id, ri) => {
      positions.set(id, { x: pad + ci * (GRAPH_NODE_W + colGap), y: pad + ri * (GRAPH_NODE_H + rowGap) });
    });
  });
  const width = pad * 2 + sortedCols.length * GRAPH_NODE_W + Math.max(0, sortedCols.length - 1) * colGap;
  const height = pad * 2 + maxRows * GRAPH_NODE_H + Math.max(0, maxRows - 1) * rowGap;
  return { positions: positions, width: width, height: height };
}
function stateBadge(kind) { return kind === 'BlendState1DInput' ? 'BLEND' : ''; }
function truncateLabel(s, n) {
  s = String(s == null ? '' : s);
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
function anchorPoint(pos, towardX, towardY) {
  const cx = pos.x + GRAPH_NODE_W / 2, cy = pos.y + GRAPH_NODE_H / 2;
  const dx = towardX - cx, dy = towardY - cy;
  if (Math.abs(dx) > Math.abs(dy)) return { x: cx + (dx >= 0 ? 1 : -1) * GRAPH_NODE_W / 2, y: cy };
  return { x: cx, y: cy + (dy >= 0 ? 1 : -1) * GRAPH_NODE_H / 2 };
}
function bindGraphNodeDrag(g, smName, layerName, stateId) {
  let dragging = null;
  const toSvgPoint = (e) => {
    const svg = $('smGraphSvg');
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    return ctm ? pt.matrixTransform(ctm.inverse()) : null;
  };
  g.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const loc = toSvgPoint(e);
    if (!loc) return;
    const m = g.transform.baseVal.getItem(0).matrix;
    dragging = { startX: loc.x, startY: loc.y, origX: m.e, origY: m.f };
    g.setPointerCapture(e.pointerId);
  });
  g.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const loc = toSvgPoint(e);
    if (!loc) return;
    const nx = dragging.origX + (loc.x - dragging.startX);
    const ny = dragging.origY + (loc.y - dragging.startY);
    g.setAttribute('transform', 'translate(' + nx + ',' + ny + ')');
  });
  const finish = (e) => {
    if (!dragging) return;
    const loc = toSvgPoint(e);
    const nx = loc ? dragging.origX + (loc.x - dragging.startX) : dragging.origX;
    const ny = loc ? dragging.origY + (loc.y - dragging.startY) : dragging.origY;
    dragging = null;
    saveGraphPos(smName, layerName, stateId, Math.round(nx), Math.round(ny));
    renderSmGraph();
  };
  g.addEventListener('pointerup', finish);
  g.addEventListener('pointercancel', finish);
}
function renderSmNode(smName, layer, s, layout) {
  const pos = layout.positions.get(s.id) || { x: 20, y: 20 };
  const cls = ['smNode'];
  if (s.kind === 'EntryState') cls.push('entry'); else if (s.kind === 'AnyState') cls.push('any'); else if (s.kind === 'ExitState') cls.push('exit');
  if (s.unreachable) cls.push('unreachable');
  const g = svgEl('g', { class: cls.join(' '), transform: 'translate(' + pos.x + ',' + pos.y + ')' });
  g.dataset.stateId = String(s.id);
  g.dataset.layer = layer.name;
  g.dataset.name = s.animationName || s.name;
  g.appendChild(svgEl('rect', { x: 0, y: 0, width: GRAPH_NODE_W, height: GRAPH_NODE_H, rx: 8 }));
  const badge = stateBadge(s.kind);
  const label = svgEl('text', { x: 10, y: badge ? 20 : (GRAPH_NODE_H / 2 + 4) });
  label.textContent = truncateLabel(s.name, 17);
  g.appendChild(label);
  if (badge) {
    const bt = svgEl('text', { x: 10, y: 34, class: 'smBadge' });
    bt.textContent = badge;
    g.appendChild(bt);
  }
  if (s.unreachable) {
    const warn = svgEl('text', { x: GRAPH_NODE_W - 14, y: 16, class: 'smBadge' });
    warn.setAttribute('fill', 'var(--accent-2)');
    warn.textContent = '!';
    g.appendChild(warn);
  }
  bindGraphNodeDrag(g, smName, layer.name, s.id);
  g.addEventListener('click', (e) => { e.stopPropagation(); selectGraphState(smName, layer, s); });
  return g;
}
function renderSmEdge(smName, layer, tr, layout) {
  const srcPos = layout.positions.get(tr.source);
  const dstPos = layout.positions.get(tr.target);
  if (!srcPos || !dstPos) return null;
  const cls = ['smEdge'];
  if (tr.selfLoopRisk) cls.push('selfLoopRisk');
  const g = svgEl('g', { class: cls.join(' ') });
  g.dataset.layer = layer.name;
  g.dataset.trIndex = String(tr.objectIndex);
  let d;
  if (tr.source === tr.target) {
    const cx = srcPos.x + GRAPH_NODE_W, cy = srcPos.y + GRAPH_NODE_H / 2;
    d = 'M ' + cx + ' ' + (cy - 10) + ' C ' + (cx + 30) + ' ' + (cy - 26) + ' ' + (cx + 30) + ' ' + (cy + 26) + ' ' + cx + ' ' + (cy + 10);
  } else {
    const srcC = { x: srcPos.x + GRAPH_NODE_W / 2, y: srcPos.y + GRAPH_NODE_H / 2 };
    const dstC = { x: dstPos.x + GRAPH_NODE_W / 2, y: dstPos.y + GRAPH_NODE_H / 2 };
    const p0 = anchorPoint(srcPos, dstC.x, dstC.y);
    const p1 = anchorPoint(dstPos, srcC.x, srcC.y);
    const mx = (p0.x + p1.x) / 2;
    d = 'M ' + p0.x + ' ' + p0.y + ' C ' + mx + ' ' + p0.y + ' ' + mx + ' ' + p1.y + ' ' + p1.x + ' ' + p1.y;
  }
  const path = svgEl('path', { d: d, 'marker-end': 'url(#smArrow)' });
  g.appendChild(path);
  g.addEventListener('click', (e) => { e.stopPropagation(); selectGraphTransition(smName, layer, tr); });
  return g;
}
function renderSmGraph() {
  const svg = $('smGraphSvg');
  svg.textContent = '';
  ensureSmGraphDefs();
  const { sm } = currentSmEntry();
  if (!sm || !sm.layers || !sm.layers.length) {
    const msg = svgEl('text', { x: 16, y: 26 });
    msg.setAttribute('fill', 'var(--text-dim)');
    msg.textContent = t('graphNoSm');
    svg.appendChild(msg);
    svg.setAttribute('viewBox', '0 0 400 60');
    renderGraphFindings();
    return;
  }
  let offsetY = 0;
  let totalW = 0;
  const layerBoxes = [];
  for (const layer of sm.layers) {
    const layout = layoutLayer(layer);
    for (const s of layer.states) {
      const saved = loadGraphPos(sm.name, layer.name, s.id);
      if (saved) layout.positions.set(s.id, saved);
    }
    layerBoxes.push({ layer: layer, layout: layout, y0: offsetY });
    offsetY += layout.height + 32;
    totalW = Math.max(totalW, layout.width);
  }
  svg.setAttribute('viewBox', '0 0 ' + Math.max(360, totalW) + ' ' + offsetY);
  for (const box of layerBoxes) {
    const layer = box.layer, layout = box.layout, y0 = box.y0;
    const label = svgEl('text', { x: 4, y: y0 + 12, class: 'smLayerLabel' });
    label.textContent = layer.name;
    svg.appendChild(label);
    const g = svgEl('g', { transform: 'translate(0,' + (y0 + 22) + ')' });
    svg.appendChild(g);
    for (const tr of layer.transitions) {
      const gEdge = renderSmEdge(sm.name, layer, tr, layout);
      if (gEdge) g.appendChild(gEdge);
    }
    for (const s of layer.states) g.appendChild(renderSmNode(sm.name, layer, s, layout));
  }
  updateGraphActiveHighlight();
  updateGraphSelectionHighlight();
  renderGraphFindings();
}
function updateGraphActiveHighlight() {
  const svg = $('smGraphSvg');
  svg.querySelectorAll('.smNode').forEach((el) => el.classList.remove('active'));
  if (!graphActiveNames || !graphActiveNames.length) return;
  svg.querySelectorAll('.smNode').forEach((el) => {
    if (el.dataset.name && graphActiveNames.indexOf(el.dataset.name) !== -1) el.classList.add('active');
  });
}
function updateGraphSelectionHighlight() {
  const svg = $('smGraphSvg');
  svg.querySelectorAll('.smNode').forEach((el) => el.classList.remove('selected'));
  svg.querySelectorAll('.smEdge').forEach((el) => el.classList.remove('selected'));
  if (!graphSel) return;
  if (graphSel.kind === 'state') {
    svg.querySelectorAll('.smNode').forEach((el) => {
      if (el.dataset.layer === graphSel.layerName && Number(el.dataset.stateId) === graphSel.id) el.classList.add('selected');
    });
  } else if (graphSel.kind === 'transition') {
    svg.querySelectorAll('.smEdge').forEach((el) => {
      if (el.dataset.layer === graphSel.layerName && Number(el.dataset.trIndex) === graphSel.tr.objectIndex) el.classList.add('selected');
    });
  }
}
function selectGraphState(smName, layer, s) {
  graphSel = { kind: 'state', layerName: layer.name, id: s.id, s: s };
  updateGraphSelectionHighlight();
  renderGraphDetails();
}
function selectGraphTransition(smName, layer, tr) {
  graphSel = { kind: 'transition', layerName: layer.name, tr: tr };
  updateGraphSelectionHighlight();
  renderGraphDetails();
}
function renderGraphDetails() {
  const box = $('graphDetails');
  if (!box) return;
  box.textContent = '';
  if (!graphSel) {
    const h = document.createElement('div'); h.className = 'hint'; h.textContent = t('graphNoSel');
    box.appendChild(h);
    return;
  }
  if (graphSel.kind === 'state') {
    const s = graphSel.s;
    const title = document.createElement('div'); title.className = 'gdTitle'; title.textContent = s.name + ' (' + s.kind + ')';
    box.appendChild(title);
    if (s.unreachable) {
      const w = document.createElement('div'); w.className = 'findRow err'; w.textContent = t('graphUnreachable');
      box.appendChild(w);
    }
  } else {
    const tr = graphSel.tr;
    const title = document.createElement('div'); title.className = 'gdTitle'; title.textContent = t('graphTransition');
    box.appendChild(title);
    const row = (label, val) => {
      const r = document.createElement('div'); r.className = 'gdRow';
      const l = document.createElement('span'); l.textContent = label;
      const v = document.createElement('span'); v.textContent = val;
      r.appendChild(l); r.appendChild(v);
      box.appendChild(r);
    };
    row(t('graphDuration'), tr.duration + 'ms');
    row(t('graphExitTime'), tr.hasExitTime ? tr.exitTime + 'ms' : '-');
    if (tr.selfLoopRisk) {
      const w = document.createElement('div'); w.className = 'findRow warn'; w.textContent = t('graphSelfLoopRisk');
      box.appendChild(w);
    }
    if (!tr.conditions.length) {
      const c = document.createElement('div'); c.className = 'hint'; c.textContent = t('graphNoCondition');
      box.appendChild(c);
    } else {
      for (const c of tr.conditions) {
        const cd = document.createElement('div'); cd.className = 'gdCond';
        cd.textContent = c.inputName + ' ' + c.opLabel + (c.value != null ? ' ' + c.value : '') + '  [' + c.inputType + ']';
        box.appendChild(cd);
      }
    }
  }
}
// 静的診断の結果は、公式の「Problems」と同じ最下段のドックに出す。
// 行をクリックすると SM グラフ側の該当ノード/遷移が選択される。
function renderGraphFindings() {
  const box = $('problems');
  if (!box) return;
  box.textContent = '';
  const addRow = (sev, label, where, onClick) => {
    const row = document.createElement('div'); row.className = 'probRow ' + sev;
    const s = document.createElement('span'); s.className = 'probSev';
    s.textContent = sev === 'err' ? 'error' : 'warn';
    const m = document.createElement('span'); m.textContent = label;
    const w = document.createElement('span'); w.className = 'probWhere'; w.textContent = where;
    row.append(s, m, w);
    row.onclick = onClick;
    box.appendChild(row);
  };
  let n = 0;
  const sm = currentSmEntry().sm;
  if (sm) {
    for (const layer of sm.layers) {
      for (const s of layer.states) {
        if (s.unreachable) { n++; addRow('err', t('graphUnreachable') + ': ' + s.name, sm.name + ' / ' + layer.name, () => { showStagePane('graph'); selectGraphState(sm.name, layer, s); }); }
      }
      for (const tr of layer.transitions) {
        if (tr.selfLoopRisk) {
          n++;
          const srcState = layer.states.find((s) => s.id === tr.source);
          addRow('warn', t('graphSelfLoopRisk') + ': ' + (srcState ? srcState.name : tr.source), sm.name + ' / ' + layer.name, () => { showStagePane('graph'); selectGraphTransition(sm.name, layer, tr); });
        }
      }
    }
  }
  if (!n) { const h = document.createElement('span'); h.className = 'hint'; h.textContent = t('probNone'); box.appendChild(h); }
  const cnt = $('probCount');
  if (cnt) { cnt.textContent = n ? String(n) : ''; cnt.classList.toggle('bad', n > 0); }
}
$('graphResetLayout').onclick = () => {
  const sm = currentSmEntry().sm;
  if (!sm) return;
  const prefix = 'rive-mcp-graph-pos:' + rivName + ':' + ($('artboardSel').value || '') + ':' + sm.name + ':';
  const toRemove = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.indexOf(prefix) === 0) toRemove.push(k);
  }
  toRemove.forEach((k) => localStorage.removeItem(k));
  graphSel = null;
  renderSmGraph();
  renderGraphDetails();
};

// ---- シェル: モード / ステージタブ / 左アコーディオン / 下部ドック ------------------
// 公式 Rive エディタの操作モデルに合わせる:
//   ・Design / Animate のモードで「キーを打てるか」が決まる（キーはAnimateにしか存在しない）
//   ・左パネルは階層が主役で、Data/Assets/Animations/Agent は下から生えるアコーディオン
//   ・Console / Problems / Changes は最下段のステータスバーから開く
let editMode = localStorage.getItem('rivestudio.mode') || 'design';

function applyEditMode() {
  const anim = editMode === 'animate';
  $('modeDesign').classList.toggle('on', !anim);
  $('modeAnimate').classList.toggle('on', anim);
  document.body.classList.toggle('animateMode', anim);
  // タイムラインは Animate モードでのみ現れる（公式と同じ）
  renderTimeline();
  renderInspector();
}
function setEditMode(m) {
  editMode = m;
  localStorage.setItem('rivestudio.mode', m);
  if (m === 'animate') openAcc('Animations');
  applyEditMode();
}
$('modeDesign').onclick = () => setEditMode('design');
$('modeAnimate').onclick = () => setEditMode('animate');

function showStagePane(which) {
  $('stTabStage').classList.toggle('on', which === 'stage');
  $('stTabGraph').classList.toggle('on', which === 'graph');
  $('graphTools').classList.toggle('show', which === 'graph');
  graphMode = which === 'graph';
  $('smGraphSvg').style.display = graphMode ? 'block' : 'none';
  $('graphDetails').style.display = graphMode ? 'block' : 'none';
  $('inspector').style.display = graphMode ? 'none' : 'block';
  if (graphMode) renderSmGraph();
}
$('stTabStage').onclick = () => showStagePane('stage');
$('stTabGraph').onclick = () => showStagePane('graph');

// 階層パネルの見出し操作
// 見えている開閉可能ノードが全部閉じているなら開く、そうでなければ全部閉じる
$('hierCollapseBtn').onclick = () => {
  if (!treeKeys.length) { toast(t('treeNothingToCollapse')); return; } // 押しても無反応に見えるのを防ぐ
  const allClosed = treeKeys.every((k) => collapsedTree.has(k));
  if (allClosed) treeExpandAll(); else treeCollapseAll();
};
$('hierCollapseBtn').oncontextmenu = (e) => { e.preventDefault(); openTreeMenu(e, null); };
$('hierSearchBtn').onclick = () => {
  const w = $('hierSearchWrap');
  const show = !w.classList.contains('show');
  w.classList.toggle('show', show);
  if (show) $('hierSearch').focus();
  else { $('hierSearch').value = ''; treeQuery = ''; buildTree(); }
};
$('hierSearch').oninput = () => { treeQuery = $('hierSearch').value; buildTree(); };
$('hierSearch').onkeydown = (e) => { if (e.key === 'Escape') $('hierSearchBtn').onclick(); };

function openAcc(name) {
  document.querySelectorAll('#leftAcc .accItem').forEach((it) => {
    const head = it.querySelector('.accHead');
    it.classList.toggle('open', head && head.dataset.acc === name);
  });
}
document.querySelectorAll('#leftAcc .accHead').forEach((h) => {
  h.onclick = () => {
    const item = h.parentElement;
    if (item.classList.contains('open')) item.classList.remove('open');
    else openAcc(h.dataset.acc);
  };
});

// 右ペインのタブ（Inspector / Agent）。AI を前面に出すため、起動時は Agent を表示する。
// オブジェクトを選んだときは Inspector へ自動で切り替える（selectScene / selectRiv）
function showRightTab(name) {
  const r = $('right');
  r.classList.toggle('tab-agent', name === 'agent');
  r.classList.toggle('tab-inspector', name === 'inspector');
  r.classList.toggle('tab-verify', name === 'verify');
  r.classList.toggle('tab-contract', name === 'contract');
  $('rtAgent').classList.toggle('on', name === 'agent');
  $('rtInspector').classList.toggle('on', name === 'inspector');
  $('rtVerify').classList.toggle('on', name === 'verify');
  $('rtContract').classList.toggle('on', name === 'contract');
}
$('rtInspector').onclick = () => showRightTab('inspector');
$('rtAgent').onclick = () => showRightTab('agent');
$('rtVerify').onclick = () => showRightTab('verify');
$('rtContract').onclick = () => showRightTab('contract');

// 検証パネル: 開いている .riv に対して riv_verify を実行し、到達状態・
// 検出結果・代表フレームを表示する。結果はその場で切り替わり、
// 選択パネルは残らない（タブ表示のみ）。
let verifyRunning = false;
$('verifyRun').onclick = async () => {
  if (verifyRunning) return;
  verifyRunning = true;
  const sum = $('verifySummary'), body = $('verifyBody');
  sum.textContent = t('verifyRunning'); sum.className = 'vSummary'; body.innerHTML = '';
  try {
    const res = await fetch('/api/verify', { method: 'POST' });
    const rep = await res.json();
    if (!res.ok) throw new Error(rep.error || res.status);
    sum.textContent = (rep.pass ? 'PASS' : 'FAIL') + ' · ' + rep.summary.errors + ' errors · ' + rep.summary.warnings + ' warnings';
    sum.className = 'vSummary ' + (rep.pass ? 'vPass' : 'vFail');
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    let html = '<div class="hint">' + esc(t('verifyStates')) + ': ' +
      (rep.dynamic.observedStates.length ? esc(rep.dynamic.observedStates.join(', ')) : '-') +
      ' (' + esc(rep.dynamic.status) + ')</div>';
    for (const f of rep.findings) {
      html += '<div class="vFinding"><b>' + esc(f.severity) + '</b> ' + esc(f.rule) + '<br>' + esc(f.message) + '</div>';
    }
    const frames = rep.dynamic.results.filter((r) => r.frameFile);
    if (frames.length) {
      html += '<div class="vFrames">' + frames.map((r) =>
        '<figure><img alt="" src="/api/verify/frame?name=' + encodeURIComponent(r.frameFile) + '">' +
        '<figcaption>' + esc(r.observedStates.join(', ') || ('case ' + r.caseId)) + '</figcaption></figure>').join('') + '</div>';
    }
    body.innerHTML = html;
  } catch (e) {
    sum.textContent = 'FAIL'; sum.className = 'vSummary vFail';
    body.innerHTML = '<div class="vFinding">' + String(e && e.message || e) + '</div>';
  } finally { verifyRunning = false; }
};

// 契約パネル: 開いている .riv の ViewModel / input 定義から型付き契約を表示する
$('contractRun').onclick = async () => {
  const sum = $('contractSummary'), body = $('contractBody');
  sum.textContent = t('contractRunning'); body.innerHTML = '';
  try {
    const res = await fetch('/api/contract');
    const rep = await res.json();
    if (!res.ok) throw new Error(rep.error || res.status);
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    sum.textContent = rep.contract.viewModels.length + ' ViewModels · ' +
      rep.contract.artboards.reduce((n, a) => n + a.stateMachines.reduce((m, s) => m + s.inputs.length, 0), 0) + ' inputs';
    body.innerHTML = ['typescript', 'swift', 'kotlin', 'dart'].map((l) =>
      '<div class="hint">' + l + '</div><pre>' + esc(rep[l]) + '</pre>').join('');
  } catch (e) {
    sum.textContent = 'FAIL';
    body.innerHTML = '<div class="vFinding">' + String(e && e.message || e) + '</div>';
  }
};

let dockOpen = null;
function showDock(name) {
  dockOpen = dockOpen === name ? null : name;
  $('dock').classList.toggle('open', !!dockOpen);
  document.querySelectorAll('.dockPane').forEach((p) => p.classList.toggle('on', p.id === 'dock' + dockOpen));
  document.querySelectorAll('.sbTab').forEach((t) => t.classList.toggle('on', t.dataset.dock === dockOpen));
}
document.querySelectorAll('.sbTab').forEach((t) => { t.onclick = () => showDock(t.dataset.dock); });
// ドックの高さをドラッグで変える
$('dockGutter').addEventListener('mousedown', (e) => {
  if (!dockOpen) return;
  e.preventDefault();
  const startY = e.clientY, startH = $('dock').offsetHeight;
  const move = (ev) => { $('dock').style.height = Math.max(80, Math.min(520, startH + (startY - ev.clientY))) + 'px'; };
  const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
  window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
});
$('artboardSel').onchange = () => switchArtboard($('artboardSel').value);
$('smSel').onchange = () => { mode = 'sm'; const v = $('smSel').value; boot($('artboardSel').value, v && v !== '-' ? v : undefined); };
$('playAnim').onclick = () => {
  mode = 'anim';
  scrubAnim = $('animSel').value;
  boot($('artboardSel').value, null, scrubAnim);
  $('scrub').disabled = false;
  renderTimeline();
};
$('backSM').onclick = () => { mode = 'sm'; $('scrub').disabled = true; const v = $('smSel').value; boot($('artboardSel').value, v && v !== '-' ? v : undefined); renderTimeline(); };
$('scrub').oninput = () => {
  if (!r || mode !== 'anim') return;
  animCurT = Number($('scrub').value) * scrubDur;
  seekTo(animCurT);
};
$('pauseBtn').onclick = () => {
  if (!r) return;
  paused = !paused;
  if (mode === 'anim') {
    if (paused) stopAnimLoop(); else startAnimLoopIfNeeded();
  } else {
    try { paused ? r.pause() : r.play(); } catch {}
  }
  $('pauseBtn').textContent = paused ? '▶' : '⏸';
  log(paused ? t('paused') : t('resumed'));
  renderBoneOverlay();
  ensureBoneTick();
};
$('speedSel').onchange = () => { playSpeed = Number($('speedSel').value); };
const syncZoomLabel = () => { $('zoomLabel').textContent = Math.round(parseFloat($('zoom').value) * 100) + '%'; };
$('zoom').oninput = () => { cv.style.transform = 'scale(' + $('zoom').value + ')'; syncZoomLabel(); drawSelBox(); };
$('zoomReset').onclick = () => { $('zoom').value = 1; cv.style.transform = ''; syncZoomLabel(); drawSelBox(); };
$('snap').onclick = () => {
  const a = document.createElement('a');
  a.download = rivName + '.png';
  a.href = cv.toDataURL('image/png');
  a.click();
};

// ---- エクスポート（APNG / GIF / WebM。対象=選択中アニメ、未選択なら先頭。30fps・1ループ） ----
let progToast = null;
function showProgress(msg) {
  if (!progToast) {
    progToast = document.createElement('div');
    progToast.className = 'toast';
    document.getElementById('toasts').appendChild(progToast);
  }
  progToast.textContent = msg;
}
function hideProgress() { if (progToast) { progToast.remove(); progToast = null; } }
function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.download = name;
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function b64FromBytes(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
const raf2 = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
function waitReady(timeout = 6000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const iv = setInterval(() => {
      if ($('status').textContent === 'ready' || Date.now() - t0 > timeout) { clearInterval(iv); resolve(); }
    }, 60);
  });
}
// アニメ単体再生モードに切替（未選択時は先頭アニメ）。復帰情報を返す
async function ensureAnimMode() {
  if (mode === 'anim' && scrubAnim) return { restore: null };
  const anims = (abSpec()?.animations ?? []);
  if (!anims.length) return { error: true };
  const restore = { mode, smName: $('smSel').value };
  mode = 'anim';
  scrubAnim = anims[0].name;
  boot($('artboardSel').value, null, scrubAnim);
  $('scrub').disabled = false;
  renderTimeline();
  await waitReady();
  return { restore };
}
function restoreAfterExport(st) {
  if (st && st.restore) {
    mode = st.restore.mode;
    $('scrub').disabled = true;
    boot($('artboardSel').value, st.restore.smName && st.restore.smName !== '-' ? st.restore.smName : undefined);
    renderTimeline();
  }
}
// 0..duration を等間隔にシークしてフレームを収集（wantRgba: GIF用 raw RGBA / それ以外は PNG bytes）
async function captureFrames(wantRgba) {
  const st = await ensureAnimMode();
  if (st.error) { toast(t('expNoAnim'), 'err'); return null; }
  const wasPaused = paused;
  paused = true; stopAnimLoop();
  const prevT = animCurT;
  const N = Math.max(2, Math.min(300, Math.round(scrubDur * 30)));
  const scale = wantRgba ? Math.min(1, 480 / (cv.width || 480)) : 1;
  const ow = Math.max(2, Math.round(cv.width * scale));
  const oh = Math.max(2, Math.round(cv.height * scale));
  const oc = document.createElement('canvas'); oc.width = ow; oc.height = oh;
  const octx = oc.getContext('2d', { willReadFrequently: true });
  // GIFは透過を持てないため背景色を合成（シーンの backgroundColor を優先）
  const bg = (sceneSpec && ((abSpec() || {}).backgroundColor || sceneSpec.backgroundColor)) || '#141419';
  const frames = [];
  for (let i = 0; i < N; i++) {
    seekTo((i / N) * scrubDur);
    await raf2();
    octx.fillStyle = bg; octx.fillRect(0, 0, ow, oh);
    octx.drawImage(cv, 0, 0, ow, oh);
    if (wantRgba) {
      frames.push(new Uint8Array(octx.getImageData(0, 0, ow, oh).data.buffer));
    } else {
      const blob = await new Promise((res) => oc.toBlob(res, 'image/png'));
      frames.push(new Uint8Array(await blob.arrayBuffer()));
    }
    showProgress(t('expProg') + (i + 1) + '/' + N);
  }
  paused = wasPaused;
  animCurT = prevT;
  if (!st.restore && !paused) startAnimLoopIfNeeded();
  return { frames, width: ow, height: oh, delayMs: Math.max(10, Math.round(scrubDur * 1000 / N)), state: st };
}
async function exportEncoded(path, payloadOf, ext) {
  let cap = null;
  try {
    cap = await captureFrames(path === '/export/gif');
    if (!cap) return;
    const res = await fetch(path, { method: 'POST', body: JSON.stringify(payloadOf(cap)) });
    if (!res.ok) throw new Error((await res.text()).slice(0, 200));
    saveBlob(await res.blob(), rivName + ext);
    toast(t('expDone'));
  } catch (e) {
    toast(t('expFail') + (e && e.message ? e.message : e), 'err');
  } finally {
    hideProgress();
    if (cap) restoreAfterExport(cap.state);
  }
}
$('expApng').onclick = () => exportEncoded('/export/apng',
  (cap) => ({ frames: cap.frames.map(b64FromBytes), delayMs: cap.delayMs, loops: 0 }), '.apng');
$('expGif').onclick = () => exportEncoded('/export/gif',
  (cap) => ({ frames: cap.frames.map(b64FromBytes), width: cap.width, height: cap.height, delayMs: cap.delayMs }), '.gif');
$('expWebm').onclick = async () => {
  const st = await ensureAnimMode();
  if (st.error) { toast(t('expNoAnim'), 'err'); return; }
  const prevPaused = paused, prevSpeed = playSpeed, prevT = animCurT;
  try {
    // リアルタイム録画: 1x でアニメ1ループ分
    playSpeed = 1; paused = false;
    animCurT = 0; seekTo(0);
    stopAnimLoop(); startAnimLoopIfNeeded();
    const stream = cv.captureStream(30);
    let mt = 'video/webm;codecs=vp9';
    if (!MediaRecorder.isTypeSupported(mt)) mt = 'video/webm;codecs=vp8';
    if (!MediaRecorder.isTypeSupported(mt)) mt = 'video/webm';
    const rec = new MediaRecorder(stream, { mimeType: mt, videoBitsPerSecond: 6000000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    rec.start(200);
    showProgress(t('expProg') + 'WebM');
    await new Promise((res) => setTimeout(res, Math.max(400, scrubDur * 1000)));
    rec.stop();
    await stopped;
    saveBlob(new Blob(chunks, { type: 'video/webm' }), rivName + '.webm');
    toast(t('expDone'));
  } catch (e) {
    toast(t('expFail') + (e && e.message ? e.message : e), 'err');
  } finally {
    hideProgress();
    playSpeed = prevSpeed; paused = prevPaused; animCurT = prevT;
    if (paused) stopAnimLoop();
    restoreAfterExport(st);
  }
};
$('logClear').onclick = () => { logEl.textContent = ''; };
$('fmt').onclick = () => {
  try { $('scene').value = JSON.stringify(JSON.parse($('scene').value), null, 2); }
  catch (e) { log(t('jsonError') + e.message, 'error'); toast(t('jsonError') + e.message, 'err'); }
};
$('apply').onclick = async () => {
  try { sceneSpec = JSON.parse($('scene').value); } catch (e) { log(t('jsonError') + e.message, 'error'); toast(t('jsonError') + e.message, 'err'); return; }
  sel = null; renderInspector();
  $('status').textContent = 'building…';
  const res = await (await fetch('/rebuild', { method: 'POST', body: JSON.stringify(sceneSpec) })).json();
  if (res.ok) {
    log(t('rebuildOk') + ' (' + res.bytes + ' bytes)' + (res.warnings?.length ? t('warn') + res.warnings.join('; ') : ''));
    toast(t('rebuildOk'));
    $('dirtyBadge').style.display = 'none';
  }
  else { log(t('rebuildNg') + res.error, 'error'); toast(t('rebuildNg') + res.error, 'err'); $('status').textContent = 'error'; }
};

// ---- AIへの指示（現在の選択/時刻/アートボードを自動添付） --------------------------------
function buildAiContext() {
  let selection = null;
  if (sel) {
    if (sel.src === 'scene') selection = sel.obj.id ?? sel.obj.name ?? sel.kind;
    else if (sel.src === 'riv') selection = sel.node.name ?? sel.node.type;
  }
  return {
    selection,
    artboard: ($('artboardSel').value || null),
    animation: mode === 'anim' ? scrubAnim : null,
    timeSec: mode === 'anim' ? Math.round(curTimeSec * 1000) / 1000 : null,
  };
}
let aiAttachContext = localStorage.getItem('rive-mcp-ai-attach-ctx') !== '0';
function updateAiContextChip() {
  const chip = $('aiCtxChip');
  const check = $('aiCtxCheck');
  if (!chip || !check) return;
  check.checked = aiAttachContext;
  const ctx = buildAiContext();
  const parts = [];
  if (ctx.selection) parts.push(t('ctxSelPrefix') + ctx.selection);
  if (ctx.artboard) parts.push(ctx.artboard);
  if (ctx.animation) parts.push(ctx.animation + (ctx.timeSec != null ? ' @' + ctx.timeSec.toFixed(2) + 's' : ''));
  chip.textContent = parts.length ? parts.join(' · ') : t('ctxNone');
  chip.style.opacity = aiAttachContext ? '1' : '.45';
}
$('aiCtxCheck').onchange = () => {
  aiAttachContext = $('aiCtxCheck').checked;
  localStorage.setItem('rive-mcp-ai-attach-ctx', aiAttachContext ? '1' : '0');
  updateAiContextChip();
};
updateAiContextChip();

let agentConnected = false;
let agentConfigured = false;
const agentDefaults = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com',
  ollama: 'http://127.0.0.1:11434',
};

function agentFieldVisibility() {
  $('agentDirectFields').hidden = !$('agentDirect').checked;
  if (!$('agentDirect').checked) {
    $('aiState').textContent = '';
  }
}

async function agentDisconnect() {
  agentConnected = false;
  agentConfigured = false;
  $('agentKey').value = '';
  $('agentUsage').textContent = '';
  try {
    await fetch('/agent/config', {
      method: 'POST',
      body: JSON.stringify({ enabled: false }),
    });
  } catch {
    $('aiState').textContent = t('agentRequestFailed');
  }
}

$('agentProvider').onchange = () => {
  $('agentEndpoint').value = agentDefaults[$('agentProvider').value];
  agentConnected = false;
  agentConfigured = false;
};

$('agentDirect').onchange = async () => {
  if (!$('agentDirect').checked) await agentDisconnect();
  agentFieldVisibility();
};

for (const id of ['agentEndpoint', 'agentModel', 'agentKey']) {
  $(id).addEventListener('input', () => {
    agentConnected = false;
  });
}

$('agentConnect').onclick = async () => {
  const provider = $('agentProvider').value;
  const endpoint = $('agentEndpoint').value.trim();
  const model = $('agentModel').value.trim();
  const apiKey = $('agentKey').value;

  let url;
  try {
    url = new URL(endpoint);
    if (!['https:', 'http:'].includes(url.protocol) ||
        url.username || url.password || url.search || url.hash) {
      throw new Error();
    }
  } catch {
    $('aiState').textContent = t('agentInvalidEndpoint');
    return;
  }

  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const insecure = url.protocol === 'http:' && !local;
  const disclosure = t('agentConfirmDestination') + '\\n' +
    url.origin + url.pathname + '\\n' +
    (insecure ? t('agentHttpWarning') + '\\n' : '') +
    t('agentConfirmData');

  if (!confirm(disclosure)) return;
  try {
    const response = await fetch('/agent/config', {
      method: 'POST',
      body: JSON.stringify({
        enabled: true,
        provider,
        endpoint,
        model,
        apiKey,
        allowInsecureHttp: insecure,
      }),
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.error);
    agentConnected = true;
    agentConfigured = true;
    $('agentKey').value = '';
    $('aiState').textContent = t('agentConnected');
  } catch {
    agentConnected = false;
    $('aiState').textContent = t('agentRequestFailed');
  }
};

$('agentEndpoint').value = agentDefaults.openai;
agentFieldVisibility();

$('aiSend').onclick = async () => {
  const text = $('aiText').value.trim();
  if (!text) return;
  if ($('agentDirect').checked) {
    if (!agentConnected) {
      $('aiState').textContent = t('agentNotConnected');
      return;
    }
    $('aiSend').disabled = true;
    try {
      const response = await fetch('/agent/ask', {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      const result = await response.json();
      if (!result.ok) throw new Error(result.error);
      $('aiText').value = '';
      $('agentUsage').textContent = t('agentUsage') + ': ' +
        result.usage.inputTokens + ' / ' + result.usage.outputTokens +
        (result.usage.estimated ? ' ' + t('agentEstimated') : '');
      await loadChat();
    } catch (error) {
      $('aiState').textContent = t('agentRequestFailed');
    } finally {
      $('aiSend').disabled = false;
    }
    return;
  }
  const payload = { text };
  if (aiAttachContext) payload.context = buildAiContext();
  const res = await (await fetch('/notes', { method: 'POST', body: JSON.stringify(payload) })).json();
  if (res.ok) {
    $('aiText').value = '';
    updateNotesBadge(res.pending);
    $('aiState').textContent = t('notesSent') + ' (' + res.pending + ')';
    toast(t('notesSent'));
    guideStep(3);
    loadChat();
  }
};
// Ctrl+Enter で送信（チャットの慣習に合わせる。Enter単独は改行）
$('aiText').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('aiSend').onclick(); }
});

// ---- Agent パネル: 会話の描画 ------------------------------------------------------
// 以前は「送って終わり」の投稿箱だった。AI 側が riv_studio_notes(reply) で結果を返すと
// assistant 発言として積まれ、ここに吹き出しとして出る。
let chatHistory = [];
async function loadChat() {
  try {
    const res = await (await fetch('/chat')).json();
    chatHistory = res.chat || [];
    updateNotesBadge(res.pending || 0);
    renderChat();
  } catch { /* サーバー未応答時は前回の表示を残す */ }
}
function renderChat() {
  const box = $('chatLog');
  if (!box) return;
  box.textContent = '';
  if (!chatHistory.length) {
    const h = document.createElement('div'); h.className = 'hint'; h.textContent = t('chatEmpty');
    box.appendChild(h);
    return;
  }
  for (const m of chatHistory) {
    if (m.role === 'system') {
      const s = document.createElement('div'); s.className = 'chatSys';
      s.textContent = m.text === 'notes-taken' ? t('chatTaken') : m.text;
      box.appendChild(s);
      continue;
    }
    const row = document.createElement('div'); row.className = 'chatMsg ' + m.role;
    const who = document.createElement('div'); who.className = 'chatWho';
    who.textContent = m.role === 'user' ? t('chatYou') : t('chatAI');
    const time = document.createElement('span'); time.className = 'chatTime';
    time.textContent = new Date(m.time).toLocaleTimeString();
    who.appendChild(time);
    const body = document.createElement('div'); body.className = 'chatBody'; body.textContent = m.text;
    row.append(who, body);
    if (m.context) {
      const parts = [];
      if (m.context.selection) parts.push(t('ctxSelPrefix') + m.context.selection);
      if (m.context.artboard) parts.push(m.context.artboard);
      if (m.context.animation) {
        parts.push(m.context.animation + (m.context.timeSec != null ? ' @' + Number(m.context.timeSec).toFixed(2) + 's' : ''));
      }
      if (parts.length) {
        const c = document.createElement('div'); c.className = 'chatCtx'; c.textContent = parts.join(' · ');
        row.appendChild(c);
      }
    }
    box.appendChild(row);
  }
  box.scrollTop = box.scrollHeight;
}
loadChat();

// ---- アセット差し替え（画像ドラッグ&ドロップ） ---------------------------------------
// ステージに画像ファイルをドロップ → 埋め込み画像アセット一覧を取得 → 1件なら即差し替え、
// 複数あればモーダルで選ばせる。バイナリの無損失差し替え自体はサーバー側 rivAssets.replaceAssetBytes。
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
}
async function replaceAssetWithFile(index, file) {
  try {
    const dataBase64 = await fileToBase64(file);
    const res = await (await fetch('/api/replace-asset', { method: 'POST', body: JSON.stringify({ index, dataBase64 }) })).json();
    if (res.ok) { log(t('assetReplaced')); toast(t('assetReplaced')); }
    else { log(t('assetReplaceFail') + res.error, 'error'); toast(t('assetReplaceFail') + res.error, 'err'); }
  } catch (e) {
    log(t('assetReplaceFail') + e, 'error'); toast(t('assetReplaceFail') + e, 'err');
  }
}
function closeAssetPick() { $('assetPickWrap').classList.remove('open'); $('assetPickGrid').textContent = ''; }
function openAssetPick(assets, file) {
  const grid = $('assetPickGrid');
  grid.textContent = '';
  for (const a of assets) {
    const item = document.createElement('div'); item.className = 'assetPickItem';
    const img = document.createElement('img'); img.src = 'data:image/' + (a.ext === 'jpg' ? 'jpeg' : a.ext) + ';base64,' + a.dataBase64;
    const nm = document.createElement('div'); nm.className = 'apName'; nm.textContent = a.name;
    item.appendChild(img); item.appendChild(nm);
    item.onclick = () => { closeAssetPick(); replaceAssetWithFile(a.index, file); };
    grid.appendChild(item);
  }
  $('assetPickWrap').classList.add('open');
}
$('assetPickCancel').onclick = closeAssetPick;
$('assetPickWrap').onclick = (e) => { if (e.target.id === 'assetPickWrap') closeAssetPick(); };
async function handleAssetDrop(file) {
  let assets = [];
  try { assets = (await (await fetch('/api/assets')).json()).assets ?? []; } catch { /* treated as empty below */ }
  if (!assets.length) { toast(t('dropNoAssets'), 'err'); return; }
  if (assets.length === 1) { replaceAssetWithFile(assets[0].index, file); return; }
  openAssetPick(assets, file);
}
(() => {
  const stage = $('stage'), overlay = $('dropOverlay');
  let dragDepth = 0;
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  stage.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    overlay.classList.add('show');
  });
  stage.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  stage.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (dragDepth === 0) overlay.classList.remove('show'); });
  stage.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    overlay.classList.remove('show');
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file || !/^image\\/(png|jpeg|webp)$/.test(file.type)) { toast(t('dropNoAssets'), 'err'); return; }
    handleAssetDrop(file);
  });
})();

// ---- スナップショット履歴（undoとは別枠。名前付きで.riv全体を保存/復元/削除） ------------------
// サーバー側はセッション用の一時ディレクトリにコピーを持つ（/api/snapshots系）。
// 復元・削除は行内インライン確認（ブラウザ標準confirmは使わない）。
let snapConfirmId = null; // 確認モード中の対象snapshot id（'restore:'/'delete:' + id）
async function loadSnapshots() {
  try {
    const res = await (await fetch('/api/snapshots')).json();
    renderSnapshots(res.snapshots ?? []);
  } catch { renderSnapshots([]); }
}
function renderSnapshots(list) {
  const box = $('snapList');
  box.textContent = '';
  if (!list.length) {
    const h = document.createElement('span'); h.className = 'hint'; h.textContent = t('snapNone');
    box.appendChild(h);
    return;
  }
  for (const s of list) {
    const row = document.createElement('div'); row.className = 'snapRow';
    if (snapConfirmId === 'restore:' + s.id || snapConfirmId === 'delete:' + s.id) {
      const isDelete = snapConfirmId === 'delete:' + s.id;
      row.classList.add('confirming');
      const msg = document.createElement('span'); msg.className = 'snapConfirmText';
      msg.textContent = isDelete ? t('snapDeleteConfirm') : t('snapRestoreConfirm');
      const yes = document.createElement('button'); yes.className = 'mini danger'; yes.textContent = t('snapConfirmYes');
      yes.onclick = () => (isDelete ? doDeleteSnapshot(s.id) : doRestoreSnapshot(s.id));
      const no = document.createElement('button'); no.className = 'mini'; no.textContent = t('snapConfirmNo');
      no.onclick = () => { snapConfirmId = null; loadSnapshots(); };
      row.appendChild(msg); row.appendChild(yes); row.appendChild(no);
    } else {
      const info = document.createElement('div'); info.className = 'snapInfo';
      const nm = document.createElement('div'); nm.className = 'snapName'; nm.textContent = s.name;
      const tm = document.createElement('div'); tm.className = 'snapTime'; tm.textContent = new Date(s.time).toLocaleString();
      info.appendChild(nm); info.appendChild(tm);
      const restoreBtn = document.createElement('button'); restoreBtn.className = 'mini'; restoreBtn.textContent = t('snapRestoreBtn');
      restoreBtn.onclick = () => { snapConfirmId = 'restore:' + s.id; renderSnapshots(list); };
      const delBtn = document.createElement('button'); delBtn.className = 'mini danger'; delBtn.textContent = t('snapDeleteBtn');
      delBtn.onclick = () => { snapConfirmId = 'delete:' + s.id; renderSnapshots(list); };
      row.appendChild(info); row.appendChild(restoreBtn); row.appendChild(delBtn);
    }
    box.appendChild(row);
  }
}
async function doRestoreSnapshot(id) {
  snapConfirmId = null;
  try {
    const res = await (await fetch('/api/snapshots/restore', { method: 'POST', body: JSON.stringify({ id }) })).json();
    if (res.ok) { log(t('snapRestored')); toast(t('snapRestored')); } // ファイル書き換え→SSE 'reload' が自動でプレビューを更新
    else { log(t('snapFail') + res.error, 'error'); toast(t('snapFail') + res.error, 'err'); }
  } catch (e) { log(t('snapFail') + e, 'error'); toast(t('snapFail') + e, 'err'); }
  loadSnapshots();
}
async function doDeleteSnapshot(id) {
  snapConfirmId = null;
  try {
    const res = await (await fetch('/api/snapshots/delete', { method: 'POST', body: JSON.stringify({ id }) })).json();
    if (res.ok) { log(t('snapDeleted')); toast(t('snapDeleted')); renderSnapshots(res.snapshots ?? []); return; }
    log(t('snapFail') + res.error, 'error'); toast(t('snapFail') + res.error, 'err');
  } catch (e) { log(t('snapFail') + e, 'error'); toast(t('snapFail') + e, 'err'); }
  loadSnapshots();
}
$('snapSave').onclick = async () => {
  try {
    const name = $('snapName').value;
    const res = await (await fetch('/api/snapshots', { method: 'POST', body: JSON.stringify({ name }) })).json();
    if (res.ok) { $('snapName').value = ''; log(t('snapSaved')); toast(t('snapSaved')); renderSnapshots(res.snapshots ?? []); return; }
    log(t('snapFail') + res.error, 'error'); toast(t('snapFail') + res.error, 'err');
  } catch (e) { log(t('snapFail') + e, 'error'); toast(t('snapFail') + e, 'err'); }
};
loadSnapshots();

// ---- ガイド / ヘルプ ---------------------------------------------------------------
if (localStorage.getItem('rive-mcp-guide-done')) $('guide').style.display = 'none';
$('guideClose').onclick = () => { $('guide').style.display = 'none'; localStorage.setItem('rive-mcp-guide-done', '1'); };
$('helpBtn').onclick = () => $('helpWrap').classList.add('open');
$('helpClose').onclick = () => $('helpWrap').classList.remove('open');
$('helpWrap').onclick = (e) => { if (e.target.id === 'helpWrap') $('helpWrap').classList.remove('open'); };

// ---- SSE -----------------------------------------------------------------------
const sse = new EventSource('/events');
// 選択中キーフレーム群をid的に記述（再読込でtr/kオブジェクトは作り直されるため、frame+対象で照合し直す）。
// 移動/ペースト/タイムスケール確定直後に呼ばれた場合、multiSel の k.frame はすでに確定後の値を
// ローカルに保持しているため、ここで捕捉するidはサーバーへ書き込んだ新しい位置と一致する
function captureMultiSelIds() {
  return multiSel.map((s) => (s.riv
    ? { riv: true, target: s.tr.targetName ?? s.tr.targetType, property: s.tr.propertyName, frame: s.k.frame }
    : { riv: false, target: s.tr.target, property: s.tr.property, frame: s.k.frame }));
}
function restoreMultiSelIds(ids) {
  const found = [];
  for (const w of ids || []) {
    if (!w.riv && sceneSpec) {
      const ab = abSpec();
      let hit = null;
      outer: for (const anim of ab.animations ?? []) {
        for (const tr of anim.tracks ?? []) {
          if (tr.target !== w.target || tr.property !== w.property) continue;
          const k = (tr.keyframes ?? []).find((kk) => kk.frame === w.frame);
          if (k) { hit = { tr, k }; break outer; }
        }
      }
      if (hit) found.push(hit);
    } else if (w.riv && rivAnimData) {
      for (const tr of rivAnimData.tracks) {
        if ((tr.targetName ?? tr.targetType) !== w.target || tr.propertyName !== w.property) continue;
        const k = tr.keyframes.find((kk) => kk.frame === w.frame);
        if (k) { found.push({ riv: true, tr, k }); break; }
      }
    }
  }
  multiSel = found;
  keySel = found.length ? found[found.length - 1] : null;
}
sse.onmessage = (e) => {
  if (e.data === 'reload') {
    log(t('fileUpdated'));
    const wasSel = sel;
    const wasMultiSel = captureMultiSelIds();
    clearKeySel();
    const smv = $('smSel').value;
    const resume = captureResume();
    if (mode === 'sm') boot($('artboardSel').value, smv && smv !== '-' ? smv : undefined, undefined, resume);
    else boot($('artboardSel').value, null, scrubAnim, resume);
    loadState().then(async () => {
      // 選択を id で復元（specは再取得で別オブジェクトになる）
      if (wasSel) sel = (sceneSpec ? findSceneSel(wasSel) : findRivSel(wasSel));
      if (!sceneSpec && mode === 'anim' && scrubAnim) await loadRivAnim();
      restoreMultiSelIds(wasMultiSel);
      buildTree(); renderInspector(); drawSelBox(); renderTimeline();
      renderGraphFindings();
      if (graphMode) renderSmGraph();
    });
  } else if (e.data === 'notes-taken') {
    updateNotesBadge(0);
    $('aiState').textContent = t('notesTaken');
    loadChat();
    toast(t('notesTaken'));
  } else if (e.data === 'chat') {
    loadChat();
    if (!$('right').classList.contains('tab-agent')) toast(t('chatNew'));
  } else { $('status').textContent = 'ready'; }
};
sse.onopen = () => { $('connDot').classList.remove('off'); $('connDot').title = t('connT'); };
sse.onerror = () => { $('connDot').classList.add('off'); $('connDot').title = t('connOffT'); };

applyLang();
loadState().then(() => boot());
</script></body></html>`;
