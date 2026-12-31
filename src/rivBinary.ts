// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// .riv バイナリフォーマットのリーダー/ライター基盤
// 仕様正本: docs/riv-format.md（rive.app/docs/runtimes/advanced-topic/format 由来）
// 型定義正本: vendor/rive-defs/defs.json（rive-runtime dev/defs 由来）
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// ---- 型定義レジストリ ---------------------------------------------------
export interface DefProperty {
  key: number;
  type: string; // uint | double | string | color | bool | bytes | callback
}
export interface DefType {
  typeKey: number | null;
  extends: string | null;
  file: string;
  abstract: boolean;
  properties: Record<string, DefProperty>;
}
export interface Defs {
  types: Record<string, DefType>;
}

let cachedDefs: Defs | null = null;
let propIndex: Map<number, { name: string; type: string; owner: string }> | null = null;
let typeIndex: Map<number, string> | null = null;

export function loadDefs(): Defs | null {
  if (cachedDefs) return cachedDefs;
  const p = join(ROOT, "vendor", "rive-defs", "defs.json");
  if (!existsSync(p)) return null;
  cachedDefs = JSON.parse(readFileSync(p, "utf8")) as Defs;
  propIndex = new Map();
  typeIndex = new Map();
  for (const [name, t] of Object.entries(cachedDefs.types)) {
    if (t.typeKey != null) typeIndex.set(t.typeKey, name);
    for (const [propName, prop] of Object.entries(t.properties)) {
      propIndex.set(prop.key, { name: propName, type: prop.type, owner: name });
    }
  }
  return cachedDefs;
}

export function typeName(typeKey: number): string {
  loadDefs();
  return typeIndex?.get(typeKey) ?? `type#${typeKey}`;
}

export function propInfo(key: number): { name: string; type: string; owner: string } | null {
  loadDefs();
  return propIndex?.get(key) ?? null;
}

// LayerState を継承する具象型（= ステートマシンのレイヤー内で1つの state を占める型）。
// StateTransition.stateToId は「レイヤー内でこれらが出現した順番」を指すので、
// 1つでも取りこぼすと以降の遷移先が全部ずれる（docs/riv-format.md「stateToId」参照）。
const LAYER_STATE_TYPE_NAMES = new Set([
  "LayerState", "AdvanceableState", "AnimationState", "AnyState", "EntryState", "ExitState",
  "BlendState", "BlendState1D", "BlendState1DInput", "BlendState1DViewModel", "BlendStateDirect",
]);
let layerStateNames: Set<string> | null = null;
export function isLayerStateType(name: string): boolean {
  if (!layerStateNames) {
    // defs から LayerState 継承チェーンを辿って実際の一覧を作る（将来型が増えても追随する）。
    // 読めなければ上の固定リストにフォールバックする。
    const defs = loadDefs();
    if (!defs) return LAYER_STATE_TYPE_NAMES.has(name);
    const nameOfFile = new Map<string, string>();
    for (const [n, d] of Object.entries(defs.types)) nameOfFile.set(d.file, n);
    const derives = (n: string): boolean => {
      let cur: string | undefined = n;
      for (let guard = 0; cur && guard < 12; guard++) {
        if (cur === "LayerState") return true;
        const ext: string | null | undefined = defs.types[cur]?.extends;
        cur = ext ? nameOfFile.get(ext) : undefined;
      }
      return false;
    };
    layerStateNames = new Set([...LAYER_STATE_TYPE_NAMES]);
    for (const n of Object.keys(defs.types)) if (derives(n)) layerStateNames.add(n);
  }
  return layerStateNames.has(name);
}

// defs の type 文字列 → バイナリフィールドタイプ
// uint/bool → varuint系, double → float32, string/bytes → 長さ+データ, color → uint32
// List<Id>（例: DataBindContext.sourcePathIds）は typeRuntime="Bytes" で CoreBytesType(id=1) 直列化。
// FIELD_STRING と同じ「varuint長 + 生バイト列」。ここを "uint" に誤判定すると単一varuintとして
// 読んでしまい、以降のオブジェクトストリーム全体がバイトずれで破壊される（詳細: docs/riv-format.md の
// 「Data Binding / ViewModel」節）
export function fieldTypeOf(defType: string): "uint" | "string" | "double" | "color" {
  const t = defType.toLowerCase();
  if (t.startsWith("list<")) return "string";
  switch (t) {
    case "double":
      return "double";
    case "string":
    case "bytes":
      return "string";
    case "color":
      return "color";
    default:
      return "uint"; // uint / bool / callback / Id 等
  }
}

// def の "int" はワイヤ上は uint と同じフィールドタイプだが、中身はジグザグ符号化された符号つき整数
// （rive-runtime の CoreIntType）。raw はワイヤ値のまま持ち、意味の値だけをここで変換する。
export const isSignedInt = (defType: string): boolean => defType.toLowerCase() === "int";
export const zigzagEncode = (n: number): number => {
  // ビット演算は範囲外や小数を黙って別の値にするので、書く前に止める
  if (!Number.isInteger(n) || n < -0x80000000 || n > 0x7fffffff) throw new Error(`signed int out of range: ${n}`);
  return ((n << 1) ^ (n >> 31)) >>> 0;
};
export const zigzagDecode = (v: number): number => (v >>> 1) ^ -(v & 1);

// List<Id> の中身: 生バイト列に varuint(LEB128) を詰めただけ（DataBindContext::decodeSourcePathIds と同じ形式）
export function decodeVaruintList(bytes: Uint8Array): number[] {
  const r = new BinaryReader(bytes);
  const out: number[] = [];
  while (!r.eof) out.push(r.varuint());
  return out;
}

// decodeVaruintList の逆（書き込み側）。List<Id> フィールド（sourcePathIds 等）は
// fieldTypeOf() で "string" 扱いになるため、writeRiv() には Uint8Array（生バイト列）として渡す。
export function encodeVaruintList(values: number[]): Uint8Array {
  const out: number[] = [];
  for (let v of values) {
    if (v < 0 || !Number.isInteger(v)) throw new Error(`varuint list expects non-negative int, got ${v}`);
    do {
      let b = v & 0x7f;
      v >>>= 7;
      if (v) b |= 0x80;
      out.push(b);
    } while (v);
  }
  return new Uint8Array(out);
}

// ---- リーダー -----------------------------------------------------------
export interface RawProp {
  key: number;
  fieldType: number; // 0=uint 1=string/bytes 2=double 3=color
  value: number | string | Uint8Array;
}

export interface RivObject {
  index: number;
  typeKey: number;
  typeName: string;
  properties: Record<string, unknown>;
  unknownProps: Array<{ key: number; value: unknown }>;
  raw: RawProp[]; // 無損失 roundtrip 用の生プロパティ列
}

export interface RivDump {
  major: number;
  minor: number;
  fileId: number;
  toc: Array<{ key: number; fieldType: number; name: string }>;
  objects: RivObject[];
}

export class BinaryReader {
  private view: DataView;
  pos = 0;
  constructor(public bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get eof(): boolean {
    return this.pos >= this.bytes.length;
  }
  varuint(): number {
    let result = 0;
    let shift = 0;
    for (;;) {
      const b = this.bytes[this.pos++];
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return result >>> 0;
      shift += 7;
    }
  }
  /** 途中で切れたファイルの末尾では 0 を返し、pos がファイルの外に出たことで切れを知らせる */
  private cut(): boolean {
    if (this.pos + 4 <= this.bytes.length) return false;
    this.pos += 4;
    return true;
  }
  float32(): number {
    if (this.cut()) return 0;
    const v = this.view.getFloat32(this.pos, true);
    this.pos += 4;
    return v;
  }
  uint32(): number {
    if (this.cut()) return 0;
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }
  string(): string {
    const len = this.varuint();
    const s = new TextDecoder().decode(this.bytes.subarray(this.pos, this.pos + len));
    this.pos += len;
    return s;
  }
  bytes_(len: number): Uint8Array {
    const b = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return b;
  }
}

const FIELD_UINT = 0;
const FIELD_STRING = 1;
const FIELD_DOUBLE = 2;
const FIELD_COLOR = 3;

export function readRiv(bytes: Uint8Array, opts?: { tolerant?: boolean }): RivDump & { error?: string; strayZeros: number } {
  const r = new BinaryReader(bytes);
  const magic = new TextDecoder().decode(r.bytes_(4));
  if (magic !== "RIVE") throw new Error("Not a RIVE file");
  const major = r.varuint();
  const minor = r.varuint();
  const fileId = r.varuint();

  // ToC: 0終端の propertyKey 列
  const tocKeys: number[] = [];
  for (;;) {
    const k = r.varuint();
    if (k === 0) break;
    tocKeys.push(k);
  }
  // フィールドタイプビットマップ: uint32 1つにつき4プロパティ（下位8bitのみ、2bitずつLSBから）
  // rive-runtime RuntimeHeader::read と同一の読み方（vehicles.riv で検証済み）
  const fieldTypes = new Map<number, number>();
  const words = Math.ceil(tocKeys.length / 4);
  const bits: number[] = [];
  for (let w = 0; w < words; w++) {
    const word = r.uint32();
    for (let i = 0; i < 4; i++) bits.push((word >>> (i * 2)) & 0b11);
  }
  tocKeys.forEach((k, i) => fieldTypes.set(k, bits[i]));

  const toc = tocKeys.map((k) => ({
    key: k,
    fieldType: fieldTypes.get(k)!,
    name: propInfo(k)?.name ?? `prop#${k}`,
  }));

  if (r.pos > bytes.length) throw new Error("The file ends inside its header: it is cut short");

  // オブジェクトストリーム
  const objects: RivObject[] = [];
  let index = 0;
  let error: string | undefined;
  let strayZeros = 0;
  objectLoop: while (!r.eof) {
    const typeKey = r.varuint();
    if (typeKey === 0) {
      strayZeros++;
      continue;
    }
    const obj: RivObject = {
      index: index++,
      typeKey,
      typeName: typeName(typeKey),
      properties: {},
      unknownProps: [],
      raw: [],
    };
    for (;;) {
      const propKey = r.varuint();
      if (propKey === 0) break;
      const info = propInfo(propKey);
      let ft: number;
      if (info) {
        const t = fieldTypeOf(info.type);
        ft = t === "double" ? FIELD_DOUBLE : t === "string" ? FIELD_STRING : t === "color" ? FIELD_COLOR : FIELD_UINT;
      } else if (fieldTypes.has(propKey)) {
        ft = fieldTypes.get(propKey)!;
      } else {
        error = `Unknown property key ${propKey} at byte ${r.pos} (object #${obj.index} ${obj.typeName})`;
        if (opts?.tolerant) {
          objects.push(obj);
          break objectLoop;
        }
        throw new Error(error);
      }
      let value: unknown;
      let rawValue: number | string | Uint8Array;
      switch (ft) {
        case FIELD_DOUBLE:
          rawValue = value = r.float32();
          break;
        case FIELD_STRING:
          if (info && info.type.toLowerCase() === "bytes") {
            const len = r.varuint();
            rawValue = r.bytes_(len).slice();
            value = `<bytes:${len}>`;
          } else if (info && info.type.toLowerCase().startsWith("list<")) {
            const len = r.varuint();
            const raw = r.bytes_(len).slice();
            rawValue = raw; // roundtrip は生バイトのまま保持
            value = decodeVaruintList(raw); // 表示用: varuint列をデコードしたnumber[]
          } else {
            rawValue = value = r.string();
          }
          break;
        case FIELD_COLOR:
          rawValue = r.uint32();
          value = "#" + (rawValue as number).toString(16).padStart(8, "0");
          break;
        default:
          rawValue = value = r.varuint();
          if (info && isSignedInt(info.type)) value = zigzagDecode(rawValue as number);
      }
      obj.raw.push({ key: propKey, fieldType: ft, value: rawValue });
      if (info) obj.properties[info.name] = value;
      else obj.unknownProps.push({ key: propKey, value });
    }
    // どのオブジェクトも終端の 0 で終わる。終端がファイルの外にあれば、途中で切れたファイル
    if (r.pos > bytes.length) {
      error = `The file ends inside object #${obj.index} ${obj.typeName}: it is cut short`;
      if (!opts?.tolerant) throw new Error(error);
    }
    objects.push(obj);
  }
  return { major, minor, fileId, toc, objects, error, strayZeros };
}

// ---- 無損失ライトバック（roundtrip / 編集用） -----------------------------
export function writeRawRiv(dump: {
  major: number;
  minor: number;
  fileId: number;
  objects: Array<{ typeKey: number; raw: RawProp[] }>;
}): Uint8Array {
  const chunks: number[] = [];
  const varuint = (v: number) => {
    do {
      let b = v & 0x7f;
      v >>>= 7;
      if (v) b |= 0x80;
      chunks.push(b);
    } while (v);
  };
  const uint32 = (v: number) => {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setUint32(0, v >>> 0, true);
    chunks.push(...new Uint8Array(buf));
  };
  const float32 = (v: number) => {
    const buf = new ArrayBuffer(4);
    new DataView(buf).setFloat32(0, v, true);
    chunks.push(...new Uint8Array(buf));
  };

  chunks.push(0x52, 0x49, 0x56, 0x45);
  varuint(dump.major);
  varuint(dump.minor);
  varuint(dump.fileId);

  // ToC: 全使用キー
  const used = new Map<number, number>(); // key -> fieldType
  for (const o of dump.objects) for (const p of o.raw) used.set(p.key, p.fieldType);
  const keys = [...used.keys()];
  for (const k of keys) varuint(k);
  varuint(0);
  for (let i = 0; i < keys.length; i += 4) {
    let word = 0;
    for (let j = 0; j < 4 && i + j < keys.length; j++) word |= used.get(keys[i + j])! << (j * 2);
    uint32(word);
  }

  for (const o of dump.objects) {
    varuint(o.typeKey);
    for (const p of o.raw) {
      varuint(p.key);
      switch (p.fieldType) {
        case 2:
          float32(p.value as number);
          break;
        case 1:
          if (p.value instanceof Uint8Array) {
            varuint(p.value.length);
            for (const b of p.value) chunks.push(b);
          } else {
            const bytes = new TextEncoder().encode(String(p.value));
            varuint(bytes.length);
            for (const b of bytes) chunks.push(b);
          }
          break;
        case 3:
          uint32(p.value as number);
          break;
        default:
          varuint(p.value as number);
      }
    }
    varuint(0);
  }
  return new Uint8Array(chunks);
}
