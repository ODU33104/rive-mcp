// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// .riv の静的診断（壊れた/危険なファイルの検出）。riv_dump の上位互換。
// アートボードローカルindexの算出式（globalIndex - artboardのglobal index）は
// rivEdit.ts の delete 実装で検証済みのものと同一。
import { previewGaps } from "./featureSupport.js";
import { readRiv, isLayerStateType, type RivObject } from "./rivBinary.js";
import { readScene, objectLabel, blendDirectLoads, propName, type SceneArtboard } from "./rivScene.js";
import { eachLocalRef, isRefTarget, localPositions, parentLoops } from "./rivRefs.js";

export interface LintFinding {
  severity: "error" | "warning" | "info";
  rule: string;
  message: string;
  objectIndex?: number;
  /** 対象の名前（場面でつけた名前。無ければ型と番号） */
  target?: string;
}

export interface LintGroup {
  severity: LintFinding["severity"];
  rule: string;
  count: number;
  /** 代表の1件 */
  message: string;
  targets?: string[];
  objectIndex?: number;
}

const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };

/** 規則ごとにまとめる。エラー→警告→情報の順 */
export function groupFindings(findings: LintFinding[], maxTargets = 5): LintGroup[] {
  const groups = new Map<string, LintGroup & { seen: Set<string> }>();
  for (const f of findings) {
    const key = `${f.severity}:${f.rule}`;
    let g = groups.get(key);
    if (!g) {
      g = { severity: f.severity, rule: f.rule, count: 0, message: f.message, seen: new Set() };
      if (f.objectIndex !== undefined) g.objectIndex = f.objectIndex;
      groups.set(key, g);
    }
    g.count++;
    if (f.target) g.seen.add(f.target);
  }
  return [...groups.values()]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count)
    .map(({ seen, ...g }) => {
      if (seen.size > 1) {
        g.targets = [...seen].slice(0, maxTargets);
        if (seen.size > maxTargets) g.targets.push(`and ${seen.size - maxTargets} more`);
      }
      return g;
    });
}

const ASSET_WARN_BYTES = 500_000;
const ASSET_ERROR_BYTES = 3_000_000;

// interpolatorId / eventId は指す先の型まで調べるので eachLocalRef 側で扱う
const LOCAL_REF_PROPS = ["parentId", "objectId", "targetId", "boneId", "sourceId"];

export function lintRiv(bytes: Uint8Array): LintFinding[] {
  const dump = readRiv(bytes, { tolerant: true });
  const findings: LintFinding[] = [];
  const objects = dump.objects;

  if (dump.error) {
    findings.push({ severity: "error", rule: "parse-error", message: dump.error });
  }

  if (dump.strayZeros) {
    findings.push({ severity: "error", rule: "stray-bytes", message: `${dump.strayZeros} meaningless zero byte(s) between objects. The file was damaged while it was exported or copied` });
  }

  lintReferences(objects, findings);
  lintIndexes(objects, findings);
  lintNumbers(objects, findings);
  lintHugeAssets(objects, findings);
  lintStateMachinesAndKeyframes(objects, findings);
  const scene = readScene(objects);
  lintMotion(objects, findings, scene);
  lintBlendLoad(scene, findings);
  for (const gap of previewGaps(objects)) {
    findings.push({ severity: "warning", rule: "preview-unsupported", message: `This preview (Canvas) cannot draw this correctly: ${gap}. Check it with the Rive Renderer, for example the WebGL2 runtime` });
  }

  return findings;
}

// blendDirect は入力の値で毎コマ混ぜるので、対象グループの配下に頂点が多いと静止物でも組み直しになる
const HEAVY_BLEND_VERTICES = 1000;

function lintBlendLoad(scene: SceneArtboard[], findings: LintFinding[]) {
  for (const ab of scene) {
    for (const l of blendDirectLoads(ab)) {
      if (l.vertices < HEAVY_BLEND_VERTICES) continue;
      const names = l.targets.slice(0, 3).map((t) => `"${t.name}"(${t.vertices})`).join(", ");
      findings.push({
        severity: "warning",
        rule: "blend-heavy-target",
        message: `StateMachine "${l.stateMachine}": input "${l.input}" (blendDirect, animation "${l.animation}") moves ${l.vertices} vertices: ${names}. They are rebuilt every time the input changes, so take shapes that do not need to move out of the target group`,
        target: l.input,
      });
    }
  }
}

// ---- モーション品質リント --------------------------------------------------
// 根拠: MoVer(SIGGRAPH 2025)系の知見 — モーション原則は散文ガイドではなく
// 検証器として与えたときに品質が跳ねる。ここでは静的に検出できる代表則のみ。
const TRANSFORM_PROPS = new Set(["x", "y", "rotation", "scaleX", "scaleY", "width", "height"]);

interface MotionTrack {
  objectId: number;
  prop: string;
  keys: Array<{ frame: number; value: number; interp: number }>;
}
interface MotionAnim {
  artboard: number;
  name: string;
  fps: number;
  loop: number;
  tracks: MotionTrack[];
}

/**
 * linear の動きが機械的に見えるトラックか。見えるのは、キーの継ぎ目で速度が跳ぶとき。
 * 跳びを最大速度との比で測ると、直線の折り返しは 2、停止と発進は 1。等速は 0 で、
 * 曲線を刻んだキー（最適化で間引いたものを含む）は実例で 9 割以上の継ぎ目が 1 未満だった。
 * 一瞬の折り返しや出現位置への戻りは曲線の中にも混じるので、区間の半分以上が跳びに接するときだけとする。
 * キーが 3 個以下では曲線の近似とみなせないので、常に true。
 */
function isMechanical(keys: MotionTrack["keys"], loops: boolean): boolean {
  if (keys.length <= 3) return true;
  const v = keys.slice(1).map((k, n) => (k.value - keys[n].value) / Math.max(1, k.frame - keys[n].frame));
  const max = Math.max(...v.map(Math.abs));
  if (max === 0) return false;
  const touched = new Set<number>();
  // ループでは終端と始端も 1 つの継ぎ目になる
  for (let n = loops ? 0 : 1; n < v.length; n++) {
    const p = (n + v.length - 1) % v.length;
    if (Math.abs(v[n] - v[p]) >= max * 0.99) { touched.add(p); touched.add(n); }
  }
  return touched.size * 2 >= v.length;
}

export function lintMotion(objects: RivObject[], findings: LintFinding[], scene: SceneArtboard[] = readScene(objects)): void {
  let abIndex = -1;
  let abW = 400, abH = 300;
  let anim: MotionAnim | null = null;
  let objectId = -1;
  let track: MotionTrack | null = null;
  const anims: MotionAnim[] = [];

  const closeTrack = () => {
    if (track && anim && track.keys.length >= 2) anim.tracks.push(track);
    track = null;
  };
  const closeAnim = () => {
    closeTrack();
    if (anim) anims.push(anim);
    anim = null;
  };

  for (const o of objects) {
    if (o.typeName === "Artboard") {
      closeAnim();
      abIndex++;
      abW = (o.properties.width as number) ?? abW;
      abH = (o.properties.height as number) ?? abH;
    } else if (o.typeName === "LinearAnimation") {
      closeAnim();
      anim = { artboard: abIndex, name: (o.properties.name as string) ?? "?", fps: (o.properties.fps as number) ?? 60, loop: (o.properties.loopValue as number) ?? 1, tracks: [] };
    } else if (o.typeName === "KeyedObject") {
      closeTrack();
      objectId = (o.properties.objectId as number) ?? -1;
    } else if (o.typeName === "KeyedProperty") {
      closeTrack();
      if (anim) track = { objectId, prop: propName((o.properties.propertyKey as number) ?? -1), keys: [] };
    } else if (o.typeName === "KeyFrameDouble" && track) {
      track.keys.push({
        frame: (o.properties.frame as number) ?? 0,
        value: (o.properties.value as number) ?? 0,
        interp: (o.properties.interpolationType as number) ?? 1, // 省略=linear
      });
    } else if (o.typeName === "StateMachine" || o.typeName === "Backboard") {
      closeAnim();
    }
  }
  closeAnim();

  const maxDim = Math.max(abW, abH);
  for (const a of anims) {
    let linearTotal = 0, linearMoves = 0;
    let easedMoves = 0;
    const opacityRises = new Map<number, number>(); // 初出現フレーム → 件数
    const scaleTracks = new Map<number, Set<string>>();

    for (const t of a.tracks) {
      const keys = t.keys.slice().sort((p, q) => p.frame - q.frame);
      const isScale = t.prop === "scaleX" || t.prop === "scaleY";
      const minDelta = isScale ? 0.01 : 0.5;
      // linear が正当なパターンは robotic 判定から除外する:
      //  - 高頻度ジッター (全区間<10フレーム。プロ実ファイルの車体振動は3フレーム刻みのlinear)
      //  - ループアニメの単調移動 (スクロール/スピン=等速が正解)
      const segFrames = keys.slice(1).map((kf, n) => kf.frame - keys[n].frame).filter((d) => d > 0);
      const isJitter = segFrames.length >= 3 && segFrames.every((d) => d < 10);
      const monotonic = keys.length >= 2 && (
        keys.every((kf, n) => n === 0 || kf.value >= keys[n - 1].value) ||
        keys.every((kf, n) => n === 0 || kf.value <= keys[n - 1].value));
      const isLoopScroll = a.loop !== 0 && monotonic && (t.prop === "x" || t.prop === "y" || t.prop === "rotation");
      const exemptLinear = isJitter || isLoopScroll || !isMechanical(keys, a.loop === 1);
      for (let n = 1; n < keys.length; n++) {
        const prev = keys[n - 1], cur = keys[n];
        const delta = Math.abs(cur.value - prev.value);
        const df = cur.frame - prev.frame;
        // 区間 prev→cur の補間は prev(出発側キーフレーム)の interpolationType に格納される
        const segInterp = prev.interp;
        if (TRANSFORM_PROPS.has(t.prop) && delta > minDelta && df > 0) {
          if (segInterp === 1) { linearTotal++; if (!exemptLinear) linearMoves++; }
          else if (segInterp >= 2) easedMoves++;
          // 瞬間移動: アートボードの4割超を5フレーム(60fps換算~80ms)未満で移動
          if ((t.prop === "x" || t.prop === "y") && delta > maxDim * 0.4 && df < a.fps * 0.09 && segInterp !== 0) {
            const label = objectLabel(scene[a.artboard], t.objectId);
            findings.push({
              target: label,
              severity: "warning",
              rule: "motion-teleport",
              message: `animation "${a.name}": ${t.prop} of "${label}" moves ${Math.round(delta)}px in ${df} frame(s), too fast to see. Give it more time, or switch with hold`,
            });
          }
        }
      }
      if (t.prop === "opacity" && keys[0].value < 0.05) {
        // 揃えて数えるのは実際に立ち上がり始めるフレーム（低いまま待つキーは遅延=stagger済み）
        const peak = keys.findIndex((kf) => kf.value > 0.5);
        if (peak > 0) {
          let from = peak - 1;
          while (from > 0 && keys[from].value >= 0.05) from--;
          const start = keys[from];
          // hold や1フレームでの切替は瞬時の出現で、フェードではない
          const instant = keys[peak - 1].interp === 0 || keys[peak].frame - start.frame <= 1;
          if (!instant) opacityRises.set(start.frame, (opacityRises.get(start.frame) ?? 0) + 1);
        }
      }
      if (isScale) {
        const deltas = keys.length ? Math.abs(Math.max(...keys.map((kf) => kf.value)) - Math.min(...keys.map((kf) => kf.value))) : 0;
        // hold だけの切り替えは左右の裏返しで、拡大の演出ではない
        if (deltas > 0.05 && keys.slice(0, -1).some((kf) => kf.interp !== 0)) {
          if (!scaleTracks.has(t.objectId)) scaleTracks.set(t.objectId, new Set());
          scaleTracks.get(t.objectId)!.add(t.prop);
        }
      }
    }

    // 曲線を刻んだ大量のトラックに数本だけ混じる直線は、全体の印象を機械的にしない
    if (linearMoves >= 4 && linearMoves * 10 >= linearTotal && easedMoves === 0) {
      findings.push({
        severity: "warning",
        rule: "motion-robotic",
        target: a.name,
        message: `animation "${a.name}": ${linearMoves} transform segment(s) are linear, so speed changes abruptly and the motion looks mechanical. Use emphasized-decel/ease-out to enter, emphasized-accel/ease-in to leave, and ease-in-out to go back and forth`,
      });
    }
    for (const [frame, count] of opacityRises) {
      if (count >= 3) {
        findings.push({
          severity: "info",
          rule: "motion-no-stagger",
          target: a.name,
          message: `animation "${a.name}": ${count} objects fade in together at frame ${frame}. Staggering them by about ${Math.max(2, Math.round(a.fps * 0.05))} frames each looks better`,
        });
      }
    }
    for (const [oid, props] of scaleTracks) {
      if (props.size === 1) {
        const has = [...props][0];
        const label = objectLabel(scene[a.artboard], oid);
        findings.push({
          severity: "info",
          rule: "motion-lopsided-scale",
          target: label,
          message: `animation "${a.name}": only ${has} of "${label}" is animated. An even pop needs both scaleX and scaleY; squash and stretch moves both in opposite directions`,
        });
      }
    }
  }
}

function lintReferences(objects: RivObject[], findings: LintFinding[]) {
  const abStarts = objects.filter((o) => o.typeName === "Artboard").map((o) => o.index);
  const imageAssetCount = objects.filter((o) => o.typeName === "ImageAsset").length;

  abStarts.forEach((abStart, i) => {
    const abEnd = abStarts[i + 1] ?? objects.length;
    const abName = (objects[abStart].properties.name as string) ?? `artboard#${i}`;
    const locals = localPositions(objects, abStart, abEnd);
    const localSize = locals.length;
    eachLocalRef(objects, abStart, abEnd, (owner, raw, ref) => {
      const o = objects[owner];
      const v = raw.value as number;
      const target = objects[locals[v]];
      const missing = v < 0 || !target;
      // 種類を問わない参照は範囲だけを見る。未指定は uint32 の最大値で書かれる
      if (!ref.target && (!missing || v === UNSET || LOCAL_REF_PROPS.includes(ref.name))) return;
      const message =
        missing
          ? `${abName}: ${ref.name}=${v} of ${o.typeName}#${o.index} is outside the local index range of the artboard`
          : ref.target && !isRefTarget(target.typeName, ref.target)
            ? `${abName}: ${ref.name}=${v} of ${o.typeName}#${o.index} points to a ${target.typeName}, not a ${ref.target}. The official runtime may fail to load it`
            : null;
      if (message) findings.push({ severity: "error", rule: missing ? "broken-reference" : "wrong-reference-type", message, objectIndex: o.index });
    });
    // 親が後ろに並ぶのは正常（公式エディタの書き出しがそう並べる）。壊れているのは親をたどって輪になるときだけで、
    // 公式ランタイムは輪に入ったオブジェクトを捨てるため、描かれなくなる
    for (const at of parentLoops(objects, abStart, abEnd)) {
      const o = objects[at];
      findings.push({
        severity: "error",
        rule: "invalid-parent-order",
        message:
          objects[locals[o.properties.parentId as number]] === o
            ? `${abName}: parentId of ${o.typeName}#${o.index} points to itself`
            : `${abName}: following parentId from ${o.typeName}#${o.index} leads back to itself (a parent loop)`,
        objectIndex: o.index,
      });
    }
    for (let gi = abStart; gi < abEnd; gi++) {
      const o = objects[gi];
      for (const propName of LOCAL_REF_PROPS) {
        const v = o.properties[propName];
        if (typeof v !== "number") continue;
        if (v < 0 || v >= localSize) {
          findings.push({
            severity: "error",
            rule: "broken-reference",
            message: `${abName}: ${propName}=${v} of ${o.typeName}#${o.index} is outside the local index range of the artboard`,
            objectIndex: o.index,
          });
        }
      }
      if (o.typeName.startsWith("NestedArtboard") && typeof o.properties.artboardId === "number") {
        const to = o.properties.artboardId;
        if (to !== UNSET && (to < 0 || to >= abStarts.length)) {
          findings.push({
            severity: "error",
            rule: "broken-reference",
            message: `${abName}: artboardId=${to} of ${o.typeName}#${o.index} points to an artboard that is not there (the file has ${abStarts.length})`,
            objectIndex: o.index,
          });
        }
      }
      if (o.typeName === "Image" && typeof o.properties.assetId === "number") {
        const aId = o.properties.assetId as number;
        if (aId < 0 || aId >= imageAssetCount) {
          findings.push({
            severity: "error",
            rule: "broken-reference",
            message: `${abName}: assetId=${aId} of Image#${o.index} points to an image asset that is not there`,
            objectIndex: o.index,
          });
        }
      }
    }
  });
}

const INPUT_TYPES = new Set(["StateMachineBool", "StateMachineNumber", "StateMachineTrigger"]);
// 未指定（-1）は varuint では uint32 の最大値になる
const UNSET = 0xffffffff;

/** 状態やブレンドが指すアニメーションと、条件やリスナーが指す入力は、オブジェクトの番号ではなく並び順の番号で書かれる */
function lintIndexes(objects: RivObject[], findings: LintFinding[]) {
  let artboard = "";
  let animations = 0;
  let inputs = 0;
  const countUntil = (from: number, stop: (t: string) => boolean, want: (t: string) => boolean) => {
    let n = 0;
    for (let i = from + 1; i < objects.length && !stop(objects[i].typeName); i++) if (want(objects[i].typeName)) n++;
    return n;
  };
  for (const [i, o] of objects.entries()) {
    if (o.typeName === "Artboard") {
      artboard = (o.properties.name as string) ?? "";
      animations = countUntil(i, (t) => t === "Artboard", (t) => t === "LinearAnimation");
    } else if (o.typeName === "StateMachine") {
      inputs = countUntil(i, (t) => t === "Artboard" || t === "StateMachine", (t) => INPUT_TYPES.has(t));
    }
    // Nested* の番号は、入れ子にした先のアートボードの並び順
    if (o.typeName.startsWith("Nested")) continue;
    for (const [prop, count, what] of [["animationId", animations, "animation"], ["inputId", inputs, "input"]] as const) {
      const v = o.properties[prop];
      if (typeof v !== "number" || v === UNSET || (v >= 0 && v < count)) continue;
      findings.push({
        severity: "error",
        rule: "broken-reference",
        message: `${artboard}: ${prop}=${v} of ${o.typeName}#${o.index} points to an ${what} that is not there (there are ${count})`,
        objectIndex: o.index,
      });
    }
  }
}

function lintNumbers(objects: RivObject[], findings: LintFinding[]) {
  for (const o of objects) {
    for (const [name, v] of Object.entries(o.properties)) {
      if (typeof v !== "number" || Number.isFinite(v)) continue;
      findings.push({ severity: "error", rule: "non-finite-value", message: `${name} of ${o.typeName}#${o.index} is not a finite number (${v})`, objectIndex: o.index });
    }
  }
}

function lintHugeAssets(objects: RivObject[], findings: LintFinding[]) {
  for (const o of objects) {
    if (o.typeName !== "FileAssetContents") continue;
    const raw = o.raw.find((r) => r.value instanceof Uint8Array);
    const size = raw && raw.value instanceof Uint8Array ? raw.value.length : 0;
    if (size >= ASSET_ERROR_BYTES) {
      findings.push({
        severity: "error",
        rule: "huge-asset",
        message: `Embedded asset #${o.index} is ${(size / 1e6).toFixed(1)}MB (limit ${ASSET_ERROR_BYTES / 1e6}MB)`,
        objectIndex: o.index,
      });
    } else if (size >= ASSET_WARN_BYTES) {
      findings.push({
        severity: "warning",
        rule: "huge-asset",
        message: `Embedded asset #${o.index} is ${(size / 1e3).toFixed(0)}KB (large from ${ASSET_WARN_BYTES / 1e3}KB)`,
        objectIndex: o.index,
      });
    }
  }
}

function lintStateMachinesAndKeyframes(objects: RivObject[], findings: LintFinding[]) {
  let smName = "";
  let inSM = false;
  let declaringInputs = false;
  let declaredInputs: string[] = [];
  let usedInputIds = new Set<number>();

  let animNames: string[] = [];

  let layerOpen = false;
  let stateCounter = 0;
  let stateNames: string[] = [];
  let terminalStates = new Set<number>(); // Entry/Any/Exit の index（到達不能判定の対象外）
  let currentStateIdx: number | null = null;
  let incoming = new Map<number, number>();
  let transitions: Array<{ source: number; target: number; hasCondition: boolean; hasExitTime: boolean }> = [];
  let lastTransition: (typeof transitions)[number] | null = null;

  const finalizeLayer = () => {
    if (!layerOpen) return;
    for (let idx = 0; idx < stateCounter; idx++) {
      if (terminalStates.has(idx)) continue;
      if ((incoming.get(idx) ?? 0) === 0) {
        findings.push({
          severity: "warning",
          rule: "unreachable-state",
          message: `StateMachine "${smName}": no transition leads to state "${stateNames[idx] ?? idx}"`,
        });
      }
    }
    for (const t of transitions) {
      if (t.source === t.target && !t.hasCondition && !t.hasExitTime) {
        findings.push({
          severity: "warning",
          rule: "infinite-loop-risk",
          message: `StateMachine "${smName}": state "${stateNames[t.source] ?? t.source}" goes back to itself with no condition or exit time and may loop forever`,
        });
      }
    }
    layerOpen = false;
    stateCounter = 0;
    stateNames = [];
    terminalStates = new Set();
    currentStateIdx = null;
    incoming = new Map();
    transitions = [];
    lastTransition = null;
  };

  const finalizeSM = () => {
    finalizeLayer();
    if (inSM) {
      declaredInputs.forEach((name, idx) => {
        if (!usedInputIds.has(idx)) {
          findings.push({
            severity: "info",
            rule: "unused-input",
            target: name,
            message: `StateMachine "${smName}": input "${name}" is not used by any transition condition, blend or listener`,
          });
        }
      });
    }
    inSM = false;
    declaringInputs = false;
    declaredInputs = [];
    usedInputIds = new Set();
  };

  let track: RivObject[] = [];
  let trackActive = false;
  const finalizeTrack = () => {
    if (trackActive && track.length > 0) {
      const sorted = track.slice().sort((a, b) => (a.properties.frame as number) - (b.properties.frame as number));
      const last = sorted[sorted.length - 1];
      if (last.properties.interpolationType === 2) {
        findings.push({
          severity: "info",
          rule: "dead-easing",
          message: `${last.typeName}#${last.index} (frame ${last.properties.frame}) is the last keyframe of its track, so its easing has no effect`,
          objectIndex: last.index,
        });
      }
    }
    track = [];
    trackActive = false;
  };

  for (const o of objects) {
    if (o.typeName === "KeyedProperty") {
      finalizeTrack();
      trackActive = true;
      continue;
    } else if (trackActive && o.typeName.startsWith("KeyFrame")) {
      track.push(o);
      continue;
    } else if (trackActive) {
      finalizeTrack();
    }

    if (o.typeName === "Artboard") {
      animNames = [];
    }
    if (o.typeName === "LinearAnimation") {
      animNames.push((o.properties.name as string) ?? `animation${animNames.length}`);
    }

    if (o.typeName === "StateMachine") {
      finalizeSM();
      inSM = true;
      declaringInputs = true;
      smName = (o.properties.name as string) ?? "StateMachine";
      continue;
    }
    if (!inSM) continue;

    if (declaringInputs && ["StateMachineBool", "StateMachineNumber", "StateMachineTrigger"].includes(o.typeName)) {
      declaredInputs.push((o.properties.name as string) ?? `input${declaredInputs.length}`);
      continue;
    }
    if (o.typeName === "StateMachineLayer") {
      finalizeLayer();
      declaringInputs = false;
      layerOpen = true;
      // stateToId は「レイヤー内の出現順」で Entry/Any/Exit も同じ列に並ぶ。
      // 0/1/2 を決め打ちすると順序の違うファイルで遷移先が全部ずれ、
      // 実在する到達可能な state を unreachable と誤検出する（docs/riv-format.md 参照）
      stateCounter = 0;
      stateNames = [];
      terminalStates = new Set();
      currentStateIdx = null;
      incoming = new Map();
      transitions = [];
      lastTransition = null;
      continue;
    }
    if (!layerOpen) continue;

    if (isLayerStateType(o.typeName)) {
      currentStateIdx = stateCounter++;
      if (o.typeName === "EntryState" || o.typeName === "AnyState" || o.typeName === "ExitState") {
        stateNames[currentStateIdx] = o.typeName.replace("State", "");
        terminalStates.add(currentStateIdx); // 到達不能判定の対象外
      } else if (o.typeName === "AnimationState" && typeof o.properties.animationId === "number") {
        const animName = animNames[o.properties.animationId as number] ?? "?";
        stateNames[currentStateIdx] = `state#${currentStateIdx} (animation "${animName}")`;
      } else {
        stateNames[currentStateIdx] = `state#${currentStateIdx}`;
      }
      if (typeof o.properties.inputId === "number" && o.typeName.startsWith("BlendState")) {
        usedInputIds.add(o.properties.inputId as number);
      }
      continue;
    }
    if (o.typeName === "StateTransition" && currentStateIdx !== null) {
      const target = o.properties.stateToId as number;
      incoming.set(target, (incoming.get(target) ?? 0) + 1);
      const t = {
        source: currentStateIdx,
        target,
        hasCondition: false,
        hasExitTime: o.properties.exitTime !== undefined,
      };
      transitions.push(t);
      lastTransition = t;
      continue;
    }
    if (/^Transition.*Condition$/.test(o.typeName)) {
      if (lastTransition) lastTransition.hasCondition = true;
      if (typeof o.properties.inputId === "number") usedInputIds.add(o.properties.inputId as number);
      continue;
    }
    // Direct Blend は state 側ではなく子の BlendAnimationDirect が input を持つ。
    // blendSource が 0(input) 以外のときは inputId は使われない。
    if (o.typeName === "BlendAnimationDirect") {
      if (typeof o.properties.inputId === "number" && (o.properties.blendSource ?? 0) === 0) {
        usedInputIds.add(o.properties.inputId);
      }
      continue;
    }
    if (o.typeName.startsWith("Listener") && typeof o.properties.inputId === "number") {
      usedInputIds.add(o.properties.inputId as number);
      continue;
    }
  }
  finalizeTrack();
  finalizeSM();
}
