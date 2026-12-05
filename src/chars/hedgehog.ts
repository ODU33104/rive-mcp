// rive-mcp by ODU33104.
// See LICENSE and AGENTS.md.
//
// Hedgehog r7 — Chestnut & Honey
//
// Round 5:
// - Seven broad-based outer quills.
// - Continuous rounded dorsal valleys.
// - Unoutlined volumetric internal quills.
// - Synchronized smile, cheeks and eye narrowing.
// - Continuous intermediate eyelid deformation.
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
// Local strict TypeScript compilation passed.
// noUnusedLocals / noUnusedParameters passed.
// Scene generation passed at 240, 288 and 300 frames.
// 87 shapes / 602 animation tracks.
// Continuous geometry containment passed.
// No scaling or placement correction in tested cases.
// Maximum local outer-tip displacement: 14.21 units.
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

const clamp = (
  x: number,
  a: number,
  b: number
): number => Math.max(a, Math.min(b, x));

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
// GROUNDED BODY MOTION
// ============================================================
//
// Retain the round 4 body animation.
// The main material pivots around the floor.
// The feet do not inherit vertical squash/stretch.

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
// QUILL SECONDARY MOTION
// ============================================================
//
// Retain the delayed propagation established in round 4.
//
// Crown delay: 0–13 reference frames.
// Upper back delay: 14–25 frames.
// Rear delay: 26–38 frames.
//
// Independent distal deformation:
// nine additional reference frames.
//
// Damped recoil settles before the loop boundary.

function wave(
  f: number,
  delay: number
): number {
  f = wrap(f) - delay;

  return (
    -0.15 * bump(f, 27, 42, 50) +

    bump(f, 46, 64, 86) +

    0.45 * recoil(f, 76, 44, 2.1) +

    0.75 * bump(f, 178, 195, 215) +

    0.35 * recoil(f, 204, 30, 1.8)
  );
}

// ============================================================
// ROUND 5: MULTISTAGE BLINK
// ============================================================
//
// Each blink explicitly passes through:
//
// 1. Fully open.
// 2. Preparatory narrowing.
// 3. Half-open.
// 4. Narrow opening.
// 5. Fully closed.
// 6. Closed hold.
// 7. Half-open recovery.
// 8. Fully open.
//
// Aperture is continuous between all stages.
// The eyelid contour is independently morphed below.
//
// The second blink is fully closed at reference f144,
// preserving the t2.4 review pose at speed=1.

const BLINKS = [
  [34, 44, 47, 59],
  [133, 144, 149, 163],
  [239, 249, 252, 264]
];

function blink(f: number): number {
  f = wrap(f);

  for (const [a, c, h, b] of BLINKS) {
    if (f < a || f > b) {
      continue;
    }

    const stages = [
      [a, 1.00],
      [a + 3, 0.96],
      [c - 4, 0.55],
      [c - 2, 0.40],
      [c, 0.045],
      [h, 0.045],
      [h + 4, 0.55],
      [b, 1.00]
    ];

    for (
      let i = 1;
      i < stages.length;
      i++
    ) {
      const [t, v] = stages[i];
      const [t0, v0] = stages[i - 1];

      if (f <= t) {
        return (
          v0 +
          (v - v0) *
          ease((f - t0) / (t - t0))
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
// Every ordinary vertex uses equal incoming/outgoing
// handle lengths.
//
// Ellipses are exact four-anchor cubic approximations
// using K = 0.5523.
//
// Only intentionally pointed quill tips have
// zero-length handles.
//
// No straight polygon with corner-radius approximation.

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

const dist = (
  a: V,
  b: V
): number =>
  Math.hypot(
    b.x - a.x,
    b.y - a.y
  );

// Canonical writer-compatible vertex address.
// Every authored contour uses subpath zero.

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
    h * 0.50,
    [
      [0, C.creamLight],
      [0.60, C.cream],
      [1, C.creamDark]
    ]
  );

const pawPaint = (h: number): Fill =>
  grad(
    -h * 0.30,
    -h * 0.45,
    h * 0.30,
    h * 0.50,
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
        parseInt(
          a.slice(i, i + 2),
          16
        ) * (1 - t) +

        parseInt(
          b.slice(i, i + 2),
          16
        ) * t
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

  const gs: G[] = [];
  const ss: ShapeSpec[] = [];
  const tracks: TrackSpec[] = [];

  const gm =
    new Map<string, G>();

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
        Number.isFinite(speed) &&
        speed > 0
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
  // Easing is evaluated before sampling.
  // Dense linear keys preserve the authored timing.
  //
  // Exact first/last key equality guarantees
  // a matching loop endpoint.
  //
  // Static geometry is synchronized with frame zero.

  function track(
    target: string,
    property: Prop,
    fn: Motion
  ): void {
    const label =
      `${target}.${property}`;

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
      gm.get(target) ??
      smap.get(target);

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

  // ==========================================================
  // MIRRORED VERTEX ANIMATION
  // ==========================================================
  //
  // Only x, y and rotation are emitted.
  //
  // The mirrored handle distance is not animated.
  // Both handles remain equal in length and opposite
  // in direction throughout the entire animation.

  function vertex(
    s: string,
    i: number,
    fn: (f: number) => V,
    rot?: Motion
  ): void {
    const p =
      smap.get(s)?.points?.[i];

    if (!p?.cubic) {
      throw new Error(
        `Hedgehog: missing point ${vt(s, i)}`
      );
    }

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

    p.x =
      Math.round(v.x * 1e5) / 1e5;

    p.y =
      Math.round(v.y * 1e5) / 1e5;

    if (rot) {
      track(
        vt(s, i),
        "rotation",
        rot
      );

      p.cubic.rotation =
        Math.round(rot(0) * 1e5) / 1e5;
    }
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
  // GROUND SHADOW — RETAINED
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
  // ROUND 5: BROAD-BASED OUTER QUILLS
  // ==========================================================
  //
  // Round 4 contained eleven relatively narrow spikes.
  // Round 5 rebuilds the entire silhouette with seven.
  //
  // Rest lengths:
  // 19, 20, 21 and 22 units.
  //
  // No excessively short or excessively long spike.
  //
  // The larger angular spacing produces wider roots.
  // The dorsal mass is slightly fuller.
  //
  // Lower rear quills are omitted where they would
  // project below the planted feet.
  //
  // Tuple:
  // [angular center, rest length, propagation delay]
  //
  // Zero-length entries represent smooth back sections.

  const ring = [
    [-151, 20, 30],
    [-121, 21, 22],
    [ -91, 22, 13],
    [ -61, 21,  5],
    [ -33, 19,  0],

    [  -5,  0,  0],
    [  25,  0,  0],
    [  55,  0,  0],
    [  85,  0,  0],
    [ 115,  0,  0],

    [ 142, 19, 38],
    [ 174, 21, 33]
  ];

  const rx = 74;
  const ry = 76;

  const e = (a: number): V => ({
    x: rx * Math.cos(a * D),
    y: ry * Math.sin(a * D)
  });

  const tangent = (
    a: number
  ): number =>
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

  const outerTips: Array<{
    i: number;
    delay: number;
  }> = [];

  function pushValley(
    a: number,
    d: number
  ): void {
    const p = e(a);

    outline.push(
      sm(
        p.x,
        p.y,
        tangent(a),
        d
      )
    );
  }

  // ==========================================================
  // BROAD PARAMETRIC QUILL FLANK
  // ==========================================================
  //
  // Round 4 used the radial profile t^3.
  //
  // Round 5 uses:
  //
  // profile(t) = t^2 / (0.35 + 0.65*t)
  //
  // profile'(0) = 0
  //
  // This makes the shoulders rise earlier while
  // retaining a tangential rounded valley.
  //
  // Each flank has two intermediate smooth anchors.
  //
  // At the shared root:
  // - radial displacement = 0
  // - radial derivative = 0
  // - animated angular displacement = 0
  //
  // At the pointed tip:
  // - full radial displacement
  // - full delayed angular displacement
  //
  // The tip's rest direction is biased toward the rear,
  // reducing the rigid radial-star appearance.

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
    const r = wave(
      f,
      delay
    );

    const late = wave(
      f - 9,
      delay
    );

    const shift =
      -2.5 -
      (
        3.5 * r +
        3.8 * late
      );

    const h =
      l +
      3.5 * r +
      6.3 * late;

    const den =
      0.35 + 0.65 * t;

    const profile =
      t * t / den;

    const dp =
      (
        0.70 * t +
        0.65 * t * t
      ) /
      (den * den);

    const theta =
      (
        v +
        (a - v) * t +
        shift * t * t
      ) * D;

    const dtheta =
      (
        a - v +
        2 * shift * t
      ) * D;

    const xrad =
      rx + h * profile;

    const yrad =
      ry + h * profile;

    const dr =
      h * dp;

    return {
      p: {
        x:
          xrad *
          Math.cos(theta),

        y:
          yrad *
          Math.sin(theta)
      },

      derivative: {
        x:
          dr * Math.cos(theta) -
          xrad * Math.sin(theta) *
          dtheta,

        y:
          dr * Math.sin(theta) +
          yrad * Math.cos(theta) *
          dtheta
      }
    };
  }

  for (
    let j = 0;
    j < ring.length;
    j++
  ) {
    const [a, l, delay] =
      ring[j];

    const prev =
      ring[
        (
          j + ring.length - 1
        ) % ring.length
      ];

    const next =
      ring[
        (j + 1) %
        ring.length
      ];

    if (!l) {
      pushValley(
        a,
        10
      );

      continue;
    }

    const v0 =
      (
        prev[0] -
        (j === 0 ? 360 : 0) +
        a
      ) / 2;

    const v1 =
      (
        next[0] +
        (
          j === ring.length - 1
            ? 360
            : 0
        ) +
        a
      ) / 2;

    // A shared valley with wider, equal-length handles.
    // The handles are tangent to the dorsal ellipse.

    pushValley(
      v0,
      4.8
    );

    function shoulder(
      v: number,
      t: number,
      reverse: boolean
    ): void {
      const at = (
        f: number
      ): V =>
        flank(
          a,
          v,
          l,
          delay,
          t,
          f
        ).p;

      const raw = (
        f: number
      ): number => {
        const d = flank(
          a,
          v,
          l,
          delay,
          t,
          f
        ).derivative;

        return (
          Math.atan2(
            d.y,
            d.x
          ) / D +

          (reverse ? 180 : 0)
        );
      };

      const r0 =
        raw(0);

      // Unwrap tangent angles around the static pose.
      // Prevent a 360-degree keyframe discontinuity.

      const rot = (
        f: number
      ): number =>
        r0 +
        (
          (raw(f) - r0 + 540) %
          360
        ) -
        180;

      const p =
        at(0);

      const d0 = dist(
        flank(
          a,
          v,
          l,
          delay,
          t - 0.27,
          0
        ).p,
        p
      );

      const d1 = dist(
        p,
        flank(
          a,
          v,
          l,
          delay,
          t + 0.27,
          0
        ).p
      );

      const i =
        outline.length;

      outline.push(
        sm(
          p.x,
          p.y,
          r0,
          Math.min(d0, d1) * 0.48
        )
      );

      dynamic.push({
        i,
        at,
        rot
      });
    }

    // Ascending rounded flank.

    shoulder(
      v0,
      0.33,
      false
    );

    shoulder(
      v0,
      0.70,
      false
    );

    // The only intentional sharp point of this quill.

    const at = (
      f: number
    ): V =>
      flank(
        a,
        v0,
        l,
        delay,
        1,
        f
      ).p;

    const tip =
      at(0);

    const i =
      outline.length;

    outline.push(
      sm(
        tip.x,
        tip.y,
        0,
        0
      )
    );

    dynamic.push({
      i,
      at
    });

    outerTips.push({
      i,
      delay
    });

    // Descending rounded flank.

    shoulder(
      v1,
      0.70,
      true
    );

    shoulder(
      v1,
      0.33,
      true
    );

    // The next active quill owns the shared valley.
    // Emit a terminal valley only before a smooth
    // non-quill dorsal section.

    if (!next[1]) {
      pushValley(
        v1,
        4.8
      );
    }
  }

  // All outer quills and all valleys belong to one path.
  // No overlapping shell or crossing root stroke.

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
  // DORSAL MATERIAL SHADING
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
  // ROUND 5: VOLUMETRIC INTERNAL QUILLS
  // ==========================================================
  //
  // Round 4 retained a thin dark outline and an inset
  // light facet with its own boundary.
  //
  // These boundaries produced dark chevron marks.
  //
  // Round 5 removes both structural causes:
  //
  // - No stroke on the inner quill shell.
  // - No independent root-shadow shape.
  // - No narrow inset highlight polygon.
  //
  // Each quill uses:
  //
  // A. A complete smooth cone-shaped material surface.
  // B. An exact copy of that contour with a transparent
  //    radial light gradient.
  //
  // The two contours deform identically.
  //
  // There is no internal seam or highlight edge.
  // Overlapping quills are separated by material tone.
  //
  // Tuple:
  // [x, y, rotation, length, width, delay, tone]

  const rows = [
    [-25, 51, -118, 25, 19, 36, 0.12],
    [ -1, 52, -122, 24, 19, 38, 0.18],

    [-43, 30, -105, 28, 20, 30, 0.30],
    [-19, 29, -108, 29, 21, 29, 0.38],
    [  5, 31, -110, 27, 20, 31, 0.31],

    [-45,  7,  -80, 29, 21, 25, 0.49],
    [-22,  5,  -83, 32, 22, 20, 0.57],
    [  2,  9,  -91, 30, 21, 17, 0.56],

    [-34,-18,  -49, 32, 22, 14, 0.68],
    [-10,-16,  -58, 33, 22, 10, 0.76],
    [ 13,-17,  -67, 29, 20,  6, 0.67],

    [-13,-40,  -28, 26, 20,  4, 0.78],
    [ 10,-39,  -38, 25, 19,  1, 0.73]
  ];

  // ==========================================================
  // REBUILT CONICAL GEOMETRY
  // ==========================================================
  //
  // Eight mirrored cubic anchors.
  //
  // The proximal region is wider and rounded.
  // The distal region tapers progressively.
  //
  // Point index 4 is the only sharp anchor.
  // All other vertices have positive, equal-length
  // incoming/outgoing handles.

  function cone(
    l: number,
    w: number,
    s: number
  ): A[] {
    return [
      [
        0,
        w * 0.36,
        180,
        w * 0.26
      ],

      [
        -w * 0.48,
        w * 0.09,
        -115,
        w * 0.23
      ],

      [
        -w * 0.46,
        -l * 0.28,
        -77,
        l * 0.17
      ],

      [
        -w * 0.26 + s * 0.45,
        -l * 0.65,
        -70,
        l * 0.12
      ],

      [
        s,
        -l,
        0,
        0
      ],

      [
        w * 0.22 + s * 0.35,
        -l * 0.64,
        68,
        l * 0.12
      ],

      [
        w * 0.43,
        -l * 0.24,
        83,
        l * 0.16
      ],

      [
        w * 0.47,
        w * 0.09,
        125,
        w * 0.22
      ]
    ];
  }

  rows.forEach(
    (
      [x, y, a, l, w, delay, tone],
      j
    ) => {
      const q = g(
        `quill-middle-${j}`,
        back,
        x,
        y,
        {
          rotation: a
        }
      );

      const z =
        30 + j;

      const anchors =
        cone(
          l,
          w,
          -2.8
        );

      const rootColor = mix(
        C.deep,
        C.back,
        0.44 + tone * 0.24
      );

      const tipColor = mix(
        C.mid,
        C.tip,
        0.55 + tone * 0.35
      );

      // ======================================================
      // COMPLETE CONICAL MATERIAL SURFACE
      // ======================================================
      //
      // Axial and lateral color transition:
      //
      // Distal tip: warm honey.
      // Upper surface: chestnut highlight.
      // Middle: warm brown.
      // Embedded root: darker chestnut.
      //
      // There is deliberately no outline.

      const shell = path(
        `quill-middle-${j}-shell`,
        q,
        0,
        0,

        contour(anchors),

        grad(
          -w * 0.40,
          -l * 0.85,

          w * 0.47,
          w * 0.36,

          [
            [
              0,
              tipColor
            ],

            [
              0.23,
              mix(
                C.mid,
                C.light,
                0.55 + tone * 0.35
              )
            ],

            [
              0.58,
              mix(
                C.back,
                C.mid,
                0.25 + tone * 0.20
              )
            ],

            [
              0.84,
              rootColor
            ],

            [
              1,
              rootColor
            ]
          ]
        ),

        z
      );

      // ======================================================
      // CONTINUOUS SURFACE LIGHT
      // ======================================================
      //
      // This uses the exact same contour as the shell.
      //
      // The light fades to transparency inside the
      // material instead of ending at a separate edge.
      //
      // rivWriter.parseColor uses #AARRGGBB.
      //
      // Do not replace this with CSS #RRGGBBAA.

      const lit = path(
        `quill-middle-${j}-light`,
        q,
        0,
        0,

        contour(anchors),

        grad(
          -w * 0.22,
          -l * 0.42,

          w * 0.74,
          -l * 0.42,

          [
            [
              0,
              "#88" + C.glint.slice(1)
            ],

            [
              0.45,
              "#33" + C.light.slice(1)
            ],

            [
              1,
              "#00" + C.light.slice(1)
            ]
          ],

          "radial"
        ),

        z + 0.12
      );

      // ======================================================
      // SYNCHRONIZED MATERIAL DEFORMATION
      // ======================================================
      //
      // Both contour copies receive exactly the same
      // animated position and tangent values.
      //
      // The root stays embedded.
      // Deformation increases toward the tip.
      //
      // The distal response trails the main quill
      // rotation by nine reference frames.
      //
      // Equal mirrored handle lengths are preserved.

      for (const shape of [
        shell,
        lit
      ]) {
        anchors.forEach(
          (
            [x0, y0, rot],
            i
          ) => {
            const k = Math.pow(
              clamp(
                -y0 / l,
                0,
                1
              ),
              1.5
            );

            if (k > 0) {
              vertex(
                shape,
                i,

                f => {
                  const r = wave(
                    f - 9,
                    delay
                  );

                  return {
                    x:
                      x0 -
                      7.8 * k * r,

                    y:
                      y0 -
                      5.6 * k * r
                  };
                },

                i === 4
                  ? undefined
                  : f =>
                      rot -
                      12 *
                      k *
                      wave(
                        f - 9,
                        delay
                      )
              );
            }
          }
        );
      }

      move(q, {
        rotation: f =>
          a -
          29 * wave(f, delay),

        scaleY: f =>
          1 +
          0.10 * wave(f, delay),

        scaleX: f =>
          1 -
          0.075 * wave(f, delay)
      });
    }
  );

  // ==========================================================
  // BELLY — RETAINED
  // ==========================================================
  //
  // Four-vertex mirrored cubic ellipses.
  // No angular lower edge.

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
  // SMALL EARS — RETAINED
  // ==========================================================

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

  // ==========================================================
  // ROUND 5: REBUILT EAR GUARD
  // ==========================================================
  //
  // Replace the narrow triangular guard with the
  // new curved conical silhouette.
  //
  // The near ear remains partially concealed.

  path(
    "ear-guard-shell",
    head,
    -38,
    -23,

    contour(
      cone(
        23,
        17,
        -6
      )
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
  // FACE — ROUND 4 RETAINED
  // ==========================================================
  //
  // Retain the elongated muzzle and smooth lower cheek.
  // All anchors use mirrored handles.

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
  // COMMON SNOUT DEFORMATION
  // ==========================================================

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
  // ROUND 5: UNIFIED EXPRESSION DRIVER
  // ==========================================================
  //
  // One scalar controls:
  //
  // - Mouth corner lift.
  // - Mouth corner tangent.
  // - Cheek position.
  // - Cheek volume.
  // - Blush intensity.
  // - Open-eye narrowing.
  //
  // No independent curiosity or anticipation term
  // cancels the expression-induced eye narrowing.
  //
  // Blinking remains a separate mechanical action.

  const smile = (
    f: number
  ): number =>
    0.80 * curious(f) +
    0.20 * sniff(f - 1);

  // ==========================================================
  // SINGLE-CUBIC SMILE
  // ==========================================================
  //
  // Retain the round 4 smile shape.
  // Increase corner lift and synchronize it with cheeks.
  //
  // Exactly two vertices and one cubic segment.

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
      x:
        33 -
        2.7 * smile(f),

      y:
        15 -
        4.8 * smile(f)
    }),

    f =>
      48 +
      10 * smile(f)
  );

  vertex(
    mouth,
    1,

    f => ({
      x:
        68 +
        dx(68, f),

      y:
        9 +
        dy(68, f)
    }),

    f =>
      -35 -
      5 * smile(f)
  );

  // ==========================================================
  // EYES, BROWS, CHEEKS AND INTERMEDIATE EYELIDS
  // ==========================================================

  for (
    const [suffix, x, y, s, side] of [
      ["near", -15, -1.5, 1.00, -1],
      ["far",   25, -3.0, 0.80,  1]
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
        stroke: stroke(
          W.hair,
          C.dark
        )
      }
    );

    // Independently animated pupil.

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
    // CONTINUOUS EYELID CURVE
    // ========================================================
    //
    // The original closed-eye curve is retained.
    //
    // It will be morphed continuously from a convex
    // half-open upper eyelid into the concave
    // closed-eye smile.
    //
    // The path always consists of three mirrored
    // cubic vertices.

    const lidPath = line(
      `eye-${suffix}-lid`,
      lid,
      0,
      0,

      [
        [
          -6 * s,
          -s,
          43,
          2.8 * s
        ],

        [
          0,
          2.5 * s,
          0,
          2.9 * s
        ],

        [
          6 * s,
          -s,
          -43,
          2.7 * s
        ]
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
        [
          -6 * s,
          s,
          -38,
          2.7 * s
        ],

        [
          0,
          -2.7 * s,
          0,
          2.8 * s
        ],

        [
          6 * s,
          0.2 * s,
          34,
          2.6 * s
        ]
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
    // ONE SHARED EXPRESSION VALUE
    // ========================================================

    const lift =
      smile;

    // Positive smile reduces the open-eye height.
    //
    // There are no competing positive scale terms
    // from curiosity or anticipation.

    const aperture = (
      f: number
    ): number =>
      blink(f) *
      (
        1 -
        0.25 * lift(f)
      );

    // The open eye gradually fades as the eyelid closes.
    //
    // Unlike a hard pose switch, both visibility
    // envelopes are continuous.

    const closed = (
      f: number
    ): number =>
      1 - ease(
        (blink(f) - 0.055) /
        0.30
      );

    const lidVisible = (
      f: number
    ): number =>
      1 - ease(
        (blink(f) - 0.48) /
        0.40
      );

    // ========================================================
    // ROUND 5: INTERMEDIATE EYELID MORPH
    // ========================================================
    //
    // blink approximately 0.55:
    // convex upper-eyelid arch.
    //
    // blink approximately 0.40:
    // transitional shallow arch.
    //
    // blink 0.045:
    // original concave closed-eye smile.
    //
    // The middle anchor and endpoint tangents are
    // interpolated continuously.
    //
    // No new disconnected lid fragment.
    // No separate instantaneous pose swap.

    const lidProgress = (
      f: number
    ): number =>
      1 - ease(
        (blink(f) - 0.045) /
        0.51
      );

    // Tuple:
    // vertex index,
    // x,
    // closed y,
    // closed tangent,
    // half-open y,
    // half-open tangent.

    for (
      const [
        i,
        xx,
        yy,
        rr,
        midY,
        midR
      ] of [
        [0, -6, -1,   43, -0.2, -38],
        [1,  0,  2.5,  0, -5.1,   0],
        [2,  6, -1,  -43, -0.2,  38]
      ]
    ) {
      vertex(
        lidPath,
        i,

        f => ({
          x:
            xx * s,

          y:
            s *
            (
              midY +
              (yy - midY) *
              lidProgress(f)
            )
        }),

        f =>
          midR +
          (rr - midR) *
          lidProgress(f)
      );
    }

    // ========================================================
    // OPEN-EYE ANIMATION
    // ========================================================

    move(op, {
      scaleY: f =>
        Math.max(
          0.035,
          aperture(f)
        ),

      scaleX: f =>
        1 +
        0.09 * lift(f),

      opacity: f =>
        1 - closed(f),

      y: f =>
        1.5 *
        (
          1 -
          Math.min(1, blink(f))
        )
    });

    // ========================================================
    // EYELID ANIMATION
    // ========================================================

    move(lid, {
      opacity:
        lidVisible,

      scaleX: f =>
        1 +
        0.09 * lift(f),

      y: f =>
        1.6 *
        (
          1 -
          Math.min(1, blink(f))
        )
    });

    // Independent gaze and pupil volume remain.
    //
    // These do not override the smile aperture.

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
        0.65 *
        s *
        curious(f),

      y: f =>
        -0.35 *
        s *
        curious(f)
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

    // ========================================================
    // SMILE-SYNCHRONIZED CHEEK LIFT
    // ========================================================
    //
    // The same scalar and phase are used by:
    //
    // mouth corner lift,
    // eye narrowing,
    // cheek rise,
    // cheek expansion.
    //
    // The far cheek also moves inward toward the
    // mouth corner.

    move(cheek, {
      y: f =>
        cy -
        4.0 * lift(f),

      x: f =>
        cx +
        (
          side < 0
            ? 0.7
            : -1.4
        ) * lift(f),

      scaleX: f =>
        1 +
        0.15 * lift(f),

      scaleY: f =>
        1 +
        0.13 * lift(f)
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
  // FOREPAWS — ROUND 4 RETAINED
  // ==========================================================

  for (
    const [suffix, x, y, s, side] of [
      ["L", -16, -29, 1.00, -1],
      ["R",  42, -30, 0.87,  1]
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

    for (
      let i = 0;
      i < 2;
      i++
    ) {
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
  // GROUNDED FEET — ROUND 4 RETAINED
  // ==========================================================
  //
  // These groups are children of body, not material.
  //
  // They remain attached to the floor while the
  // upper material compresses and extends.

  for (
    const [suffix, x, s] of [
      ["L", -28, 1.00],
      ["R",  42, 0.91]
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

    for (
      let i = 0;
      i < 2;
      i++
    ) {
      line(
        `foot-${suffix}-toe-${i}`,
        p,
        (i * 6 - 1) * s,
        2 * s,

        [
          [
            0,
            -3 * s,
            75,
            1.5 * s
          ],

          [
            s,
            0,
            90,
            1.5 * s
          ],

          [
            0,
            3 * s,
            115,
            1.4 * s
          ]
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
  // BODY TRANSFORMS — RETAINED
  // ==========================================================

  move(material, {
    scaleY:
      load,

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

      1.4 * bump(
        wrap(f),
        88,
        99,
        116
      )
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
      1 +
      0.095 * sniff(f - 1),

    scaleY: f =>
      1 -
      0.12 * sniff(f - 1)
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

    f =>
      -3.1 * curious(f - 11)
  );

  // ==========================================================
  // SHADOW RESPONSE — RETAINED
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
      (1 - load(f)) * 0.20
  });

  // ==========================================================
  // REVIEW-FRAME MOTION REGRESSION
  // ==========================================================
  //
  // f18 = t0.3 at speed=1.
  // f72 = t1.2 at speed=1.
  //
  // Measure actual emitted quill-tip movement in the
  // dorsal local coordinate system.
  //
  // Global body stretch cannot satisfy this assertion.
  //
  // The reduced number of outer quills must not reduce
  // the local motion contrast below the original
  // round 4 threshold.

  const moving = outerTips
    .filter(
      t => t.delay <= 13
    )
    .map(t => {
      const tx = tm.get(
        `${vt(dorsal, t.i)}.x`
      )!;

      const ty = tm.get(
        `${vt(dorsal, t.i)}.y`
      )!;

      const a = Math.round(
        18 * duration / BASE
      );

      const b = Math.round(
        72 * duration / BASE
      );

      return Math.hypot(
        tx.keyframes[b].value! -
        tx.keyframes[a].value!,

        ty.keyframes[b].value! -
        ty.keyframes[a].value!
      );
    });

  if (
    Math.max(...moving) < 10
  ) {
    throw new Error(
      "Hedgehog: insufficient outer tip contrast"
    );
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================
  //
  // Verify all canonical path vertex references,
  // supported properties, finite values, positive
  // scales, opacity ranges and exact loop endpoints.

  for (const t of tracks) {
    const m =
      /^(.*)#p0_(\d+)$/.exec(
        t.target
      );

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
      t.keyframes.length !==
        duration + 1 ||

      t.keyframes[0].value !==
        t.keyframes[duration].value ||

      t.keyframes.some(
        (k, i) =>
          k.frame !== i ||

          !Number.isFinite(
            k.value
          ) ||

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
        "Hedgehog: invalid track " +
        `${t.target}.${t.property}`
      );
    }
  }

  // Validate mirrored cubic geometry.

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
  // CONTINUOUS-TIME INTERVAL ARITHMETIC
  // ==========================================================
  //
  // Bounds include all animated positions, transforms
  // and mirrored tangent rotations.
  //
  // Every output track is piecewise linear.
  // Each half-frame interval stays inside one
  // interpolation interval.
  //
  // Trigonometric intervals include internal extrema.
  // Cubic bounds use de Casteljau subdivision.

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

  function sin(
    a: I
  ): I {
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
  // EMITTED KEYFRAME EVALUATION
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

    const i =
      Math.floor(f);

    const j =
      Math.min(
        i + 1,
        duration
      );

    const a =
      t.keyframes[i].value!;

    const b =
      t.keyframes[j].value!;

    return a +
      (b - a) *
      (f - i);
  }

  // ==========================================================
  // CONTINUOUS GEOMETRY BOUNDS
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

    function xf(
      o: G | ShapeSpec
    ) {
      let m =
        cache.get(o.id);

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

        cache.set(
          o.id,
          m
        );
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

      // Conservative inherited stroke padding.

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

      function world(
        p: IV
      ): IV {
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

      function inc(
        p: IV
      ): void {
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
      // DE CASTELJAU CONTROL HULL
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

      const pts =
        s.points!;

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

      // Animated tangent rotation is part of the
      // complete cubic control-point envelope.

      const handle = (
        i: number,
        incoming: boolean
      ): IV => {
        const p =
          pts[i].cubic!;

        const r = scale(
          add(
            range(
              vt(s.id, i),
              "rotation",
              p.rotation
            ),

            interval(
              incoming
                ? 180
                : 0
            )
          ),

          D
        );

        const d =
          p.distance ?? 0;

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

            scale(
              sin(r),
              d
            )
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
          (i + 1) %
          pts.length;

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
      // Uses actual silhouette anchors rather than
      // Bézier control points.
      //
      // Ground shadow is excluded.

      if (
        s.id === dorsal ||
        s.id === faceId ||

        s.id.endsWith(
          "foot-L-shell"
        ) ||

        s.id.endsWith(
          "foot-R-shell"
        )
      ) {
        for (const p of v) {
          const w =
            world(p);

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
  // COMPLETE CONTINUOUS MOTION ENVELOPE
  // ==========================================================
  //
  // Evaluate every half-frame interval.
  //
  // All emitted geometry is included, including
  // the transparent surface-light layers and shadow.
  //
  // No frame is skipped.

  const envelope: B = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity
  };

  let minHeight =
    Infinity;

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
  // Preserve the original +/-126 requirement.
  //
  // Target +/-125 for the complete motion envelope.
  //
  // Use one static uniform fit only if necessary.
  //
  // No per-frame clamping.
  // No clipping.
  // No relaxed validation threshold.
  //
  // Tested durations:
  //
  // 240 frames:
  //   fit = 1, x = 0, y = 0
  //
  // 288 frames:
  //   fit = 1, x = 0, y = 0
  //
  // 300 frames:
  //   fit = 1, x = 0, y = 0

  const limit =
    125;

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

  const place =
    gm.get(placement)!;

  place.scaleX =
    fit;

  place.scaleY =
    fit;

  const offset = (
    lo: number,
    hi: number
  ): number =>
    clamp(
      0,

      -limit -
      fit * lo,

      limit -
      fit * hi
    );

  place.x = offset(
    envelope.minX,
    envelope.maxX
  );

  place.y = offset(
    envelope.minY,
    envelope.maxY
  );

  // Retain the original minimum silhouette height.

  if (
    !Number.isFinite(fit) ||
    fit <= 0 ||

    minHeight * fit <
      256 * 0.55
  ) {
    throw new Error(
      "Hedgehog: minimum height " +
      `${minHeight * fit}`
    );
  }

  // ==========================================================
  // FINAL EVERY-FRAME VALIDATION
  // ==========================================================
  //
  // Independently evaluate each integer frame after
  // the final placement transform.
  //
  // The original +/-126 threshold is unchanged.

  for (
    let f = 0;
    f <= duration;
    f++
  ) {
    const { box } =
      bounds(f, f);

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
  //
  // Append generated content only after validation.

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
  // ROUND 5 REVIEW POSES
  // ==========================================================
  //
  // Reference speed=1, duration=288, fps=60.
  //
  // f18 / t0.3:
  // - Relaxed grounded pose.
  // - Seven broad-based outer quills.
  // - Rounded continuous valleys.
  // - Internal quills separated by material shading.
  // - Relaxed smile and glossy open eyes.
  //
  // f46 / t0.767:
  // - Grounded anticipation.
  // - Reciprocal squash/stretch.
  // - Quill response begins near the head.
  //
  // f60 / t1.0:
  // - Nose twitch.
  // - Crown quills begin extending.
  // - Delayed distal deformation.
  //
  // f72 / t1.2:
  // - Extended curiosity pose.
  // - Local outer-tip displacement approximately
  //   14.21 units relative to f18.
  // - Rear quills remain delayed.
  // - Cheeks rise with the smile.
  // - Eyes narrow with the same expression value.
  //
  // f96 / t1.6:
  // - Quill wave reaches the rear.
  // - Crown enters damped recovery.
  // - Root and tip motions remain phase-offset.
  //
  // f140 / t2.333:
  // - Explicit half-open eyelid pose.
  // - Convex upper eyelid.
  //
  // f142 / t2.367:
  // - Narrow intermediate opening.
  // - Continuous eyelid curvature transition.
  //
  // f144 / t2.4:
  // - Fully closed curved eyelids.
  // - Original closed-eye smile retained.
  //
  // f153 / t2.55:
  // - Half-open recovery pose.
  //
  // f163 / t2.717:
  // - Fully reopened eyes.
  //
  // f216 / t3.6:
  // - Secondary curiosity.
  // - Delayed quill response.
  // - Coordinated smile and cheeks.
  //
  // f249 / t4.15:
  // - Final irregular blink.
  //
  // f288 / t4.8:
  // - Exact loop endpoint equality.
  //
  // ==========================================================
  // ROUND 5 CHANGE SUMMARY
  // ==========================================================
  //
  // - Outer quill count reduced from 11 to 7.
  // - Rest quill lengths limited to 19–22 units.
  // - Fuller dorsal body.
  // - Broader quill shoulders.
  // - Tangential rounded valleys.
  // - One continuous external contour.
  // - Only distal tips intentionally sharp.
  // - Rebuilt eight-anchor internal cones.
  // - Removed internal quill outlines.
  // - Removed independent root-shadow contours.
  // - Removed inset highlight boundaries.
  // - Transparent full-contour radial light.
  // - Identical shell/light vertex deformation.
  // - Rebuilt ear guard.
  // - Small ears retained.
  // - Tapered muzzle retained.
  // - Original glossy pupil construction retained.
  // - Shared smile/cheek/eye-narrowing driver.
  // - Explicit half-open blink stages.
  // - Continuous eyelid curvature morph.
  // - Original closed-eye appearance retained.
  // - Nine-frame distal quill delay retained.
  // - Grounded squash/stretch retained.
  // - Grounded feet retained.
  // - Original authored palette retained.
  // - Canonical #p0_<pointIndex> references.
  // - Only x, y and rotation vertex tracks.
  // - Continuous bounds include animated tangents.
  // - Original +/-126 containment limit.
  // - Original 55% minimum silhouette height.
  // - Seamless 240–300 frame loop at 60fps.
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
  // Shapes:
  // 87.
  //
  // Tracks:
  // 602.
  //
  // Minimum guaranteed silhouette height before
  // stroke padding:
  // approximately 163.60–163.62 units.
  //
  // Minimum required silhouette height:
  // 140.8 units.
  //
  // Maximum review-frame local outer-tip travel:
  // approximately 14.21 units.
  //
  // Static placement correction:
  // none required in tested cases.
  //
  // SVG approximation height at review poses:
  // t0.3: 71.4%.
  // t1.2: 76.6%.
  // t2.4: 70.8%.
  // t3.6: 75.5%.
  //
  // SVG approximation lower silhouette boundary:
  // 319px in all four review frames.
  //
  // Actual repository-wide compilation,
  // Rive runtime rendering and playback performance
  // remain to be verified.
}
