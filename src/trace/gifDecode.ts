// Copyright (c) 2026 ODU33104
// SPDX-License-Identifier: FSL-1.1-MIT
// GIF を合成済みの RGBA コマ列にほどく。壊れたファイルでも確保量が膨らまないよう、大きさとコマ数を先に縛る。

export interface GifFrames {
  width: number;
  height: number;
  frames: Uint8Array[]; // RGBA
  delaysMs: number[];
}

const MAX_SIDE = 4096;
const MAX_TOTAL_PIXELS = 400_000_000;

export function decodeGif(bytes: Uint8Array): GifFrames {
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (sig !== "GIF87a" && sig !== "GIF89a") throw new Error("Not a GIF file");
  let p = 6;
  const need = (n: number): void => { if (p + n > bytes.length) throw new Error("GIF data ended unexpectedly"); };
  const u8 = (): number => { need(1); return bytes[p++]; };
  const u16 = (): number => { need(2); p += 2; return bytes[p - 2] | (bytes[p - 1] << 8); };
  const table = (flags: number): Uint8Array => { const n = 3 * (2 << (flags & 7)); need(n); p += n; return bytes.subarray(p - n, p); };
  const skipBlocks = (): void => { for (let n = u8(); n; n = u8()) { need(n); p += n; } };

  const width = u16(), height = u16();
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) throw new Error(`Unsupported GIF size ${width}x${height} (max ${MAX_SIDE}px per side)`);
  const flags = u8();
  p += 2;
  const globalTable = flags & 0x80 ? table(flags) : null;
  const canvas = new Uint8Array(width * height * 4);
  const frames: Uint8Array[] = [], delaysMs: number[] = [];
  let transparent = -1, disposal = 0, delay = 100;

  while (p < bytes.length) {
    const kind = u8();
    if (kind === 0x3b) break;
    if (kind === 0x21) {
      if (u8() === 0xf9) {
        const n = u8(), start = p;
        need(n);
        const f = u8(), d = u16(), index = u8();
        disposal = (f >> 2) & 7;
        transparent = f & 1 ? index : -1;
        delay = d <= 1 ? 100 : d * 10; // ブラウザと同じ扱い
        p = start + n;
      }
      skipBlocks();
      continue;
    }
    if (kind !== 0x2c) break; // 末尾のごみ
    const x0 = u16(), y0 = u16(), w = u16(), h = u16(), f = u8();
    const colors = f & 0x80 ? table(f) : globalTable;
    if (!colors) throw new Error("GIF frame has no color table");
    if (w > MAX_SIDE || h > MAX_SIDE) throw new Error("GIF frame is too large");
    const minBits = u8();
    if (minBits < 1 || minBits > 11) throw new Error("GIF frame has an invalid code size");
    const from = p;
    skipBlocks();
    if ((frames.length + 1) * width * height > MAX_TOTAL_PIXELS) throw new Error("GIF is too long to decode");
    const pixels = lzw(bytes, from, minBits, w * h);
    const before = disposal === 3 ? canvas.slice() : null;
    const interlaced = (f & 0x40) !== 0;
    let row = 0;
    const put = (y: number): void => {
      const src = row++ * w, cy = y0 + y;
      if (cy >= height) return;
      for (let x = 0; x < w && x0 + x < width; x++) {
        const c = pixels[src + x];
        if (c === transparent || c * 3 + 2 >= colors.length) continue;
        const o = (cy * width + x0 + x) * 4;
        canvas[o] = colors[c * 3]; canvas[o + 1] = colors[c * 3 + 1]; canvas[o + 2] = colors[c * 3 + 2]; canvas[o + 3] = 255;
      }
    };
    if (interlaced) for (const [s, d] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let y = s; y < h; y += d) put(y);
    else for (let y = 0; y < h; y++) put(y);
    frames.push(canvas.slice());
    delaysMs.push(delay);
    if (before) canvas.set(before);
    else if (disposal === 2) for (let y = y0; y < Math.min(height, y0 + h); y++) canvas.fill(0, (y * width + x0) * 4, (y * width + Math.min(width, x0 + w)) * 4);
    transparent = -1; disposal = 0; delay = 100;
  }
  if (!frames.length) throw new Error("GIF has no frames");
  return { width, height, frames, delaysMs };
}

function lzw(bytes: Uint8Array, start: number, minBits: number, count: number): Uint8Array {
  const out = new Uint8Array(count);
  const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  const clear = 1 << minBits, end = clear + 1;
  for (let i = 0; i < clear; i++) suffix[i] = i;
  let size = minBits + 1, next = end + 1, prev = -1, first = 0;
  let p = start, left = bytes[p++], acc = 0, bits = 0, o = 0;
  while (o < count) {
    while (bits < size) {
      if (left === 0) { left = bytes[p++]; if (!left) return out; }
      acc |= bytes[p++] << bits; bits += 8; left--;
      if (p > bytes.length) return out;
    }
    let code = acc & ((1 << size) - 1);
    acc >>>= size; bits -= size;
    if (code === clear) { size = minBits + 1; next = end + 1; prev = -1; continue; }
    if (code === end) break;
    if (prev < 0) { if (code >= clear) break; first = suffix[code]; out[o++] = first; prev = code; continue; }
    if (code > next) break;
    const incoming = code;
    let n = 0;
    if (code === next) { stack[n++] = first; code = prev; }
    while (code >= clear) { stack[n++] = suffix[code]; code = prefix[code]; }
    first = suffix[code];
    stack[n++] = first;
    while (n && o < count) out[o++] = stack[--n];
    if (next < 4096) {
      prefix[next] = prev; suffix[next] = first; next++;
      if (next === 1 << size && size < 12) size++;
    }
    prev = incoming;
  }
  return out;
}
