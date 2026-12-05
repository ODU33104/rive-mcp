// rive-mcp by ODU33104.
// See LICENSE and AGENTS.md.
//
// Hedgehog r9 — Chestnut & Honey
//
// Round 7:
// - Nine sharp outer quills with convex proximal flanks.
// - Rounded valleys and wider embedded roots.
// - Nine elongated, independently shaded internal quills.
// - Individually staggered traveling-wave response.
// - Separate outer and inner distal deformation delays.
// - Continuous multistage blink interpolation.
// - Preserved round 6 face, belly and grounded feet.
//
// Palette audit — src/designTokens.ts:
// bg, bgDeep, surface,
// primary, primaryStrong, primarySoft,
// accent, accentSoft,
// text, textMuted, outline.
//
// Referenced palette keys: none.
// Original authored material colors retained.
//
// Verification:
// Local strict TypeScript compilation passed.
// noUnusedLocals / noUnusedParameters passed.
// Scene generation passed at 240, 288 and 300 frames.
// 69 shapes / 434 animation tracks.
// Continuous geometry containment passed.
// Traveling-wave phase-order validation passed.
// No scaling or placement correction required.
// SVG approximation inspected.
//
// Actual Rive runtime rendering remains unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type P = NonNullable<ShapeSpec["points"]>[number];
type G = NonNullable<SceneSpec["groups"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;

type Prop =
  | "x"
  | "y"
  | "rotation"
  | "scaleX"
  | "scaleY"
  | "opacity";

type Motion = (f: number) => number;
type V = { x: number; y: number };
type A = [number, number, number, number];

const BASE = 288;
const FPS = 60;
const FLOOR = 81;

const K = 0.5523;
const D = Math.PI / 180;
const TAU = 2 * Math.PI;

// ============================================================
// MATERIAL PALETTE — RETAINED
// ============================================================

const C = {
  ink: "#39272B",
  dark: "#2B2026",

  deep: "#503037",
  shade: "#684047",
  back: "#885442",
  mid: "#AA6B4C",
  light: "#C58B60",
  tip: "#E1AD7A",
  glint: "#F1C99A",

  skin: "#E6AA72",
  skinDark: "#B87851",
  skinLight: "#F7D5A1",
  glow: "#FFEBC9",

  cream: "#F7DFC0",
  creamDark: "#E5BD8C",
  creamLight: "#FFF2D9",

  ear: "#D98D80",
  earDark: "#B56F5A",
  earLight: "#F4B39F",

  paw: "#D4976C",
  pawDark: "#A56850",
  pawLight: "#F0C397",

  blush: "#E58C83",
  blushLight: "#F3B7A2",

  nose: "#281F26",
  noseMid: "#4B353B",
  noseLight: "#82605E",

  eye: "#251D24",
  eyeMid: "#483238",
  eyeLight: "#A67661",

  white: "#FFFDF5"
} as const;

const W = {
  outer: 3.4,
  inner: 2.35,
  detail: 1.7,
  hair: 1.25
};

// ============================================================
// NUMERIC UTILITIES
// ============================================================

const clamp = (x: number, a: number, b: number): number =>
  Math.max(a, Math.min(b, x));

const wrap = (f: number): number =>
  ((f % BASE) + BASE) % BASE;

const ease = (x: number): number => {
  const t = clamp(x, 0, 1);
  return t * t * t * (10 + t * (-15 + 6 * t));
};

const bump = (
  f: number,
  a: number,
  b: number,
  c: number
): number =>
  f <= a || f >= c
    ? 0
    : f <= b
      ? ease((f - a) / (b - a))
      : 1 - ease((f - b) / (c - b));

const pulse = (
  f: number,
  a: number,
  b: number,
  c: number
): number =>
  f <= a || f >= c
    ? 0
    : f <= b
      ? 1 - Math.pow(1 - (f - a) / (b - a), 3)
      : 1 - ease((f - b) / (c - b));

function recoil(
  f: number,
  a: number,
  n: number,
  cycles: number
): number {
  const t = (f - a) / n;

  return t <= 0 || t >= 1
    ? 0
    : ease(t * 12) *
      (1 - ease((t - 0.72) / 0.28)) *
      Math.exp(-2.1 * t) *
      Math.sin(TAU * cycles * t);
}

// ============================================================
// GROUNDED BODY MOTION — ROUND 6 RETAINED
// ============================================================

function load(f: number): number {
  f = wrap(f);

  return (
    1 +
    0.011 * Math.sin(TAU * f / 144) -

    0.078 * bump(f, 24, 46, 58) +
    0.071 * bump(f, 48, 68, 91) -

    0.029 * bump(f, 84, 98, 117) +
    0.014 * bump(f, 108, 122, 141) -

    0.045 * bump(f, 166, 185, 197) +
    0.045 * bump(f, 190, 208, 232) -

    0.016 * bump(f, 226, 239, 257)
  );
}

const curious = (f: number): number =>
  bump(wrap(f), 43, 70, 108) +
  0.72 * bump(wrap(f), 184, 208, 246);

const gather = (f: number): number =>
  bump(wrap(f), 24, 46, 58) +
  0.58 * bump(wrap(f), 166, 185, 198);

const sniff = (f: number): number => {
  f = wrap(f);

  return (
    0.92 * pulse(f, 54, 60, 66) +
    pulse(f, 68, 73, 81) +
    0.62 * pulse(f, 84, 89, 97) +

    0.83 * pulse(f, 194, 200, 207) +
    0.65 * pulse(f, 213, 218, 226)
  );
};

// ============================================================
// ROUND 7: INDIVIDUAL TRAVELING-WAVE RESPONSE
// ============================================================
//
// Spatial delays and distal delays are independent.
//
// Spatial delays:
//   0, 6, 12, 18, 24, 30, 36, 42, 48 frames.
//
// Outer quill distal lag:
//   13 frames.
//
// Inner quill distal lag:
//   7 frames.
//
// The traveling impulse is narrower than round 6.
// Therefore neighboring quills overlap in motion
// without all reaching their maximum displacement
// simultaneously.

const OUTER_LAG = 13;
const INNER_LAG = 7;

function wave(f: number, delay: number): number {
  f = wrap(f - delay);

  return (
    -0.10 * bump(f, 31, 40, 46) +

    bump(f, 48, 59, 73) +

    0.22 * recoil(f, 72, 29, 1.6) +

    0.62 * bump(f, 162, 173, 187) +

    0.18 * recoil(f, 186, 24, 1.4)
  );
}

// ============================================================
// ROUND 7: CONTINUOUS MULTISTAGE BLINK
// ============================================================
//
// Monotone cubic Hermite interpolation.
//
// Unlike independent smoothstep interpolation between
// every intermediate pose, interior stages retain
// a continuous nonzero velocity where appropriate.
//
// Harmonic-mean tangents prevent aperture overshoot.
//
// Aperture stages:
//   Open             1.00
//   Anticipation     0.88
//   Three-quarter    0.68
//   Half-open        0.46
//   Narrow           0.21
//   Closed           0.045
//   Closed hold      0.045
//   Early reopening  0.28
//   Half reopening   0.68
//   Open             1.00
//
// The second blink remains fully closed at f144.

const BLINKS = [
  [33, 44, 47, 60],
  [132, 144, 149, 164],
  [238, 249, 252, 265]
];

function blink(f: number): number {
  f = wrap(f);

  for (const [a, c, h, b] of BLINKS) {
    if (f < a || f > b) {
      continue;
    }

    const stages = [
      [a, 1],
      [a + 3, 0.88],
      [c - 6, 0.68],
      [c - 4, 0.46],
      [c - 2, 0.21],
      [c, 0.045],
      [h, 0.045],
      [h + 3, 0.28],
      [h + 6, 0.68],
      [b, 1]
    ];

    const slope = (i: number): number => {
      if (i === 0 || i === stages.length - 1) {
        return 0;
      }

      const [t, v] = stages[i];
      const [l, u] = stages[i - 1];
      const [r, w] = stages[i + 1];

      const m = (v - u) / (t - l);
      const n = (w - v) / (r - t);

      return m * n <= 0
        ? 0
        : 2 * m * n / (m + n);
    };

    for (let i = 1; i < stages.length; i++) {
      const [t, v] = stages[i];
      const [t0, v0] = stages[i - 1];

      if (f <= t) {
        const dt = t - t0;
        const u = (f - t0) / dt;

        const u2 = u * u;
        const u3 = u2 * u;

        return clamp(
          (2 * u3 - 3 * u2 + 1) * v0 +
          (u3 - 2 * u2 + u) * dt * slope(i - 1) +
          (-2 * u3 + 3 * u2) * v +
          (u3 - u2) * dt * slope(i),
          0.045,
          1
        );
      }
    }
  }

  return 1;
}

// ============================================================
// MIRRORED CUBIC GEOMETRY
// ============================================================
//
// Ordinary vertices have equal incoming and outgoing
// tangent lengths.
//
// Ellipses:
//   four cubic anchors,
//   handle coefficient = 0.5523.
//
// Only intentional quill tips have zero-length handles.

const sm = (
  x: number,
  y: number,
  rotation: number,
  distance: number
): P => ({
  x,
  y,
  cubic: {
    rotation,
    distance
  }
});

const contour = (a: A[]): P[] =>
  a.map(p => sm(...p));

const ellipse = (rx: number, ry: number): P[] =>
  contour([
    [0, -ry, 0, K * rx],
    [rx, 0, 90, K * ry],
    [0, ry, 180, K * rx],
    [-rx, 0, -90, K * ry]
  ]);

// Canonical writer-compatible vertex references.
// All authored polygons use subpath zero.

const vt = (s: string, i: number): string =>
  `${s}#p0_${i}`;

// ============================================================
// PAINT HELPERS
// ============================================================

function grad(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: [number, string][],
  type: "linear" | "radial" = "linear"
): Fill {
  return {
    gradient: {
      type,
      start: { x: x1, y: y1 },
      end: { x: x2, y: y2 },
      stops: stops.map(([position, color]) => ({
        position,
        color
      }))
    }
  };
}

const stroke = (
  thickness = W.outer,
  color: string = C.ink
): NonNullable<ShapeSpec["stroke"]> => ({
  color,
  thickness,
  cap: "round",
  join: "round"
});

const honey = (h: number): Fill =>
  grad(
    -h * 0.25, -h * 0.48,
    h * 0.28, h * 0.48,
    [
      [0, C.glow],
      [0.27, C.skinLight],
      [0.63, C.skin],
      [1, C.skinDark]
    ]
  );

const ivory = (h: number): Fill =>
  grad(
    -h * 0.22, -h * 0.46,
    h * 0.24, h * 0.50,
    [
      [0, C.creamLight],
      [0.60, C.cream],
      [1, C.creamDark]
    ]
  );

const pawPaint = (h: number): Fill =>
  grad(
    -h * 0.30, -h * 0.45,
    h * 0.30, h * 0.50,
    [
      [0, C.pawLight],
      [0.48, C.paw],
      [1, C.pawDark]
    ]
  );

function mix(a: string, b: string, t: number): string {
  return "#" + [1, 3, 5]
    .map(i =>
      Math.round(
        parseInt(a.slice(i, i + 2), 16) * (1 - t) +
        parseInt(b.slice(i, i + 2), 16) * t
      )
        .toString(16)
        .padStart(2, "0")
    )
    .join("");
}

// ============================================================
// MAIN BUILDER
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  void pal;

  const groups =
    scene.groups ?? (scene.groups = []);

  const shapes =
    scene.shapes ?? (scene.shapes = []);

  const animations =
    scene.animations ?? (scene.animations = []);

  const gs: G[] = [];
  const ss: ShapeSpec[] = [];
  const tracks: TrackSpec[] = [];

  const gm = new Map<string, G>();
  const smap = new Map<string, ShapeSpec>();
  const tm = new Map<string, TrackSpec>();

  const used = new Set([
    ...groups.map(g => g.id),
    ...shapes.map(s => s.id)
  ]);

  const duration = clamp(
    Math.round(
      BASE /
      (
        Number.isFinite(speed) && speed > 0
          ? speed
          : 1
      )
    ),
    240,
    300
  );

  function id(n: string): string {
    const s = `hedgehog-${n}`;

    if (used.has(s)) {
      throw new Error(`Hedgehog: duplicate ${s}`);
    }

    used.add(s);
    return s;
  }

  function g(
    n: string,
    parent: string,
    x = 0,
    y = 0,
    extra: Partial<G> = {}
  ): string {
    const o: G = {
      ...extra,
      id: id(n),
      parent,
      x,
      y
    };

    gs.push(o);
    gm.set(o.id, o);

    return o.id;
  }

  function path(
    n: string,
    parent: string,
    x: number,
    y: number,
    points: P[],
    fill: Fill | string | undefined,
    z: number,
    extra: Partial<ShapeSpec> = {}
  ): string {
    const o: ShapeSpec = {
      id: id(n),
      type: "polygon",
      parent,
      x,
      y,
      z,
      points,
      closed: true,

      ...(fill
        ? {
            fill: typeof fill === "string"
              ? { color: fill }
              : fill
          }
        : {}),

      ...extra
    };

    ss.push(o);
    smap.set(o.id, o);

    return o.id;
  }

  function oval(
    n: string,
    p: string,
    x: number,
    y: number,
    rx: number,
    ry: number,
    fill: Fill | string,
    z: number,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return path(
      n, p, x, y,
      ellipse(rx, ry),
      fill,
      z,
      extra
    );
  }

  function line(
    n: string,
    p: string,
    x: number,
    y: number,
    a: A[],
    z: number,
    color: string = C.ink,
    w: number = W.detail,
    opacity = 1
  ): string {
    return path(
      n, p, x, y,
      contour(a),
      undefined,
      z,
      {
        closed: false,
        stroke: stroke(w, color),
        opacity
      }
    );
  }

  // ==========================================================
  // ANIMATION EMISSION
  // ==========================================================
  //
  // Nonlinear motion functions are evaluated before
  // generating dense piecewise-linear output keys.
  //
  // The terminal key matches the first key exactly.

  function track(
    target: string,
    property: Prop,
    fn: Motion
  ): void {
    const label = `${target}.${property}`;

    if (tm.has(label)) {
      throw new Error(`Hedgehog: duplicate ${label}`);
    }

    const first = fn(0);

    const keyframes = Array.from(
      { length: duration + 1 },
      (_, frame) => ({
        frame,

        value: Math.round(
          (
            frame === duration
              ? first
              : fn(frame * BASE / duration)
          ) * 1e5
        ) / 1e5,

        easing: "linear" as const
      })
    );

    const tr: TrackSpec = {
      target,
      property,
      keyframes
    };

    tm.set(label, tr);
    tracks.push(tr);

    const node =
      gm.get(target) ?? smap.get(target);

    if (node) {
      node[property] = keyframes[0].value;
    }
  }

  function move(
    target: string,
    values: Partial<Record<Prop, Motion>>
  ): void {
    for (const p of [
      "x",
      "y",
      "rotation",
      "scaleX",
      "scaleY",
      "opacity"
    ] as const) {
      const fn = values[p];

      if (fn) {
        track(target, p, fn);
      }
    }
  }

  // ==========================================================
  // MIRRORED VERTEX ANIMATION
  // ==========================================================
  //
  // Only supported x, y and rotation properties
  // are emitted for path vertices.
  //
  // Mirrored handle distances remain constant.

  function vertex(
    s: string,
    i: number,
    fn: (f: number) => V,
    rot?: Motion
  ): void {
    const p = smap.get(s)?.points?.[i];

    if (!p?.cubic) {
      throw new Error(
        `Hedgehog: missing point ${vt(s, i)}`
      );
    }

    track(vt(s, i), "x", f => fn(f).x);
    track(vt(s, i), "y", f => fn(f).y);

    const v = fn(0);

    p.x = Math.round(v.x * 1e5) / 1e5;
    p.y = Math.round(v.y * 1e5) / 1e5;

    if (rot) {
      track(vt(s, i), "rotation", rot);

      p.cubic.rotation =
        Math.round(rot(0) * 1e5) / 1e5;
    }
  }

  // ==========================================================
  // HIERARCHY
  // ==========================================================

  const placement = g("placement", "root");
  const shadow = g("shadow", placement, -5, FLOOR);
  const body = g("body", placement, -3, FLOOR);
  const material = g("material", body);

  const back = g("back", material, -13, -78);
  const chest = g("chest", material, 14, -47);
  const head = g("head", material, 26, -91);

  // ==========================================================
  // GROUND SHADOW — RETAINED
  // ==========================================================

  const shade =
    theme === "dark" ? "#08050B" : "#69504A";

  for (const [i, rx, ry, op] of [
    [0, 83, 11, 0.27],
    [1, 65, 7, 0.25],
    [2, 49, 4, 0.30]
  ]) {
    oval(
      `shadow-${i}`,
      shadow,
      i,
      2 - i,
      rx,
      ry,
      shade,
      i,
      {
        opacity: theme === "dark" ? op : op * 0.48
      }
    );
  }

  // ==========================================================
  // ROUND 7: REBUILT NINE-QUILL DORSAL CONTOUR
  // ==========================================================
  //
  // Nine independently delayed outer quills.
  //
  // Angular positions are ordered clockwise for
  // continuous path generation.
  //
  // Temporal propagation proceeds in the opposite
  // direction, from the crown near the head toward
  // the rear and lower rear.
  //
  // Tuple:
  // [angular center, rest length, spatial delay]
  //
  // Zero-length entries form the hidden smooth
  // front and lower dorsal arc.

  const ring = [
    [-160, 21, 30],
    [-137, 22, 24],
    [-114, 23, 18],
    [ -91, 24, 12],
    [ -68, 22,  6],
    [ -45, 21,  0],

    [ -18,  0,  0],
    [  12,  0,  0],
    [  42,  0,  0],
    [  72,  0,  0],
    [ 102,  0,  0],

    [ 139, 20, 48],
    [ 162, 21, 42],
    [ 180, 22, 36]
  ];

  const rx = 75;
  const ry = 77;

  const e = (a: number): V => ({
    x: rx * Math.cos(a * D),
    y: ry * Math.sin(a * D)
  });

  const tangent = (a: number): number =>
    Math.atan2(
      ry * Math.cos(a * D),
      -rx * Math.sin(a * D)
    ) / D;

  type DynamicPoint = {
    i: number;
    at: (f: number) => V;
    rot?: Motion;
  };

  const outline: P[] = [];
  const dynamic: DynamicPoint[] = [];

  const outerTips: {
    i: number;
    delay: number;
  }[] = [];

  const pushValley = (
    a: number,
    d: number
  ): void => {
    const p = e(a);

    outline.push(
      sm(p.x, p.y, tangent(a), d)
    );
  };

  // ==========================================================
  // CONVEX-ROOT PARAMETRIC FLANK
  // ==========================================================
  //
  // Round 6 used relatively straight intermediate
  // flank regions.
  //
  // Round 7 changes the complete radial profile:
  //
  //   p(t) = t² * (1 + bias * (1 - t))
  //
  // Larger bias values move the intermediate
  // shoulders outward.
  //
  // At the valley:
  //   p(0)  = 0
  //   p'(0) = 0
  //
  // Therefore each root remains tangent to the
  // underlying dorsal ellipse.
  //
  // Three intermediate anchors per flank preserve
  // the curvature rather than approximating it
  // with long near-straight edges.
  //
  // The angular deformation grows quadratically
  // toward the distal tip.
  //
  // Length excursions remain small.

  function flank(
    a: number,
    v: number,
    l: number,
    delay: number,
    t: number,
    f: number
  ): {
    p: V;
    derivative: V;
  } {
    const r = wave(f, delay);
    const late = wave(f - OUTER_LAG, delay);

    const shift =
      -1.0 - 2.2 * r - 3.4 * late;

    const q = t * (1.60 - 0.60 * t);
    const dq = 1.60 - 1.20 * t;

    const theta =
      (
        v +
        (a - v) * q +
        shift * t * t
      ) * D;

    const dtheta =
      (
        (a - v) * dq +
        2 * shift * t
      ) * D;

    const bias =
      v < a ? 1.45 : 1.12;

    const profile =
      t * t * (1 + bias * (1 - t));

    const dp =
      2 * t +
      bias * (2 * t - 3 * t * t);

    const h =
      l + 0.65 * r + 1.15 * late;

    const xrad = rx + h * profile;
    const yrad = ry + h * profile;

    const dr = h * dp;

    return {
      p: {
        x: xrad * Math.cos(theta),
        y: yrad * Math.sin(theta)
      },

      derivative: {
        x:
          dr * Math.cos(theta) -
          xrad * Math.sin(theta) * dtheta,

        y:
          dr * Math.sin(theta) +
          yrad * Math.cos(theta) * dtheta
      }
    };
  }

  // ==========================================================
  // SINGLE CONTINUOUS DORSAL PATH
  // ==========================================================
  //
  // Each active quill contributes:
  //
  // Shared root valley.
  // Three ascending smooth shoulders.
  // One sharp terminal point.
  // Three descending smooth shoulders.
  //
  // Neighboring quills share a root valley.
  //
  // Ordinary anchors use analytic tangent directions.
  // Only the distal point has zero-length handles.

  for (let j = 0; j < ring.length; j++) {
    const [a, l, delay] = ring[j];

    const prev =
      ring[(j + ring.length - 1) % ring.length];

    const next =
      ring[(j + 1) % ring.length];

    if (!l) {
      pushValley(a, 10);
      continue;
    }

    const v0 = (
      prev[0] -
      (j === 0 ? 360 : 0) +
      a
    ) / 2;

    const v1 = (
      next[0] +
      (j === ring.length - 1 ? 360 : 0) +
      a
    ) / 2;

    pushValley(v0, 2.5);

    function shoulder(
      v: number,
      t: number,
      reverse: boolean
    ): void {
      const at = (f: number): V =>
        flank(a, v, l, delay, t, f).p;

      const raw = (f: number): number => {
        const d =
          flank(a, v, l, delay, t, f).derivative;

        return (
          Math.atan2(d.y, d.x) / D +
          (reverse ? 180 : 0)
        );
      };

      const r0 = raw(0);

      // Prevent artificial full-turn interpolation.

      const rot = (f: number): number =>
        r0 +
        ((raw(f) - r0 + 540) % 360) -
        180;

      const p = at(0);

      const d =
        flank(a, v, l, delay, t, 0).derivative;

      const i = outline.length;

      outline.push(
        sm(
          p.x,
          p.y,
          r0,
          Math.hypot(d.x, d.y) * 0.085
        )
      );

      dynamic.push({
        i,
        at,
        rot
      });
    }

    // Rebuilt convex proximal flank.

    shoulder(v0, 0.25, false);
    shoulder(v0, 0.50, false);
    shoulder(v0, 0.75, false);

    // Intentionally sharp terminal tip.

    const at = (f: number): V =>
      flank(a, v0, l, delay, 1, f).p;

    const tip = at(0);
    const i = outline.length;

    outline.push(
      sm(tip.x, tip.y, 0, 0)
    );

    dynamic.push({ i, at });
    outerTips.push({ i, delay });

    // Rebuilt descending flank.

    shoulder(v1, 0.75, true);
    shoulder(v1, 0.50, true);
    shoulder(v1, 0.25, true);

    // Adjacent active quills share their root.
    // A terminal valley is required only when the
    // next section is a smooth non-quill arc.

    if (!next[1]) {
      pushValley(v1, 2.5);
    }
  }

  const dorsal = path(
    "back-core",
    back,
    0,
    0,
    outline,

    grad(
      -43, -68,
      47, 73,
      [
        [0, C.light],
        [0.27, C.mid],
        [0.64, C.back],
        [1, C.deep]
      ]
    ),

    20,

    {
      stroke: stroke()
    }
  );

  for (const d of dynamic) {
    vertex(
      dorsal,
      d.i,
      d.at,
      d.rot
    );
  }

  // ==========================================================
  // DORSAL MATERIAL VOLUME
  // ==========================================================

  oval(
    "back-underside",
    back,
    -5,
    22,
    58,
    43,

    grad(
      -22, -32,
      15, 42,
      [
        [0, C.back],
        [1, C.deep]
      ]
    ),

    21,

    {
      opacity: 0.20
    }
  );

  oval(
    "dorsal-light",
    back,
    -17,
    -34,
    36,
    21,
    C.glint,
    22,

    {
      opacity: 0.10,
      rotation: -25
    }
  );

  // ==========================================================
  // ROUND 7: NINE ELONGATED INTERNAL QUILLS
  // ==========================================================
  //
  // The thirteen rounded internal volumes from
  // round 6 are replaced by nine narrower quills.
  //
  // Length:
  //   26–32 units.
  //
  // Width:
  //   9–11 units.
  //
  // Their staggered positions form visible rows.
  //
  // Each quill is independently shaded along its
  // long axis.
  //
  // No outline strokes.
  // No circular highlight.
  // No independent root-shadow shape.
  // No chevron decoration.
  //
  // Tuple:
  // [x, y, rotation, length, width, delay, tone]

  const rows = [
    [ -9, 48, -123, 26, 10, 48, 0.20],

    [-25, 30, -116, 27, 10, 42, 0.28],
    [ -4, 29, -111, 30, 11, 36, 0.36],

    [-33, 13,  -90, 27, 10, 30, 0.46],
    [-10, 11,  -94, 32, 11, 24, 0.54],

    [-33, -7,  -58, 27, 10, 18, 0.64],
    [-10, -9,  -65, 32, 11, 12, 0.70],

    [-32,-24,  -28, 27,  9,  6, 0.78],
    [ -8,-29,  -38, 31, 10,  0, 0.75]
  ];

  // ==========================================================
  // NEW ELONGATED CONE GEOMETRY
  // ==========================================================
  //
  // Eight mirrored cubic anchors.
  //
  // Root depth is reduced to avoid a bulbous
  // rounded shadow at the proximal end.
  //
  // The long flanks converge gradually.
  //
  // The only sharp anchor is index 4.

  function cone(
    l: number,
    w: number,
    s: number
  ): A[] {
    return [
      [
        0,
        w * 0.20,
        180,
        w * 0.22
      ],

      [
        -w * 0.46,
        0,
        -108,
        w * 0.16
      ],

      [
        -w * 0.43,
        -l * 0.22,
        -86,
        l * 0.09
      ],

      [
        -w * 0.25 + s * 0.45,
        -l * 0.57,
        -77,
        l * 0.12
      ],

      [
        s,
        -l,
        0,
        0
      ],

      [
        w * 0.18 + s * 0.50,
        -l * 0.62,
        78,
        l * 0.12
      ],

      [
        w * 0.40,
        -l * 0.23,
        87,
        l * 0.09
      ],

      [
        w * 0.46,
        0,
        110,
        w * 0.16
      ]
    ];
  }

  rows.forEach(
    ([x, y, a, l, w, delay, tone], j) => {
      const q = g(
        `quill-middle-${j}`,
        back,
        x,
        y,
        {
          rotation: a
        }
      );

      const z = 30 + j;

      const anchors =
        cone(l, w, -1.5);

      const rootColor = mix(
        C.back,
        C.deep,
        0.18 + tone * 0.13
      );

      const tipColor = mix(
        C.light,
        C.glint,
        0.40 + tone * 0.25
      );

      // Long-axis material shading.
      //
      // The warm highlight extends along the narrow
      // surface rather than forming a round spot.
      //
      // Root contrast is restrained to avoid
      // dark circular impressions.

      const shell = path(
        `quill-middle-${j}-shell`,
        q,
        0,
        0,

        contour(anchors),

        grad(
          -w * 0.37,
          -l,

          w * 0.36,
          w * 0.15,

          [
            [0, tipColor],
            [0.22, C.tip],

            [
              0.49,
              mix(
                C.mid,
                C.light,
                0.48 + tone * 0.22
              )
            ],

            [0.82, C.back],
            [1, rootColor]
          ]
        ),

        z
      );

      // ======================================================
      // INNER DISTAL DEFORMATION
      // ======================================================
      //
      // Inner quills follow the same spatial order,
      // but use a seven-frame distal delay rather
      // than the thirteen-frame outer delay.
      //
      // Their roots remain embedded.
      //
      // Bending dominates over axial extension.

      anchors.forEach(([x0, y0, rot], i) => {
        const k = Math.pow(
          clamp(-y0 / l, 0, 1),
          1.65
        );

        if (k > 0) {
          vertex(
            shell,
            i,

            f => {
              const r =
                wave(f - INNER_LAG, delay);

              return {
                x: x0 - 5.8 * k * r,
                y: y0 - 0.75 * k * r
              };
            },

            i === 4
              ? undefined
              : f =>
                  rot -
                  9 * k *
                  wave(f - INNER_LAG, delay)
          );
        }
      });

      move(q, {
        rotation: f =>
          a - 18 * wave(f, delay),

        scaleY: f =>
          1 + 0.025 * wave(f, delay),

        scaleX: f =>
          1 - 0.03 * wave(f, delay)
      });
    }
  );

  // ==========================================================
  // BELLY — ROUND 6 RETAINED
  // ==========================================================
  //
  // Eight mirrored cubic anchors per symmetric
  // belly contour.
  //
  // The broad lower arc continues behind the feet.

  const belly = contour([
    [  0, -44,   0, 20],
    [ 34, -32,  47, 14],
    [ 47,   0,  90, 15],
    [ 35,  33, 145, 14],
    [  0,  43, 180, 15],
    [-35,  33, 215, 14],
    [-47,   0, 270, 15],
    [-34, -32, 313, 14]
  ]);

  const bellyIvory = contour([
    [  0, -34,   0, 16],
    [ 27, -25,  47, 12],
    [ 38,   4,  90, 13],
    [ 30,  31, 145, 12],
    [  0,  39, 180, 13],
    [-30,  31, 215, 12],
    [-38,   4, 270, 13],
    [-27, -25, 313, 12]
  ]);

  path(
    "belly-base",
    chest,
    0,
    0,
    belly,
    honey(90),
    65,

    {
      stroke: stroke()
    }
  );

  path(
    "belly-ivory",
    chest,
    0,
    0,
    bellyIvory,

    grad(
      -20, -34,
      19, 40,

      [
        [0, C.creamLight],
        [0.53, C.cream],

        [
          0.83,
          mix(C.cream, C.creamDark, 0.38)
        ],

        [1, C.creamDark]
      ]
    ),

    66
  );

  // ==========================================================
  // SMALL EARS — RETAINED
  // ==========================================================

  const earNear =
    g("ear-near", head, -27, -32);

  const earFar =
    g("ear-far", head, 17, -37);

  for (const [suffix, p, s] of [
    ["near", earNear, 1],
    ["far", earFar, 0.68]
  ] as const) {
    oval(
      `ear-${suffix}-outer`,
      p,
      0,
      0,
      12 * s,
      13 * s,
      honey(27 * s),
      72,

      {
        stroke: stroke(W.inner)
      }
    );

    oval(
      `ear-${suffix}-inner`,
      p,
      0,
      -2 * s,
      8 * s,
      8.5 * s,

      grad(
        -5, -8,
        5, 8,

        [
          [0, C.earLight],
          [0.55, C.ear],
          [1, C.earDark]
        ]
      ),

      72.2,

      {
        stroke: stroke(W.hair, C.earDark)
      }
    );
  }

  // ==========================================================
  // ROUND 7: REBUILT EAR GUARD
  // ==========================================================
  //
  // The new elongated cone geometry is also used
  // for the small foreground quill.
  //
  // Ear size and placement are unchanged.

  path(
    "ear-guard-shell",
    head,
    -38,
    -23,

    contour(
      cone(24, 11, -4)
    ),

    grad(
      -8, -22,
      6, 8,

      [
        [0, C.light],
        [0.42, C.mid],
        [1, C.back]
      ]
    ),

    74,

    {
      stroke: stroke(W.inner)
    }
  );

  // ==========================================================
  // FACE — ROUND 6 RETAINED
  // ==========================================================

  const face = contour([
    [-46,   0, -90, 12],
    [-36, -27, -53, 12],
    [-12, -42,  -5, 14],
    [ 18, -36,  32, 13],
    [ 39, -18,  46, 10],
    [ 56,  -3,  23,  9],

    [ 76,   6,  96,  5.8],
    [ 48,  25, 151, 13],
    [ 12,  39, 174, 15],
    [-18,  36, 205, 13],
    [-39,  20, 250, 11]
  ]);

  const faceId = path(
    "face-shell",
    head,
    0,
    0,
    face,

    grad(
      -28, -38,
      43, 40,

      [
        [0, C.glow],
        [0.26, C.skinLight],
        [0.63, C.skin],
        [1, C.skinDark]
      ]
    ),

    76,

    {
      stroke: stroke()
    }
  );

  const mask = contour([
    [-37,  8, -70,  8],
    [-23, -2,   0,  8],
    [ -3,  5,  15,  8],
    [ 18,  4, -12,  8],
    [ 39,  2,   4,  9],

    [ 69,  7,  95,  4.2],
    [ 44, 20, 151, 10],
    [ 12, 33, 175, 13],
    [-17, 30, 209, 11],
    [-32, 21, 244,  7]
  ]);

  const maskId = path(
    "face-mask",
    head,
    0,
    0,
    mask,
    ivory(54),
    77
  );

  oval(
    "forehead-sheen",
    head,
    -5,
    -28,
    23,
    5.8,
    C.glow,
    78,

    {
      rotation: 9,
      opacity: 0.50
    }
  );

  for (const [i, x, y] of [
    [0, -32, -12],
    [1, -28, -22],
    [2, -36,  -4]
  ]) {
    line(
      `fur-${i}`,
      head,
      x,
      y,

      [
        [-2,  2, -62, 1.7],
        [ 0, -1, -35, 1.7],
        [ 4, -2,   0, 1.4]
      ],

      79,
      C.skinDark,
      W.hair,
      0.44
    );
  }

  // ==========================================================
  // TAPERED NOSE — RETAINED
  // ==========================================================

  const nose =
    g("nose", head, 73, 6);

  path(
    "nose-shell",
    nose,
    0,
    0,

    contour([
      [-10, -3, -53, 2.7],
      [ -4, -6,   0, 3.0],
      [  3, -4,  29, 2.5],
      [  8,  0,  90, 1.6],
      [  3,  4, 149, 2.5],
      [ -4,  6, 180, 2.8],
      [-10,  3, 246, 2.5]
    ]),

    grad(
      -6, -6,
      5, 6,

      [
        [0, C.noseLight],
        [0.24, C.noseMid],
        [0.61, C.nose],
        [1, C.eye]
      ]
    ),

    95,

    {
      stroke: stroke(W.detail, C.dark)
    }
  );

  oval(
    "nose-glint",
    nose,
    -4.2,
    -3.2,
    3.2,
    1.4,
    C.white,
    96,

    {
      rotation: -15,
      opacity: 0.79
    }
  );

  oval(
    "nose-glint-dot",
    nose,
    0.1,
    -2.9,
    0.9,
    0.75,
    C.white,
    96.1,

    {
      opacity: 0.57
    }
  );

  // ==========================================================
  // COMMON SNOUT DEFORMATION — RETAINED
  // ==========================================================

  function dx(x: number, f: number): number {
    return ease((x - 30) / 46) * (
      2.5 * sniff(f) +
      1.2 * curious(f)
    );
  }

  function dy(x: number, f: number): number {
    return -ease((x - 30) / 46) * (
      1.8 * sniff(f) +
      0.45 * curious(f)
    );
  }

  for (const [s, pts] of [
    [faceId, face],
    [maskId, mask]
  ] as const) {
    pts.forEach((p, i) => {
      const x = p.x;
      const y = p.y;

      if (x > 30) {
        vertex(
          s,
          i,

          f => ({
            x: x + dx(x, f),
            y: y + dy(x, f)
          })
        );
      }
    });
  }

  // ==========================================================
  // SINGLE-CUBIC SMILE — RETAINED
  // ==========================================================
  //
  // One expression scalar drives the mouth corner,
  // cheek position, cheek volume and eye narrowing.

  const smile = (f: number): number =>
    0.80 * curious(f) +
    0.20 * sniff(f - 1);

  const mouth = line(
    "smile",
    head,
    0,
    0,

    [
      [33, 15,  48, 12.8],
      [68,  9, -35, 12.8]
    ],

    86,
    C.ink,
    1.9
  );

  vertex(
    mouth,
    0,

    f => ({
      x: 33 - 2.7 * smile(f),
      y: 15 - 4.8 * smile(f)
    }),

    f => 48 + 10 * smile(f)
  );

  vertex(
    mouth,
    1,

    f => ({
      x: 68 + dx(68, f),
      y: 9 + dy(68, f)
    }),

    f => -35 - 5 * smile(f)
  );

  // ==========================================================
  // EYES, BROWS AND CHEEKS
  // ==========================================================

  for (const [suffix, x, y, s, side] of [
    ["near", -15, -1.5, 1.00, -1],
    ["far",   25, -3.0, 0.80,  1]
  ] as const) {
    const er = g(
      `eye-${suffix}`,
      head,
      x,
      y
    );

    const op = g(
      `eye-${suffix}-open`,
      er
    );

    const lid = g(
      `eye-${suffix}-closed`,
      er,
      0,
      1.6,
      {
        opacity: 0
      }
    );

    const pupil = g(
      `eye-${suffix}-pupil`,
      op
    );

    const brow = g(
      `brow-${suffix}`,
      head,
      x,
      y - 15.5 * s
    );

    const cx = side < 0 ? -25 : 39;
    const cy = side < 0 ? 20 : 12;

    const cheek = g(
      `cheek-${suffix}`,
      head,
      cx,
      cy
    );

    // Eye socket.

    oval(
      `eye-${suffix}-rim`,
      op,
      0,
      0,
      7.8 * s,
      10.3 * s,
      C.skinDark,
      88,

      {
        opacity: 0.28
      }
    );

    // Iris.

    oval(
      `eye-${suffix}-iris`,
      op,
      0,
      0,
      6.4 * s,
      9.1 * s,

      grad(
        -4, -9,
        5, 9,

        [
          [0, C.eyeMid],
          [1, C.eyeLight]
        ]
      ),

      89,

      {
        stroke: stroke(W.hair, C.dark)
      }
    );

    // Independent pupil volume.

    oval(
      `eye-${suffix}-shell`,
      pupil,
      0,
      -0.6 * s,
      5.35 * s,
      7.75 * s,
      C.eye,
      89.2
    );

    // Original primary catchlight.

    oval(
      `eye-${suffix}-shine`,
      pupil,
      -2.3 * s,
      -4.4 * s,
      2.2 * s,
      2.8 * s,
      C.white,
      90,

      {
        rotation: -14
      }
    );

    // Original secondary catchlight.

    oval(
      `eye-${suffix}-dot`,
      pupil,
      2.1 * s,
      0.5 * s,
      1.05 * s,
      1.1 * s,
      C.white,
      90.1,

      {
        opacity: 0.78
      }
    );

    // ========================================================
    // CONTINUOUS EYELID CONTOUR
    // ========================================================

    const lidPath = line(
      `eye-${suffix}-lid`,
      lid,
      0,
      0,

      [
        [-6 * s, -s,      43, 2.8 * s],
        [ 0,      2.5 * s, 0, 2.9 * s],
        [ 6 * s, -s,     -43, 2.7 * s]
      ],

      91,
      C.dark,
      2.4 * s
    );

    // Eyebrow.

    line(
      `brow-${suffix}-arc`,
      brow,
      0,
      0,

      [
        [-6 * s,  s,       -38, 2.7 * s],
        [ 0,     -2.7 * s,   0, 2.8 * s],
        [ 6 * s,  0.2 * s,  34, 2.6 * s]
      ],

      92,
      C.ink,
      1.9 * s,
      0.78
    );

    // Soft cheek volume.

    oval(
      `cheek-${suffix}-soft`,
      cheek,
      0,
      0,
      11.6 * s,
      6.5 * s,

      grad(
        -2, -1,
        11 * s, 0,

        [
          [0, C.blush],
          [0.65, C.blushLight],
          [1, C.cream]
        ],

        "radial"
      ),

      82,

      {
        opacity: 0.68,
        rotation: side < 0 ? -13 : 11
      }
    );

    const core = oval(
      `cheek-${suffix}-core`,
      cheek,
      0,
      0,
      7 * s,
      3.5 * s,
      C.blush,
      82.1,

      {
        opacity: 0.26
      }
    );

    if (side < 0) {
      for (const [i, xx, yy, r] of [
        [0,  7.0,  0.0, 1.00],
        [1, 11.0, -2.4, 0.75],
        [2,  9.5,  3.3, 0.85]
      ]) {
        oval(
          `freckle-${i}`,
          cheek,
          xx,
          yy,
          r,
          r,
          C.skinDark,
          83,

          {
            opacity: 0.55
          }
        );
      }
    }

    // ========================================================
    // UNIFIED EXPRESSION CONTROL
    // ========================================================

    const lift = smile;

    const aperture = (f: number): number =>
      blink(f) * (1 - 0.25 * lift(f));

    const closed = (f: number): number =>
      1 - ease(
        (blink(f) - 0.055) / 0.30
      );

    const lidVisible = (f: number): number =>
      1 - ease(
        (blink(f) - 0.42) / 0.48
      );

    // ========================================================
    // ROUND 7: EXTRA INTERMEDIATE EYELID STAGE
    // ========================================================
    //
    // The upper lid begins morphing earlier.
    //
    // At aperture 0.46, the lid has completed
    // 35% of its shape transition.
    //
    // The remaining 65% of the transition takes
    // place through the narrow opening and final
    // closure stages.
    //
    // The original fully closed smiling contour
    // remains unchanged.

    const lidProgress = (f: number): number => {
      const b = blink(f);

      return b > 0.46
        ? 0.35 * (
            1 - ease((b - 0.46) / 0.42)
          )
        : 0.35 + 0.65 * (
            1 - ease((b - 0.045) / 0.415)
          );
    };

    for (const [
      i,
      xx,
      yy,
      rr,
      midY,
      midR
    ] of [
      [0, -6, -1,    43, -0.2, -38],
      [1,  0,  2.5,   0, -5.1,   0],
      [2,  6, -1,   -43, -0.2,  38]
    ]) {
      vertex(
        lidPath,
        i,

        f => ({
          x: xx * s,

          y:
            s * (
              midY +
              (yy - midY) * lidProgress(f)
            )
        }),

        f =>
          midR +
          (rr - midR) * lidProgress(f)
      );
    }

    // Open-eye aperture.

    move(op, {
      scaleY: f =>
        Math.max(0.035, aperture(f)),

      scaleX: f =>
        1 + 0.09 * lift(f),

      opacity: f =>
        1 - closed(f),

      y: f =>
        1.5 * (
          1 - Math.min(1, blink(f))
        )
    });

    // Continuous upper-lid appearance.

    move(lid, {
      opacity: lidVisible,

      scaleX: f =>
        1 + 0.09 * lift(f),

      y: f =>
        1.6 * (
          1 - Math.min(1, blink(f))
        )
    });

    // Independent gaze and pupil volume.

    move(pupil, {
      scaleX: f =>
        1 +
        0.12 * curious(f) -
        0.10 * gather(f),

      scaleY: f =>
        1 +
        0.09 * curious(f) -
        0.09 * gather(f),

      x: f =>
        0.65 * s * curious(f),

      y: f =>
        -0.35 * s * curious(f)
    });

    move(brow, {
      y: f =>
        y -
        15.5 * s -
        3.2 * curious(f) +
        1.2 * gather(f),

      rotation: f =>
        side * (
          7 * curious(f) -
          5 * gather(f)
        )
    });

    // Smile-synchronized cheek movement.

    move(cheek, {
      y: f =>
        cy - 4.0 * lift(f),

      x: f =>
        cx +
        (side < 0 ? 0.7 : -1.4) * lift(f),

      scaleX: f =>
        1 + 0.15 * lift(f),

      scaleY: f =>
        1 + 0.13 * lift(f)
    });

    track(
      core,
      "opacity",

      f => 0.26 + 0.20 * lift(f)
    );
  }

  // ==========================================================
  // FOREPAWS — ROUND 6 RETAINED
  // ==========================================================

  for (const [suffix, x, y, s, side] of [
    ["L", -16, -29, 1.00, -1],
    ["R",  42, -30, 0.87,  1]
  ] as const) {
    const p = g(
      `paw-${suffix}`,
      material,
      x,
      y
    );

    oval(
      `paw-${suffix}-shell`,
      p,
      0,
      0,
      11 * s,
      16 * s,
      pawPaint(34),
      100,

      {
        stroke: stroke(W.inner),
        rotation: side * 9
      }
    );

    oval(
      `paw-${suffix}-light`,
      p,
      -4 * s,
      -6 * s,
      4 * s,
      6 * s,
      C.glow,
      101,

      {
        opacity: 0.36,
        rotation: 24
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `paw-${suffix}-toe-${i}`,
        p,
        (i * 5 - 3) * s,
        11 * s,

        [
          [0,       -2.5 * s,  75, 1.2 * s],
          [0.7 * s,  0,        90, 1.2 * s],
          [0,        2.5 * s, 112, 1.1 * s]
        ],

        102,
        C.ink,
        W.hair,
        0.58
      );
    }

    move(p, {
      rotation: f =>
        side * (
          1.2 * Math.sin(TAU * f / BASE) +
          5.2 * curious(f - 3) -
          1.7 * gather(f)
        ),

      y: f =>
        y - 2.1 * curious(f - 4)
    });
  }

  // ==========================================================
  // GROUNDED FEET — ROUND 6 RETAINED
  // ==========================================================
  //
  // The feet are children of body rather than
  // material, preserving the grounded contact
  // point during vertical squash and stretch.

  for (const [suffix, x, s] of [
    ["L", -28, 1.00],
    ["R",  42, 0.91]
  ] as const) {
    const p = g(
      `foot-${suffix}`,
      body,
      x,
      -10
    );

    oval(
      `foot-${suffix}-shell`,
      p,
      0,
      0,
      20 * s,
      10 * s,
      pawPaint(24),
      69,

      {
        stroke: stroke(W.inner)
      }
    );

    oval(
      `foot-${suffix}-light`,
      p,
      -5 * s,
      -4 * s,
      10 * s,
      2.8 * s,
      C.glow,
      70,

      {
        opacity: 0.40,
        rotation: -8
      }
    );

    for (let i = 0; i < 2; i++) {
      line(
        `foot-${suffix}-toe-${i}`,
        p,
        (i * 6 - 1) * s,
        2 * s,

        [
          [0, -3 * s,  75, 1.5 * s],
          [s,  0,      90, 1.5 * s],
          [0,  3 * s, 115, 1.4 * s]
        ],

        71,
        C.ink,
        W.hair,
        0.58
      );
    }

    track(
      p,
      "scaleX",

      f => 1 + (1 - load(f)) * 0.25
    );
  }

  // ==========================================================
  // PRIMARY BODY TRANSFORMS
  // ==========================================================

  move(material, {
    scaleY: load,

    scaleX: f =>
      Math.pow(load(f), -0.58)
  });

  move(body, {
    x: f =>
      -3 +
      0.85 * Math.sin(TAU * f / BASE) +
      1.6 * curious(f) -
      0.8 * gather(f)
  });

  // ==========================================================
  // ROUND 7: REDUCED GLOBAL DORSAL ROTATION
  // ==========================================================
  //
  // Large whole-back rotation can visually mask
  // the individual delayed quill responses.
  //
  // Reduce the shared rotation while retaining
  // breathing and secondary recoil.

  move(back, {
    x: f =>
      -13 - 1.3 * curious(f - 3),

    rotation: f =>
      -0.35 * Math.sin(TAU * f / BASE) -
      0.55 * curious(f - 5) +
      0.45 * recoil(wrap(f), 85, 45, 2.2)
  });

  move(chest, {
    scaleY: f =>
      1 + 0.014 * Math.sin(TAU * f / 144),

    scaleX: f =>
      1 + 0.018 * gather(f),

    y: f =>
      -47 - 0.8 * curious(f - 2)
  });

  // ==========================================================
  // HEAD FOLLOW-THROUGH — RETAINED
  // ==========================================================

  move(head, {
    x: f =>
      26 -
      2.1 * gather(f) +
      3.4 * curious(f),

    y: f =>
      -91 +
      2.2 * gather(f) -
      2.6 * curious(f),

    rotation: f =>
      -3.6 * gather(f) +
      3.5 * curious(f) -
      1.4 * bump(wrap(f), 88, 99, 116)
  });

  // ==========================================================
  // NOSE TWITCH — RETAINED
  // ==========================================================

  move(nose, {
    x: f =>
      73 +
      dx(73, f) +
      0.55 * sniff(f - 1),

    y: f =>
      6 +
      dy(73, f) -
      0.65 * sniff(f - 1),

    rotation: f =>
      -8.2 * sniff(f - 1),

    scaleX: f =>
      1 + 0.095 * sniff(f - 1),

    scaleY: f =>
      1 - 0.12 * sniff(f - 1)
  });

  // ==========================================================
  // EAR FOLLOW-THROUGH — RETAINED
  // ==========================================================

  track(
    earNear,
    "rotation",

    f =>
      -2.3 * gather(f - 3) +
      5 * curious(f - 8)
  );

  track(
    earFar,
    "rotation",

    f => -3.1 * curious(f - 11)
  );

  // ==========================================================
  // SHADOW RESPONSE — RETAINED
  // ==========================================================

  move(shadow, {
    x: f =>
      -5 +
      0.45 * Math.sin(TAU * f / BASE) +
      0.8 * curious(f),

    scaleX: f =>
      1 + (1 - load(f)) * 0.54,

    scaleY: f =>
      1 + (1 - load(f)) * 0.20
  });

  // ==========================================================
  // ROUND 7: TRAVELING-WAVE REGRESSION TEST
  // ==========================================================
  //
  // Validate actual emitted local quill-tip tracks.
  //
  // Body squash/stretch and shared dorsal rotation
  // cannot satisfy this test.
  //
  // Every successive quill must reach its maximum
  // displacement later than the preceding quill.
  //
  // Round 6 used a ten-unit displacement threshold.
  //
  // Round 7 intentionally replaces that requirement
  // with ordered peak timing and a five-unit minimum
  // crown contrast at the reference review pose.
  //
  // The objective is a traveling wave rather than
  // maximum simultaneous deformation.

  const peaks = outerTips
    .slice()
    .sort((a, b) => a.delay - b.delay)
    .map(t => {
      const tx = tm.get(
        `${vt(dorsal, t.i)}.x`
      )!;

      const ty = tm.get(
        `${vt(dorsal, t.i)}.y`
      )!;

      const d = (i: number): number =>
        Math.hypot(
          tx.keyframes[i].value! -
          tx.keyframes[0].value!,

          ty.keyframes[i].value! -
          ty.keyframes[0].value!
        );

      let peak = 0;

      for (
        let i = 1;
        i <= Math.round(140 * duration / BASE);
        i++
      ) {
        if (d(i) > d(peak)) {
          peak = i;
        }
      }

      return {
        peak,

        review: d(
          Math.round(72 * duration / BASE)
        )
      };
    });

  if (
    peaks.length !== 9 ||

    peaks.some(
      (p, i) =>
        i > 0 &&
        p.peak <= peaks[i - 1].peak
    ) ||

    peaks[0].review < 5
  ) {
    throw new Error(
      "Hedgehog: insufficient traveling quill contrast"
    );
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================

  for (const t of tracks) {
    const m =
      /^(.*)#p0_(\d+)$/.exec(t.target);

    if (m) {
      if (
        !smap
          .get(m[1])
          ?.points?.[Number(m[2])]
          ?.cubic ||

        ![
          "x",
          "y",
          "rotation"
        ].includes(t.property)
      ) {
        throw new Error(
          `Hedgehog: invalid vertex ${t.target}`
        );
      }
    } else if (
      t.target.includes("#p") ||

      !(
        gm.has(t.target) ||
        smap.has(t.target)
      )
    ) {
      throw new Error(
        `Hedgehog: invalid target ${t.target}`
      );
    }

    if (
      t.keyframes.length !== duration + 1 ||

      t.keyframes[0].value !==
        t.keyframes[duration].value ||

      t.keyframes.some(
        (k, i) =>
          k.frame !== i ||

          !Number.isFinite(k.value) ||

          (
            (
              t.property === "scaleX" ||
              t.property === "scaleY"
            ) &&
            k.value! <= 0
          ) ||

          (
            t.property === "opacity" &&
            (
              k.value! < 0 ||
              k.value! > 1
            )
          )
      )
    ) {
      throw new Error(
        `Hedgehog: invalid track ${t.target}.${t.property}`
      );
    }
  }

  // Validate every authored cubic anchor.

  for (const s of ss) {
    for (const p of s.points!) {
      if (
        !p.cubic ||

        !Number.isFinite(p.cubic.distance) ||
        p.cubic.distance! < 0 ||

        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||

        !Number.isFinite(p.cubic.rotation)
      ) {
        throw new Error(
          `Hedgehog: invalid geometry ${s.id}`
        );
      }
    }
  }

  // ==========================================================
  // CONTINUOUS-TIME INTERVAL ARITHMETIC
  // ==========================================================
  //
  // Bounds account for:
  //
  // - animated group transformations,
  // - animated path vertex positions,
  // - animated mirrored tangent rotations,
  // - cubic control-point excursions,
  // - inherited stroke thickness.
  //
  // Each half-frame interval remains inside one
  // piecewise-linear keyframe interval.

  type I = [number, number];

  type IV = {
    x: I;
    y: I;
  };

  type B = {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };

  const interval = (
    a: number,
    b = a
  ): I => [
    Math.min(a, b),
    Math.max(a, b)
  ];

  const add = (a: I, b: I): I => [
    a[0] + b[0],
    a[1] + b[1]
  ];

  const mul = (a: I, b: I): I => {
    const v = [
      a[0] * b[0],
      a[0] * b[1],
      a[1] * b[0],
      a[1] * b[1]
    ];

    return [
      Math.min(...v),
      Math.max(...v)
    ];
  };

  const scale = (a: I, k: number): I =>
    mul(a, interval(k));

  const mid = (a: IV, b: IV): IV => ({
    x: scale(add(a.x, b.x), 0.5),
    y: scale(add(a.y, b.y), 0.5)
  });

  function sin(a: I): I {
    let l = Math.min(
      Math.sin(a[0]),
      Math.sin(a[1])
    );

    let h = Math.max(
      Math.sin(a[0]),
      Math.sin(a[1])
    );

    for (
      let k = Math.ceil(
        (a[0] - Math.PI / 2) / Math.PI
      );

      k <= Math.floor(
        (a[1] - Math.PI / 2) / Math.PI
      );

      k++
    ) {
      const v = k % 2 === 0 ? 1 : -1;

      l = Math.min(l, v);
      h = Math.max(h, v);
    }

    return [l, h];
  }

  // ==========================================================
  // EMITTED KEYFRAME EVALUATION
  // ==========================================================

  function value(
    target: string,
    p: Prop,
    f: number,
    fallback: number
  ): number {
    const t = tm.get(`${target}.${p}`);

    if (!t) {
      return fallback;
    }

    const i = Math.floor(f);
    const j = Math.min(i + 1, duration);

    const a = t.keyframes[i].value!;
    const b = t.keyframes[j].value!;

    return a + (b - a) * (f - i);
  }

  // ==========================================================
  // CONSERVATIVE CONTINUOUS GEOMETRY BOUNDS
  // ==========================================================

  function bounds(a: number, b: number): {
    box: B;
    height: number;
  } {
    const box: B = {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity
    };

    let top = Infinity;
    let bottom = -Infinity;

    const range = (
      id: string,
      p: Prop,
      v: number
    ): I =>
      interval(
        value(id, p, a, v),
        value(id, p, b, v)
      );

    const cache = new Map<
      string,
      {
        x: I;
        y: I;
        sx: I;
        sy: I;
        co: I;
        si: I;
      }
    >();

    function xf(o: G | ShapeSpec) {
      let m = cache.get(o.id);

      if (!m) {
        const r = scale(
          range(
            o.id,
            "rotation",
            o.rotation ?? 0
          ),
          D
        );

        m = {
          x: range(o.id, "x", o.x),
          y: range(o.id, "y", o.y),

          sx: range(
            o.id,
            "scaleX",
            o.scaleX ?? 1
          ),

          sy: range(
            o.id,
            "scaleY",
            o.scaleY ?? 1
          ),

          co: sin(
            add(r, interval(Math.PI / 2))
          ),

          si: sin(r)
        };

        cache.set(o.id, m);
      }

      return m;
    }

    for (const s of ss) {
      const chain = [xf(s)];

      for (
        let p = s.parent;
        p && p !== "root";
      ) {
        const n = gm.get(p)!;

        chain.push(xf(n));
        p = n.parent;
      }

      const pad =
        (s.stroke?.thickness ?? 0) *
        0.60 *

        Math.max(
          1,

          chain.reduce(
            (k, m) =>
              k *
              Math.max(
                Math.abs(m.sx[0]),
                Math.abs(m.sx[1]),
                Math.abs(m.sy[0]),
                Math.abs(m.sy[1])
              ),
            1
          )
        ) +

        0.05;

      function world(p: IV): IV {
        for (const m of chain) {
          const x = mul(p.x, m.sx);
          const y = mul(p.y, m.sy);

          p = {
            x: add(
              m.x,

              add(
                mul(x, m.co),
                scale(mul(y, m.si), -1)
              )
            ),

            y: add(
              m.y,

              add(
                mul(x, m.si),
                mul(y, m.co)
              )
            )
          };
        }

        return p;
      }

      function inc(p: IV): void {
        p = world(p);

        box.minX = Math.min(
          box.minX,
          p.x[0] - pad
        );

        box.maxX = Math.max(
          box.maxX,
          p.x[1] + pad
        );

        box.minY = Math.min(
          box.minY,
          p.y[0] - pad
        );

        box.maxY = Math.max(
          box.maxY,
          p.y[1] + pad
        );
      }

      // ======================================================
      // DE CASTELJAU CONTROL-HULL SUBDIVISION
      // ======================================================

      function hull(
        p: IV,
        q: IV,
        r: IV,
        t: IV,
        n: number
      ): void {
        if (n === 0) {
          inc(p);
          inc(q);
          inc(r);
          inc(t);
          return;
        }

        const u = mid(p, q);
        const v = mid(q, r);
        const w = mid(r, t);

        const x = mid(u, v);
        const y = mid(v, w);
        const z = mid(x, y);

        hull(
          p, u, x, z,
          n - 1
        );

        hull(
          z, y, w, t,
          n - 1
        );
      }

      const pts = s.points!;

      const v = pts.map(
        (p, i): IV => ({
          x: range(
            vt(s.id, i),
            "x",
            p.x
          ),

          y: range(
            vt(s.id, i),
            "y",
            p.y
          )
        })
      );

      // The animated tangent interval is included
      // in the complete cubic control-point bounds.

      const handle = (
        i: number,
        incoming: boolean
      ): IV => {
        const p = pts[i].cubic!;

        const r = scale(
          add(
            range(
              vt(s.id, i),
              "rotation",
              p.rotation
            ),

            interval(incoming ? 180 : 0)
          ),

          D
        );

        const d = p.distance ?? 0;

        return {
          x: add(
            v[i].x,

            scale(
              sin(
                add(
                  r,
                  interval(Math.PI / 2)
                )
              ),

              d
            )
          ),

          y: add(
            v[i].y,
            scale(sin(r), d)
          )
        };
      };

      const count =
        s.closed === false
          ? pts.length - 1
          : pts.length;

      for (let i = 0; i < count; i++) {
        const j = (i + 1) % pts.length;

        hull(
          v[i],
          handle(i, false),
          handle(j, true),
          v[j],
          2
        );
      }

      // Conservative lower bound on silhouette height.
      //
      // Uses actual visible silhouette anchors,
      // not cubic control-point extrema.
      //
      // Ground shadow is excluded.

      if (
        s.id === dorsal ||
        s.id === faceId ||
        s.id.endsWith("foot-L-shell") ||
        s.id.endsWith("foot-R-shell")
      ) {
        for (const p of v) {
          const w = world(p);

          top = Math.min(top, w.y[1]);
          bottom = Math.max(bottom, w.y[0]);
        }
      }
    }

    return {
      box,
      height: bottom - top
    };
  }

  // ==========================================================
  // COMPLETE CONTINUOUS MOTION ENVELOPE
  // ==========================================================

  const envelope: B = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity
  };

  let minHeight = Infinity;

  for (
    let f = 0;
    f < duration;
    f += 0.5
  ) {
    const { box, height } =
      bounds(f, f + 0.5);

    envelope.minX = Math.min(
      envelope.minX,
      box.minX
    );

    envelope.maxX = Math.max(
      envelope.maxX,
      box.maxX
    );

    envelope.minY = Math.min(
      envelope.minY,
      box.minY
    );

    envelope.maxY = Math.max(
      envelope.maxY,
      box.maxY
    );

    minHeight = Math.min(
      minHeight,
      height
    );
  }

  // ==========================================================
  // STATIC PLACEMENT SAFETY
  // ==========================================================
  //
  // Preserve the original +/-126 canvas requirement.
  //
  // A single uniform placement transform is used
  // only when necessary.
  //
  // Target margin:
  //   +/-125.
  //
  // No frame-dependent clamping.
  // No clipping.
  // No suppressed validation failures.
  //
  // Tested durations 240, 288 and 300:
  //   scaleX = 1
  //   scaleY = 1
  //   x = 0
  //   y = 0

  const limit = 125;

  const fit = Math.min(
    1,

    2 * limit /
    (
      envelope.maxX -
      envelope.minX
    ),

    2 * limit /
    (
      envelope.maxY -
      envelope.minY
    )
  );

  const place = gm.get(placement)!;

  place.scaleX = fit;
  place.scaleY = fit;

  const offset = (
    lo: number,
    hi: number
  ): number =>
    clamp(
      0,
      -limit - fit * lo,
      limit - fit * hi
    );

  place.x = offset(
    envelope.minX,
    envelope.maxX
  );

  place.y = offset(
    envelope.minY,
    envelope.maxY
  );

  if (
    !Number.isFinite(fit) ||
    fit <= 0 ||

    minHeight * fit < 256 * 0.55
  ) {
    throw new Error(
      `Hedgehog: minimum height ${minHeight * fit}`
    );
  }

  // ==========================================================
  // FINAL EVERY-FRAME VALIDATION
  // ==========================================================

  for (let f = 0; f <= duration; f++) {
    const { box } = bounds(f, f);

    if (
      box.minX < -126 ||
      box.maxX > 126 ||
      box.minY < -126 ||
      box.maxY > 126
    ) {
      throw new Error(
        `Hedgehog: outside canvas ${f} ` +
        JSON.stringify(box)
      );
    }
  }

  // ==========================================================
  // COMMIT GENERATED SCENE
  // ==========================================================

  groups.push(...gs);
  shapes.push(...ss);

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });

  // ==========================================================
  // ROUND 7 REVIEW POSES
  // ==========================================================
  //
  // Reference speed=1, duration=288, fps=60.
  //
  // f18 / t0.3:
  // - Grounded relaxed pose.
  // - Nine sharp outer quills.
  // - Convex proximal flanks.
  // - Nine elongated internal quills.
  // - Relaxed smile and glossy open eyes.
  //
  // f46 / t0.767:
  // - Grounded anticipation.
  // - Body compression.
  // - Early crown response.
  //
  // f60 / t1.0:
  // - Nose twitch.
  // - First crown quill bends.
  // - Rear quills remain comparatively quiet.
  //
  // f72 / t1.2:
  // - Extended curiosity pose.
  // - Early crown-tip displacement: about 5.92 units.
  // - Rear quills have not reached their peak.
  // - Cheek rise and eye narrowing follow smile.
  //
  // First-wave peak frames, head to rear:
  //   74, 80, 86, 92, 98, 104, 110, 116, 122.
  //
  // Peak displacement of each outer tip:
  //   approximately 6.16–6.33 units.
  //
  // f132 / t2.2:
  // - Second blink begins.
  //
  // f138 / t2.3:
  // - Three-quarter aperture.
  //
  // f140 / t2.333:
  // - Half-open aperture.
  //
  // f142 / t2.367:
  // - Narrow opening.
  //
  // f144 / t2.4:
  // - Original fully closed smiling eyelid.
  //
  // f152 / t2.533:
  // - Early reopening.
  //
  // f155 / t2.583:
  // - Intermediate recovery.
  //
  // f164 / t2.733:
  // - Fully reopened eyes.
  //
  // f216 / t3.6:
  // - Secondary curiosity.
  // - Traveling secondary quill response.
  // - Coordinated smile and cheek lift.
  //
  // f288 / t4.8:
  // - Exact initial/final keyframe equality.
  //
  // ==========================================================
  // ROUND 7 CHANGE SUMMARY
  // ==========================================================
  //
  // - Nine outer quills retained.
  // - Entire dorsal contour regenerated.
  // - Wider convex proximal flanks.
  // - Three intermediate smooth vertices per flank.
  // - Rounded shared root valleys.
  // - Sharp corners restricted to quill tips.
  // - Restrained radial length variation.
  // - Thirteen internal quills replaced by nine.
  // - Internal quill width reduced to 9–11 units.
  // - Internal quill length increased relative to width.
  // - Independently shaded long-axis material surfaces.
  // - No inner quill outline strokes.
  // - No circular inner highlight layers.
  // - Rebuilt elongated ear guard.
  // - Individual six-frame spatial delay increments.
  // - Maximum spatial delay: 48 frames.
  // - Outer distal delay: 13 frames.
  // - Inner distal delay: 7 frames.
  // - Reduced whole-back rotation.
  // - Traveling-wave phase-order regression test.
  // - Continuous monotone cubic Hermite blink timing.
  // - Additional intermediate eyelid stage.
  // - Original closed-eye contour retained.
  // - Original smile expression retained.
  // - Original pupil highlights retained.
  // - Round 6 belly/foot connection retained.
  // - Original tapered muzzle retained.
  // - Original small ears retained.
  // - Original authored palette retained.
  // - Canonical #p0_<pointIndex> vertex references.
  // - Only x, y and rotation vertex tracks.
  // - Original 240–300 frame, 60fps loop.
  // - Original +/-126 canvas containment.
  // - Original 55% minimum silhouette height.
  //
  // ==========================================================
  // VERIFICATION
  // ==========================================================
  //
  // Local strict TypeScript compilation:
  // passed.
  //
  // noUnusedLocals / noUnusedParameters:
  // passed.
  //
  // Scene generation:
  // 240 / 288 / 300 frames passed.
  //
  // Shape count:
  // 69.
  //
  // Animation track count:
  // 434.
  //
  // Traveling-wave phase-order validation:
  // passed at all three tested durations.
  //
  // Continuous geometry containment:
  // passed at all three tested durations.
  //
  // Static placement correction:
  // none required in tested cases.
  //
  // SVG approximation silhouette heights:
  // t0.3: 72.4%.
  // t1.2: 76.8%.
  // t2.4: 71.9%.
  // t3.6: 74.5%.
  //
  // SVG approximation lower silhouette boundary:
  // 318px at all four review poses.
  //
  // Actual repository-wide compilation,
  // Rive runtime rendering and playback performance
  // remain unverified.
}
