// rive-mcp by ODU33104.
// See LICENSE and AGENTS.md.
//
// Hedgehog r5 — Chestnut & Honey
// Round 3: continuous dorsal anatomy and expressive motion.
//
// Reference:
// ODU33104/rive-mcp / chars-wip
// src/chars/hedgehog.ts (r4)
//
// Palette audit — src/designTokens.ts:
// bg, bgDeep, surface,
// primary, primaryStrong, primarySoft,
// accent, accentSoft,
// text, textMuted, outline.
//
// Referenced palette keys: none.
// Original authored character colors retained.
//
// Verification:
// Strict TypeScript compilation against local interface stubs.
// Scene generation tested at 240, 288 and 300 frames.
// All three tested durations passed geometry containment.
// 100 shapes / 384 animation tracks.
// No placement adjustment or scaling required in tested cases.
// Actual Rive runtime rendering remains unverified.
//
// ============================================================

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

type V = {
  x: number;
  y: number;
};

type A = [
  x: number,
  y: number,
  rotation: number,
  distance: number
];

const BASE = 288;
const FPS = 60;
const FLOOR = 81;

const K = 0.5523;
const D = Math.PI / 180;
const TAU = 2 * Math.PI;

// ============================================================
// MATERIAL PALETTE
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

const clamp = (
  x: number,
  a: number,
  b: number
): number =>
  Math.max(a, Math.min(b, x));

const wrap = (f: number): number =>
  ((f % BASE) + BASE) % BASE;

const ease = (x: number): number => {
  const t = clamp(x, 0, 1);

  return t * t * t *
    (10 + t * (-15 + 6 * t));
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
      ? 1 - Math.pow(
          1 - (f - a) / (b - a),
          3
        )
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
// PRIMARY MOTION
// ============================================================
//
// Preserve the grounded squash/stretch of round 2.
//
// The strongest extension occurs around f68–72.
// Feet remain anchored near the floor.
// The horizontal scale compensates for vertical strain.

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
// QUILL PROPAGATION
// ============================================================
//
// Crown:
// delay = 0–6 frames.
//
// Upper back:
// delay = 12–18 frames.
//
// Rear:
// delay = 24–30 frames.
//
// Lower rear:
// delay = 33–36 frames.
//
// Independent tip deformation:
// additional delay = 7 frames.
//
// All responses settle before the loop boundary.
// No discontinuous wrapping of an unfinished impulse.

function wave(
  f: number,
  delay: number
): number {
  f = wrap(f) - delay;

  return (
    -0.13 * bump(f, 32, 47, 56) +

    bump(f, 51, 70, 91) +

    0.48 * recoil(f, 78, 48, 2.1) +

    0.68 * bump(f, 180, 199, 220) +

    0.36 * recoil(f, 208, 32, 1.8)
  );
}

// ============================================================
// BLINK MOTION
// ============================================================
//
// Three irregular blinks.
// Rapid closure, brief hold, slower reopening.
//
// At f144 / t2.4 the eyes are fully closed.

const BLINKS = [
  [34, 38, 42, 44, 46, 52, 57],
  [134, 138, 142, 144, 149, 156, 162],
  [241, 244, 247, 249, 251, 257, 264]
];

function blink(f: number): number {
  f = wrap(f);

  for (
    const [a, b, c, d, e, h, i] of BLINKS
  ) {
    if (f < a || f > i) {
      continue;
    }

    if (f <= b) {
      return 1 +
        0.035 * ease((f - a) / (b - a));
    }

    if (f <= c) {
      return 1.035 -
        0.415 * ease((f - b) / (c - b));
    }

    if (f <= d) {
      return 0.62 -
        0.575 * Math.pow(
          (f - c) / (d - c),
          1.35
        );
    }

    if (f <= e) {
      return 0.045;
    }

    if (f <= h) {
      return 0.045 +
        0.915 * (
          1 - Math.pow(
            1 - (f - e) / (h - e),
            2.5
          )
        );
    }

    return 0.96 +
      0.04 * ease((f - h) / (i - h));
  }

  return 1;
}

// ============================================================
// MIRRORED CUBIC GEOMETRY
// ============================================================
//
// All vertices use symmetric tangent handles.
//
// Sharp vertices are intentionally limited to quill tips.
//
// Ellipses are four-vertex cubic paths:
// horizontal handles = rx * 0.5523
// vertical handles   = ry * 0.5523
//
// No rounded straight-vertex polygons.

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

const ellipse = (
  rx: number,
  ry: number
): P[] =>
  contour([
    [0, -ry, 0, K * rx],
    [rx, 0, 90, K * ry],
    [0, ry, 180, K * rx],
    [-rx, 0, -90, K * ry]
  ]);

const polar = (
  a: number,
  r: number
): V => ({
  x: r * Math.cos(a * D),
  y: r * Math.sin(a * D)
});

const angle = (
  a: V,
  b: V
): number =>
  Math.atan2(
    b.y - a.y,
    b.x - a.x
  ) / D;

const dist = (
  a: V,
  b: V
): number =>
  Math.hypot(
    b.x - a.x,
    b.y - a.y
  );

const smoothBetween = (
  a: V,
  b: V,
  c: V,
  k = 0.32
): P =>
  sm(
    b.x,
    b.y,
    angle(a, c),
    Math.min(
      dist(a, b),
      dist(b, c)
    ) * k
  );

// Canonical writer-compatible vertex address.
// All authored polygons have a single subpath.

const vt = (
  s: string,
  i: number
): string =>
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
      start: {
        x: x1,
        y: y1
      },
      end: {
        x: x2,
        y: y2
      },
      stops: stops.map(
        ([position, color]) => ({
          position,
          color
        })
      )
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
    -h * 0.25,
    -h * 0.48,
    h * 0.28,
    h * 0.48,
    [
      [0, C.glow],
      [0.27, C.skinLight],
      [0.63, C.skin],
      [1, C.skinDark]
    ]
  );

const ivory = (h: number): Fill =>
  grad(
    -h * 0.22,
    -h * 0.46,
    h * 0.24,
    h * 0.5,
    [
      [0, C.creamLight],
      [0.6, C.cream],
      [1, C.creamDark]
    ]
  );

const pawPaint = (h: number): Fill =>
  grad(
    -h * 0.3,
    -h * 0.45,
    h * 0.3,
    h * 0.5,
    [
      [0, C.pawLight],
      [0.48, C.paw],
      [1, C.pawDark]
    ]
  );

function mix(
  a: string,
  b: string,
  t: number
): string {
  return "#" + [1, 3, 5]
    .map(i =>
      Math.round(
        parseInt(a.slice(i, i + 2), 16) *
        (1 - t) +

        parseInt(b.slice(i, i + 2), 16) *
        t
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
    scene.animations ??
    (scene.animations = []);

  // Transactional local construction.
  // Append only after geometry validation.

  const gs: G[] = [];
  const ss: ShapeSpec[] = [];
  const tracks: TrackSpec[] = [];

  const gm = new Map<string, G>();

  const smap =
    new Map<string, ShapeSpec>();

  const tm =
    new Map<string, TrackSpec>();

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
      throw new Error(
        `Hedgehog: duplicate ${s}`
      );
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
            fill:
              typeof fill === "string"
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
      n,
      p,
      x,
      y,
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
      n,
      p,
      x,
      y,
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
  // Evaluate nonlinear motion functions before sampling.
  //
  // Linear interpolation between dense samples prevents
  // repeated easing-induced braking.
  //
  // The terminal key matches the initial key exactly.

  function track(
    target: string,
    property: Prop,
    fn: Motion
  ): void {
    const label = `${target}.${property}`;

    if (tm.has(label)) {
      throw new Error(
        `Hedgehog: duplicate ${label}`
      );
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
      node[property] =
        keyframes[0].value;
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

  function vertex(
    s: string,
    i: number,
    fn: (f: number) => V
  ): void {
    const p =
      smap.get(s)?.points?.[i];

    if (!p?.cubic) {
      throw new Error(
        `Hedgehog: missing point ${vt(s, i)}`
      );
    }

    // Only x/y are animated.
    // Mirrored tangent handles remain intact.

    track(
      vt(s, i),
      "x",
      f => fn(f).x
    );

    track(
      vt(s, i),
      "y",
      f => fn(f).y
    );

    const v = fn(0);

    p.x = Math.round(v.x * 1e5) / 1e5;
    p.y = Math.round(v.y * 1e5) / 1e5;
  }

  // ==========================================================
  // HIERARCHY
  // ==========================================================

  const placement = g(
    "placement",
    "root"
  );

  const shadow = g(
    "shadow",
    placement,
    -5,
    FLOOR
  );

  const body = g(
    "body",
    placement,
    -3,
    FLOOR
  );

  const material = g(
    "material",
    body
  );

  const back = g(
    "back",
    material,
    -13,
    -78
  );

  const chest = g(
    "chest",
    material,
    14,
    -47
  );

  const head = g(
    "head",
    material,
    26,
    -91
  );

  // ==========================================================
  // GROUND SHADOW
  // ==========================================================

  const shade =
    theme === "dark"
      ? "#08050B"
      : "#69504A";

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
        opacity:
          theme === "dark"
            ? op
            : op * 0.48
      }
    );
  }

  // ==========================================================
  // ROUND 3: CONTINUOUS DORSAL SILHOUETTE
  // ==========================================================
  //
  // Round 2 used separate triangular paths underneath
  // a closed dorsal core.
  //
  // That arrangement created intersections where the
  // quill outlines entered the dorsal body.
  //
  // Round 3 replaces the entire outer construction with
  // one closed cubic path.
  //
  // Each quill consists of:
  //
  //   continuous dorsal valley
  //   smooth ascending shoulder
  //   intentional pointed tip
  //   smooth descending shoulder
  //   continuous dorsal valley
  //
  // Valleys are shared by adjacent quills.
  // Their tangents follow the underlying dorsal ellipse.
  //
  // No independent outer quill root.
  // No overlapping outer quill stroke.
  // No intersection seam.
  //
  // Tuple:
  // [angle, quillLength, delay]
  //
  // Zero-length entries describe the smooth front and
  // underside of the dorsal body.

  const ring = [
    [-156, 27, 24],
    [-134, 25, 18],
    [-112, 29, 12],
    [-90, 29, 6],
    [-68, 25, 2],
    [-46, 21, 0],

    [-25, 0, 0],
    [5, 0, 0],
    [35, 0, 0],
    [65, 0, 0],
    [92, 0, 0],

    [115, 9, 36],
    [137, 18, 33],
    [158, 27, 30],
    [180, 28, 27]
  ];

  const rx = 72;
  const ry = 72;

  function e(
    a: number,
    h = 0
  ): V {
    return {
      x: (rx + h) * Math.cos(a * D),
      y: (ry + h) * Math.sin(a * D)
    };
  }

  function tangent(a: number): number {
    return Math.atan2(
      ry * Math.cos(a * D),
      -rx * Math.sin(a * D)
    ) / D;
  }

  const outline: P[] = [];

  const spines: Array<{
    i: number;
    root: V;
    theta: number;
    delay: number;
    influence: number;
    point: V;
  }> = [];

  const valley = (
    a: number,
    d = 4.5
  ): void => {
    const p = e(a);

    outline.push(
      sm(
        p.x,
        p.y,
        tangent(a),
        d
      )
    );
  };

  for (
    let j = 0;
    j < ring.length;
    j++
  ) {
    const [a, l, delay] = ring[j];

    const previous =
      ring[
        (j + ring.length - 1) %
        ring.length
      ];

    const next =
      ring[(j + 1) % ring.length];

    if (!l) {
      valley(a, 9);
      continue;
    }

    const prevA =
      previous[0] -
      (j === 0 ? 360 : 0);

    const nextA =
      next[0] +
      (j === ring.length - 1 ? 360 : 0);

    const v0 =
      previous[1]
        ? (prevA + a) / 2
        : a - 11;

    const v1 =
      next[1]
        ? (nextA + a) / 2
        : a + 11;

    // The root valley has mirrored handles tangent
    // to the original dorsal body.

    valley(v0, 3.6);

    const root = e(a);

    const left = e(
      a - 5.6,
      l * 0.32
    );

    const tip = e(
      a - 1.8,
      l
    );

    const right = e(
      a + 5.6,
      l * 0.30
    );

    const p0 = smoothBetween(
      e(v0),
      left,
      tip,
      0.40
    );

    const p1 = sm(
      tip.x,
      tip.y,
      0,
      0
    );

    const p2 = smoothBetween(
      tip,
      right,
      e(v1),
      0.40
    );

    for (
      const [p, influence] of [
        [p0, 0.35],
        [p1, 1],
        [p2, 0.35]
      ] as [P, number][]
    ) {
      spines.push({
        i: outline.length,
        root,
        theta: a,
        delay,
        influence,
        point: {
          x: p.x,
          y: p.y
        }
      });

      outline.push(p);
    }

    // Adjacent quills share their valley.
    // Add a separate terminal valley only when the
    // next segment returns to the smooth dorsal body.

    if (!next[1]) {
      valley(v1, 3.5);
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

  // ==========================================================
  // DORSAL VERTEX DEFORMATION
  // ==========================================================
  //
  // Root valleys never move relative to the dorsal body.
  //
  // Shoulders move partially.
  // Tips receive the full delayed response.
  //
  // Since the complete outline is one path, deformation
  // cannot open a seam between a quill and the back.

  for (const s of spines) {
    vertex(
      dorsal,
      s.i,
      f => {
        const r = wave(
          f,
          s.delay
        );

        const late = wave(
          f - 7,
          s.delay
        );

        const a =
          (s.theta < -90 ? -1 : 1) *
          (
            22 * r +
            12 * late
          ) *
          s.influence *
          D;

        const x =
          s.point.x - s.root.x;

        const y =
          s.point.y - s.root.y;

        const v = polar(
          s.theta,
          5.6 * late * s.influence
        );

        return {
          x:
            s.root.x +
            x * Math.cos(a) -
            y * Math.sin(a) +
            v.x,

          y:
            s.root.y +
            x * Math.sin(a) +
            y * Math.cos(a) +
            v.y
        };
      }
    );
  }

  // ==========================================================
  // REBUILT DORSAL SHADING
  // ==========================================================
  //
  // Soft inset cubic volumes.
  //
  // They remain inside the dorsal core rather than
  // creating extra edges around the external quill roots.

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
  // ROUND 3: INDEPENDENT SIDE QUILLS
  // ==========================================================
  //
  // Eliminate the ribbon-like repeated horizontal
  // contour from round 2.
  //
  // Each side quill is an individual tapered cone:
  //
  // - rounded embedded root
  // - narrow flanks
  // - pointed tip
  // - cross-sectional light/shadow gradient
  // - restrained outline on pointed half only
  // - no closed border around the root
  //
  // The staggered rows prevent the appearance of
  // horizontal bands.
  //
  // Tuple:
  // x, y, angle, length, width, delay, tone

  const rows = [
    [-25, 48, -108, 19, 13, 34, 0.12],
    [-3, 52, -115, 20, 13, 35, 0.18],

    [-43, 28, -93, 20, 14, 29, 0.30],
    [-20, 27, -100, 22, 14, 26, 0.38],
    [3, 30, -108, 21, 14, 28, 0.31],

    [-47, 5, -65, 21, 14, 23, 0.49],
    [-25, 4, -76, 24, 15, 19, 0.57],
    [-2, 7, -83, 23, 14, 16, 0.56],

    [-36, -20, -45, 23, 14, 13, 0.68],
    [-13, -18, -53, 25, 15, 9, 0.76],
    [10, -17, -61, 21, 14, 5, 0.67],

    [-13, -42, -25, 20, 13, 4, 0.78],
    [10, -41, -35, 20, 13, 1, 0.73]
  ];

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

      const s = -1.8;

      // Rebuilt from six cubic anchors.
      // The tip is the only intentional sharp vertex.

      const pts = contour([
        [-w * 0.5, 1, -90, w * 0.27],

        [
          -w * 0.32,
          -l * 0.43,
          -68,
          l * 0.14
        ],

        [s, -l, 0, 0],

        [
          w * 0.27,
          -l * 0.43,
          68,
          l * 0.14
        ],

        [w * 0.5, 1, 90, w * 0.27],

        [0, w * 0.35, 180, w * 0.28]
      ]);

      const base = pts.map(p => ({
        x: p.x,
        y: p.y
      }));

      const rootColor = mix(
        C.back,
        C.mid,
        tone * 0.7
      );

      const tipColor = mix(
        C.mid,
        C.tip,
        0.5 + tone * 0.35
      );

      const z = 30 + j;

      const shell = path(
        `quill-middle-${j}-shell`,
        q,
        0,
        0,
        pts,

        grad(
          -w * 0.6,
          -l * 0.65,
          w * 0.62,
          w * 0.28,
          [
            [0, tipColor],
            [
              0.32,
              mix(
                C.mid,
                C.light,
                tone
              )
            ],
            [0.67, C.back],
            [1, rootColor]
          ]
        ),

        z
      );

      // Only the pointed half is outlined.
      // The rounded root has no border.

      const edge = path(
        `quill-middle-${j}-edge`,
        q,
        0,
        0,

        pts.slice(1, 4).map(p => ({
          ...p,
          cubic: {
            ...p.cubic!
          }
        })),

        undefined,

        z + 0.1,

        {
          closed: false,
          stroke: stroke(
            1.25,
            C.deep
          ),
          opacity: 0.78
        }
      );

      // A short longitudinal glint suggests a
      // rounded cone rather than a flat leaf.

      const light = line(
        `quill-middle-${j}-light`,
        q,
        0,
        0,

        [
          [
            -w * 0.15,
            -l * 0.24,
            -92,
            1.5
          ],

          [
            -w * 0.16,
            -l * 0.43,
            -85,
            1.5
          ],

          [
            -w * 0.13,
            -l * 0.62,
            -82,
            1.2
          ]
        ],

        z + 0.2,

        C.glint,
        1.25,
        0.38
      );

      // Local tip deformation trails root movement
      // by an additional seven frames.

      const deform = (
        p: V,
        k: number,
        f: number
      ): V => ({
        x:
          p.x -
          6.4 * k *
          wave(f - 7, delay),

        y:
          p.y -
          4.4 * k *
          wave(f - 7, delay)
      });

      for (const [i, k] of [
        [1, 0.34],
        [2, 1],
        [3, 0.34]
      ]) {
        vertex(
          shell,
          i,
          f => deform(
            base[i],
            k,
            f
          )
        );

        // Edge indices 0–2 correspond to
        // shell indices 1–3.

        vertex(
          edge,
          i - 1,
          f => deform(
            base[i],
            k,
            f
          )
        );
      }

      const lp = smap
        .get(light)!
        .points!
        .map(p => ({
          x: p.x,
          y: p.y
        }));

      for (const [i, k] of [
        [1, 0.25],
        [2, 0.48]
      ]) {
        vertex(
          light,
          i,
          f => deform(
            lp[i],
            k,
            f
          )
        );
      }

      move(q, {
        rotation: f =>
          a -
          26 * wave(f, delay),

        scaleY: f =>
          1 +
          0.095 * wave(f, delay),

        scaleX: f =>
          1 -
          0.07 * wave(f, delay)
      });
    }
  );

  // ==========================================================
  // ROUND 3: REBUILT BELLY
  // ==========================================================
  //
  // Replace the hand-authored multi-anchor belly
  // contours with exact four-vertex cubic ellipses.
  //
  // The lower hem is now a continuous smooth curve.
  // The cream patch has no angular intermediate anchors.

  oval(
    "belly-base",
    chest,
    0,
    0,
    47,
    44,
    honey(90),
    65,
    {
      stroke: stroke()
    }
  );

  oval(
    "belly-ivory",
    chest,
    0,
    1,
    35,
    35,
    ivory(70),
    66
  );

  oval(
    "belly-reflection",
    chest,
    -4,
    19,
    22,
    9,
    C.creamLight,
    67,
    {
      opacity: 0.16
    }
  );

  // ==========================================================
  // SMALL EARS
  // ==========================================================
  //
  // Preserve the species-specific small ear proportions.
  //
  // Far ear = 68% of near ear.
  // Roots remain behind the facial silhouette.

  const earNear = g(
    "ear-near",
    head,
    -27,
    -32
  );

  const earFar = g(
    "ear-far",
    head,
    17,
    -37
  );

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
        stroke: stroke(
          W.hair,
          C.earDark
        )
      }
    );
  }

  // Rebuilt small foreground quill.
  // Partially conceals the near ear.

  path(
    "ear-guard-shell",
    head,
    -38,
    -22,

    contour([
      [-8, 6, -100, 5],
      [-10, -8, -78, 5],
      [-9, -28, 0, 0],
      [3, -10, 68, 5],
      [8, 4, 92, 4],
      [0, 10, 180, 4]
    ]),

    grad(
      -6, -26,
      4, 10,
      [
        [0, C.light],
        [1, C.back]
      ]
    ),

    74,

    {
      stroke: stroke(W.inner)
    }
  );

  // ==========================================================
  // ROUND 3: FACE AND CONTINUOUS JAW
  // ==========================================================
  //
  // Preserve the long tapered muzzle from round 2.
  //
  // The lower muzzle no longer consists of several
  // short, almost straight cubic segments.
  //
  // From nose tip:
  //   (76, 6)
  //
  // To lower cheek:
  //   (15, 38)
  //
  // A single cubic segment joins those anchors.
  //
  // Incoming/outgoing handles remain mirrored.
  // No intermediate angular jaw vertex.

  const face = contour([
    [-40, -22, -63, 13],
    [-15, -42, -10, 15],
    [16, -38, 27, 14],
    [37, -20, 49, 12],
    [54, -4, 23, 10],

    // Smooth nose connection.
    [76, 6, 90, 5],

    // Single continuous curve to cheek.
    [15, 38, 174, 23],

    [-14, 39, 192, 13],
    [-37, 24, 237, 12],
    [-46, 1, 270, 12]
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

  // ==========================================================
  // ROUND 3: CONTINUOUS IVORY FACE MASK
  // ==========================================================
  //
  // The mask follows the same single-curve jaw design.
  //
  // The separate muzzle-shell from round 2 is removed.
  // This eliminates the impression of a patch attached
  // to the front of the face.

  const mask = contour([
    [-36, 8, -65, 8],
    [-22, -2, 0, 9],
    [-3, 6, 16, 9],
    [17, 5, -13, 9],
    [38, 2, 2, 10],

    [69, 7, 88, 4],
    [14, 33, 174, 19],

    [-13, 33, 200, 12],
    [-29, 23, 239, 8]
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

  // Restrained facial fur details.

  for (const [i, x, y] of [
    [0, -32, -12],
    [1, -28, -22],
    [2, -36, -4]
  ]) {
    line(
      `fur-${i}`,
      head,
      x,
      y,

      [
        [-2, 2, -62, 1.7],
        [0, -1, -35, 1.7],
        [4, -2, 0, 1.4]
      ],

      79,

      C.skinDark,
      W.hair,
      0.44
    );
  }

  // ==========================================================
  // TAPERED NOSE — ROUND 2 DESIGN RETAINED
  // ==========================================================

  const nose = g(
    "nose",
    head,
    73,
    6
  );

  path(
    "nose-shell",
    nose,
    0,
    0,

    contour([
      [-10, -3, -53, 2.7],
      [-4, -6, 0, 3],
      [3, -4, 29, 2.5],
      [8, 0, 90, 1.6],
      [3, 4, 149, 2.5],
      [-4, 6, 180, 2.8],
      [-10, 3, 246, 2.5]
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
      stroke: stroke(
        W.detail,
        C.dark
      )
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
  // SNOUT DEFORMATION FIELD
  // ==========================================================
  //
  // The nose, face, cream mask and mouth follow a
  // common deformation field.
  //
  // Displacement increases smoothly toward the nose.
  // The cheek stays substantially stationary.

  function dx(
    x: number,
    f: number
  ): number {
    return ease(
      (x - 30) / 46
    ) * (
      2.5 * sniff(f) +
      1.2 * curious(f)
    );
  }

  function dy(
    x: number,
    f: number
  ): number {
    return -ease(
      (x - 30) / 46
    ) * (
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
  // ROUND 3: EXPRESSIVE MOUTH
  // ==========================================================
  //
  // The previous smile and mouth-tip are replaced by
  // one continuous cubic stroke.
  //
  // Curiosity lifts and slightly extends the mouth corner.
  // The tip remains attached to the snout deformation field.

  const mouth = line(
    "smile",
    head,
    0,
    0,

    [
      [34, 17, 40, 4.4],
      [46, 20, -8, 5.3],
      [60, 14, -31, 4.5],
      [70, 9, -48, 2.5]
    ],

    86,

    C.ink,
    1.9
  );

  const mp = smap
    .get(mouth)!
    .points!
    .map(p => ({
      x: p.x,
      y: p.y
    }));

  mp.forEach((p, i) =>
    vertex(
      mouth,
      i,
      f => ({
        x:
          p.x +
          dx(p.x, f) -
          (
            i === 0
              ? 3.1 * curious(f)
              : 0
          ),

        y:
          p.y +
          dy(p.x, f) -
          (
            i === 0
              ? 4.0 * curious(f)
              : i === 1
                ? 1.5 * curious(f)
                : 0
          )
      })
    )
  );

  // ==========================================================
  // ROUND 3: EXPRESSIVE EYES
  // ==========================================================
  //
  // Independent facial expression layers:
  //
  // 1. Eye aperture.
  // 2. Pupil size.
  // 3. Pupil displacement.
  // 4. Eyebrow height and tilt.
  // 5. Cheek lift.
  // 6. Blush intensity.
  // 7. Continuous mouth-corner deformation.
  //
  // Open-eye changes are independent of blinking.
  //
  // Eyes and pupils use four-vertex mirrored cubic
  // ellipses. Highlights belong to the pupil group.

  for (
    const [suffix, x, y, s, side] of [
      ["near", -15, -1.5, 1, -1],
      ["far", 25, -3, 0.80, 1]
    ] as const
  ) {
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

    const cx =
      side < 0 ? -25 : 39;

    const cy =
      side < 0 ? 20 : 12;

    const cheek = g(
      `cheek-${suffix}`,
      head,
      cx,
      cy
    );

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
        stroke: stroke(
          W.hair,
          C.dark
        )
      }
    );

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

    // Closed eye is a cubic eyelid stroke.
    // Retain the round 2 closed-eye design.

    line(
      `eye-${suffix}-lid`,
      lid,
      0,
      0,

      [
        [-6 * s, -s, 43, 2.8 * s],
        [0, 2.5 * s, 0, 2.9 * s],
        [6 * s, -s, -43, 2.7 * s]
      ],

      91,

      C.dark,
      2.4 * s
    );

    line(
      `brow-${suffix}-arc`,
      brow,
      0,
      0,

      [
        [-6 * s, s, -38, 2.7 * s],
        [0, -2.7 * s, 0, 2.8 * s],
        [6 * s, 0.2 * s, 34, 2.6 * s]
      ],

      92,

      C.ink,
      1.9 * s,
      0.78
    );

    // Cheek gradient and blush volume.

    oval(
      `cheek-${suffix}-soft`,
      cheek,
      0,
      0,
      11.6 * s,
      6.5 * s,

      grad(
        -2,
        -1,
        11 * s,
        0,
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

        rotation:
          side < 0
            ? -13
            : 11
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
        [0, 7, 0, 1],
        [1, 11, -2.4, 0.75],
        [2, 9.5, 3.3, 0.85]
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

    const lift = (f: number): number =>
      0.62 * curious(f - 2) +
      0.38 * sniff(f - 1);

    const closed = (f: number): number =>
      1 - ease(
        (blink(f) - 0.055) / 0.21
      );

    // Eye aperture combines blink and expression.

    move(op, {
      scaleY: f =>
        Math.max(
          0.045,

          blink(f) * (
            1 +
            0.10 * gather(f) -
            0.19 * lift(f) +
            0.07 * curious(f)
          )
        ),

      scaleX: f =>
        1 +
        0.09 * curious(f) +
        0.04 * sniff(f),

      opacity: f =>
        1 - closed(f),

      y: f =>
        1.5 * (
          1 - Math.min(1, blink(f))
        )
    });

    move(lid, {
      opacity: closed,

      scaleX: f =>
        1 +
        0.07 * lift(f)
    });

    // Independent pupil motion.
    //
    // Anticipation contracts the pupil.
    // Curiosity enlarges the pupil and shifts its
    // position toward the muzzle.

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

    // Eyebrows provide a separate emotional signal.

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

    // Cheeks respond to curiosity and rapid sniffing.

    move(cheek, {
      y: f =>
        cy -
        3.0 * lift(f),

      scaleX: f =>
        1 +
        0.15 * lift(f),

      scaleY: f =>
        1 +
        0.10 * lift(f)
    });

    track(
      core,
      "opacity",
      f =>
        0.26 +
        0.20 * lift(f)
    );
  }

  // ==========================================================
  // FOREPAWS
  // ==========================================================
  //
  // Rounded four-point cubic paws.
  // Original small proportions and warm material retained.

  for (
    const [suffix, x, y, s, side] of [
      ["L", -16, -29, 1, -1],
      ["R", 42, -30, 0.87, 1]
    ] as const
  ) {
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
          [
            0,
            -2.5 * s,
            75,
            1.2 * s
          ],

          [
            0.7 * s,
            0,
            90,
            1.2 * s
          ],

          [
            0,
            2.5 * s,
            112,
            1.1 * s
          ]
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
          1.2 *
          Math.sin(TAU * f / BASE) +

          5.2 * curious(f - 3) -
          1.7 * gather(f)
        ),

      y: f =>
        y -
        2.1 * curious(f - 4)
    });
  }

  // ==========================================================
  // GROUNDED FEET
  // ==========================================================

  for (
    const [suffix, x, s] of [
      ["L", -28, 1],
      ["R", 42, 0.91]
    ] as const
  ) {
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
          [0, -3 * s, 75, 1.5 * s],
          [s, 0, 90, 1.5 * s],
          [0, 3 * s, 115, 1.4 * s]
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
      f =>
        1 +
        (1 - load(f)) * 0.25
    );
  }

  // ==========================================================
  // BODY TRANSFORMS
  // ==========================================================

  move(material, {
    scaleY: load,

    scaleX: f =>
      Math.pow(
        load(f),
        -0.58
      )
  });

  move(body, {
    x: f =>
      -3 +
      0.85 *
      Math.sin(TAU * f / BASE) +

      1.6 * curious(f) -
      0.8 * gather(f)
  });

  move(back, {
    x: f =>
      -13 -
      1.3 * curious(f - 3),

    rotation: f =>
      -0.6 *
      Math.sin(TAU * f / BASE) -

      2 * curious(f - 5) +

      1.2 * recoil(
        wrap(f),
        85,
        45,
        2.2
      )
  });

  move(chest, {
    scaleY: f =>
      1 +
      0.014 *
      Math.sin(TAU * f / 144),

    scaleX: f =>
      1 +
      0.018 * gather(f),

    y: f =>
      -47 -
      0.8 * curious(f - 2)
  });

  // ==========================================================
  // HEAD ANTICIPATION AND FOLLOW-THROUGH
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

      1.4 * bump(
        wrap(f),
        88,
        99,
        116
      )
  });

  // ==========================================================
  // NOSE TWITCH
  // ==========================================================
  //
  // The nose shares the face deformation field.
  // A one-frame delay introduces local secondary motion
  // without separating the nose from the muzzle.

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
      1 +
      0.095 * sniff(f - 1),

    scaleY: f =>
      1 -
      0.12 * sniff(f - 1)
  });

  // ==========================================================
  // EAR SECONDARY MOTION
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
    f =>
      -3.1 * curious(f - 11)
  );

  // ==========================================================
  // SHADOW RESPONSE
  // ==========================================================

  move(shadow, {
    x: f =>
      -5 +
      0.45 *
      Math.sin(TAU * f / BASE) +

      0.8 * curious(f),

    scaleX: f =>
      1 +
      (1 - load(f)) * 0.54,

    scaleY: f =>
      1 +
      (1 - load(f)) * 0.2
  });

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================
  //
  // Canonical path vertex references.
  // Supported vertex properties only.
  // Dense ordered keyframes.
  // Finite animation values.
  // Positive scale.
  // Valid opacity.
  // Exact loop endpoint equality.

  for (const t of tracks) {
    const m =
      /^(.*)#p0_(\d+)$/.exec(t.target);

    if (m) {
      if (
        !smap
          .get(m[1])
          ?.points?.[Number(m[2])]
          ?.cubic ||

        !["x", "y"].includes(
          t.property
        )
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

  // Every authored shape uses valid cubic vertices.
  // Mirrored handle distances must be finite and
  // nonnegative.

  for (const s of ss) {
    for (const p of s.points!) {
      if (
        !p.cubic ||

        !Number.isFinite(
          p.cubic.distance
        ) ||

        p.cubic.distance! < 0 ||

        !Number.isFinite(p.x) ||
        !Number.isFinite(p.y) ||

        !Number.isFinite(
          p.cubic.rotation
        )
      ) {
        throw new Error(
          `Hedgehog: invalid geometry ${s.id}`
        );
      }
    }
  }

  // ==========================================================
  // CONTINUOUS-TIME INTERVAL BOUNDS
  // ==========================================================
  //
  // Evaluate geometry from actual emitted keyframes.
  //
  // Every track is piecewise linear between frames.
  // Each half-frame interval is bounded conservatively.
  //
  // Cubic hull subdivision accounts for Bézier handles.
  // Rotation intervals include sine/cosine extrema.
  // Stroke padding includes inherited scale.
  //
  // This is stronger than checking a few rendered poses.

  type I = [
    lower: number,
    upper: number
  ];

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

  const add = (
    a: I,
    b: I
  ): I => [
    a[0] + b[0],
    a[1] + b[1]
  ];

  const mul = (
    a: I,
    b: I
  ): I => {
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

  const scale = (
    a: I,
    k: number
  ): I =>
    mul(
      a,
      interval(k)
    );

  const mid = (
    a: IV,
    b: IV
  ): IV => ({
    x: scale(
      add(a.x, b.x),
      0.5
    ),

    y: scale(
      add(a.y, b.y),
      0.5
    )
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
        (a[0] - Math.PI / 2) /
        Math.PI
      );

      k <= Math.floor(
        (a[1] - Math.PI / 2) /
        Math.PI
      );

      k++
    ) {
      const v =
        k % 2 === 0
          ? 1
          : -1;

      l = Math.min(l, v);
      h = Math.max(h, v);
    }

    return [l, h];
  }

  // ==========================================================
  // EMITTED ANIMATION LOOKUP
  // ==========================================================

  function value(
    target: string,
    p: Prop,
    f: number,
    fallback: number
  ): number {
    const t = tm.get(
      `${target}.${p}`
    );

    if (!t) {
      return fallback;
    }

    const i = Math.floor(f);

    const j = Math.min(
      i + 1,
      duration
    );

    const a = t.keyframes[i].value!;
    const b = t.keyframes[j].value!;

    return a +
      (b - a) * (f - i);
  }

  // ==========================================================
  // GEOMETRY BOUNDS
  // ==========================================================

  function bounds(
    a: number,
    b: number
  ): {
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
          x: range(
            o.id,
            "x",
            o.x
          ),

          y: range(
            o.id,
            "y",
            o.y
          ),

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
            add(
              r,
              interval(Math.PI / 2)
            )
          ),

          si: sin(r)
        };

        cache.set(o.id, m);
      }

      return m;
    }

    for (const s of ss) {
      const chain = [
        xf(s)
      ];

      for (
        let p = s.parent;
        p && p !== "root";
      ) {
        const n = gm.get(p)!;

        chain.push(
          xf(n)
        );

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
          const x = mul(
            p.x,
            m.sx
          );

          const y = mul(
            p.y,
            m.sy
          );

          p = {
            x: add(
              m.x,

              add(
                mul(x, m.co),
                scale(
                  mul(y, m.si),
                  -1
                )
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

      // Local de Casteljau subdivision.
      //
      // A cubic lies inside its control hull.
      // Subdivision tightens the conservative envelope
      // while retaining continuous-time containment.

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
          p,
          u,
          x,
          z,
          n - 1
        );

        hull(
          z,
          y,
          w,
          t,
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

      const handle = (
        i: number,
        incoming: boolean
      ): IV => {
        const p = pts[i].cubic!;

        const h = polar(
          p.rotation +
          (incoming ? 180 : 0),

          p.distance ?? 0
        );

        return {
          x: add(
            v[i].x,
            interval(h.x)
          ),

          y: add(
            v[i].y,
            interval(h.y)
          )
        };
      };

      const count =
        s.closed === false
          ? pts.length - 1
          : pts.length;

      for (
        let i = 0;
        i < count;
        i++
      ) {
        const j =
          (i + 1) % pts.length;

        hull(
          v[i],
          handle(i, false),
          handle(j, true),
          v[j],
          2
        );
      }

      // Guaranteed lower bound on silhouette height.
      //
      // Do not count shadow height.
      // Do not count control points as visible anchors.

      if (
        s.id === dorsal ||
        s.id === faceId ||
        s.id.endsWith("foot-L-shell") ||
        s.id.endsWith("foot-R-shell")
      ) {
        for (const p of v) {
          const w = world(p);

          top = Math.min(
            top,
            w.y[1]
          );

          bottom = Math.max(
            bottom,
            w.y[0]
          );
        }
      }
    }

    return {
      box,
      height: bottom - top
    };
  }

  // ==========================================================
  // COMPLETE ANIMATION ENVELOPE
  // ==========================================================
  //
  // Every half-frame interval is checked.
  //
  // 240 frames: 480 intervals.
  // 288 frames: 576 intervals.
  // 300 frames: 600 intervals.
  //
  // No interval is skipped.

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
    const {
      box,
      height
    } = bounds(
      f,
      f + 0.5
    );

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
  // Target a one-unit safety margin inside ±126.
  //
  // If the animation already fits, the transform
  // remains the identity.
  //
  // Otherwise use a single uniform scale and translation.
  // No frame-dependent clipping or clamping.
  //
  // Tested durations 240, 288 and 300:
  // scale = 1
  // offsetX = 0
  // offsetY = 0
  //
  // The uniform-fit branch is a defensive fallback,
  // not part of the intended animation.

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

  // Preserve minimum silhouette height after any
  // defensive placement correction.

  if (
    !Number.isFinite(fit) ||
    fit <= 0 ||

    minHeight * fit <
      256 * 0.55
  ) {
    throw new Error(
      `Hedgehog: minimum height ${minHeight * fit}`
    );
  }

  // ==========================================================
  // FINAL EVERY-FRAME VALIDATION
  // ==========================================================
  //
  // Independently evaluate integer frames after
  // the final placement transform.
  //
  // The original ±126 threshold remains unchanged.

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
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
  // ROUND 3 REVIEW POSES
  // ==========================================================
  //
  // Reference timing at speed=1.
  //
  // f18 / t0.3
  // - Neutral grounded body.
  // - Relaxed eyes and mouth.
  // - Continuous rounded dorsal valleys.
  // - Settled individual side quills.
  //
  // f46 / t0.767
  // - Anticipation and compression.
  // - Slight pupil contraction.
  // - Eyebrows draw inward.
  //
  // f60 / t1.0
  // - First short sniff.
  // - Nose and muzzle deform together.
  // - Crown begins opening.
  //
  // f72 / t1.2
  // - Extended body.
  // - Crown quills displaced.
  // - Rear quills still delayed.
  // - Independent pupil enlargement.
  // - Lifted cheek and mouth corner.
  //
  // f90 / t1.5
  // - Wave travels into rear quill rows.
  // - Crown starts damped recovery.
  // - Local quill tips continue following.
  //
  // f106 / t1.767
  // - Delayed lower rear response.
  // - Body returning to neutral.
  //
  // f144 / t2.4
  // - Fully closed curved eyelids.
  //
  // f156 / t2.6
  // - Gradual reopening.
  //
  // f208 / t3.467
  // - Secondary curiosity and nose twitch.
  //
  // f216 / t3.6
  // - Secondary quill propagation.
  // - Active cheeks and pupils.
  //
  // f249 / t4.15
  // - Final irregular blink.
  //
  // f288 / t4.8
  // - Exact return to frame-zero values.
  //
  // ==========================================================
  // ROUND 3 CHANGE SUMMARY
  // ==========================================================
  //
  // - One continuous dorsal silhouette.
  // - Tangential shared quill-root valleys.
  // - Independent conical side quills.
  // - No closed internal quill-root border.
  // - Synchronized quill edge and shell deformation.
  // - Maximum 36-frame spatial propagation delay.
  // - Additional seven-frame tip delay.
  // - Single cubic nose-to-cheek segment.
  // - Integrated ivory facial mask.
  // - Removed separate muzzle-shell.
  // - Four-point cubic belly ellipses.
  // - Independently animated pupils.
  // - Stronger mouth-corner expression.
  // - Active eyebrows and cheek lift.
  // - Small partly concealed ears retained.
  // - Tapered nose retained.
  // - Closed-eye pose retained.
  // - Original authored palette retained.
  // - Canonical #p0_<pointIndex> vertex addressing.
  // - 240–300 frame, 60fps seamless loop.
  // - Minimum silhouette height of 55%.
  // - Continuous-time geometry envelope.
  // - Original ±126 containment threshold.
  //
  // No unsupported vertex animation properties.
  // No suppressed validation exceptions.
  // No frame-dependent positional clamping.
  //
  // Final subjective visual quality must be evaluated
  // using actual Rive runtime output.
}
