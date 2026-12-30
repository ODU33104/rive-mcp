// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// 場面 JSON の知らないキーを警告にする。writer は読まないキーを黙って捨てるため、綴り違いに気づけない。
type Rule = Record<string, unknown>;
// 値: null=中身を調べない / Rule=オブジェクト（配列なら各要素）の中身
const obj = (keys: string, nested: Rule = {}): Rule => ({ ...Object.fromEntries(keys.split(" ").map((k) => [k, null])), ...nested });

const xy = obj("x y");
const feather = obj("strength offsetX offsetY inner");
const gradient = obj("type", { start: xy, end: xy, stops: obj("color position") });
const bind = obj("source property twoWay", { converter: obj("type minInput maxInput minOutput maxOutput") });
const points = obj("x y radius corner", { cubic: obj("rotation distance inDistance outDistance inRotation") });
const mask = obj("source mode sourceVisible");
const paintImage = obj("pngPath bytes scaleX scaleY offsetX offsetY rotation wrap size");
const shape = obj("id type x y parent z width height rotation scaleX scaleY opacity cornerRadius closed clipBy blendMode additiveAmount pathX pathY smooth name size color", {
  mask,
  points,
  scatter: obj("count width height seed"),
  subpaths: obj("closed smooth", { points }),
  fill: obj("color", { image: paintImage, gradient, feather, bind, visibleBind: bind }),
  stroke: obj("color thickness cap join position", { image: paintImage, dash: obj("pattern offset percent"), gradient, feather, visibleBind: bind, trim: obj("start end offset mode") }),
  binds: bind,
});
const track = obj("target targets property bake simplify stagger echo align vertices", {
  keyframes: obj("frame value color ref easing amplitude period points subpaths pose"),
});
const state = obj("name animation fireEvent", {
  blend1d: obj("input", { animations: obj("animation value") }),
  blendDirect: obj("", { animations: obj("animation input") }),
});
const transition = obj("from to durationMs exitTimeMs easing amplitude period flags", { condition: obj("input op value") });
const artboardKeys: Rule = {
  layouts: obj("id parent width height widthMode heightMode widthWeight heightWeight direction justifyContent alignItems wrap fillColor", { gap: null, padding: null, margin: null }),
  groups: obj("id x y parent rotation opacity scaleX scaleY solo active clipBy name", { mask }),
  bones: obj("id parent x y rotation length"),
  constraints: obj("type bone target parentBoneCount invertDirection strength item path distance orient"),
  shapes: shape,
  images: obj("id bytes pngPath x y scale rotation opacity parent clipBy z", { mesh: obj("columns rows bones"), mask }),
  audio: obj("id path bytes"),
  texts: obj("id x y width height align parent z", { runs: obj("text name fontSize color font", { bind }), followPath: obj("path start end strength offset orient radial") }),
  nested: obj("id artboard x y parent z stateMachine"),
  events: obj("id type url audio"),
  animations: obj("name fps duration loop simplify", { tracks: track, events: obj("event frame"), presets: null }),
  stateMachine: obj("name", {
    inputs: obj("name type initial"),
    states: state,
    transitions: transition,
    layers: obj("name", { states: state, transitions: transition }),
    listeners: obj("target type", { actions: obj("input value") }),
  }),
  viewModel: null, viewModelInstance: null, backgroundColor: null, bitmapCache: obj("resolution"), particles: null, generators: null, simplify: null,
};
const root: Rule = {
  ...artboardKeys,
  artboard: obj("name width height"),
  artboards: { ...artboardKeys, name: null, width: null, height: null },
  fonts: obj("id path bytes subset"),
  dataEnums: null, viewModels: null, viewModelInstances: null, imports: null,
};

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export function unknownKeyWarnings(spec: unknown): string[] {
  const found = new Map<string, { where: string; count: number; hint: string }>();
  const walk = (value: unknown, rule: Rule, path: string): void => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, rule, `${path}[${i}]`));
    if (!value || typeof value !== "object" || ArrayBuffer.isView(value)) return;
    for (const [key, child] of Object.entries(value)) {
      const where = path ? `${path}.${key}` : key;
      if (!(key in rule)) {
        const near = Object.keys(rule).filter(Boolean).map((k) => [distance(k.toLowerCase(), key.toLowerCase()), k] as const).sort((a, b) => a[0] - b[0])[0];
        const hint = near && near[0] <= 2 ? ` Did you mean '${near[1]}'?` : "";
        // 同じ間違いの繰り返し（全図形に同じ綴り違いなど）は 1 行にまとめる
        const sig = where.replace(/\[\d+\]/g, "[]");
        const hit = found.get(sig);
        if (hit) hit.count++;
        else found.set(sig, { where, count: 1, hint });
      } else if (rule[key]) walk(child, rule[key] as Rule, where);
    }
  };
  walk(spec, root, "");
  return [...found.values()].map((f) => `${f.where} is not a known key and was ignored.${f.hint}${f.count > 1 ? ` (${f.count} places)` : ""}`);
}
