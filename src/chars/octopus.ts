// rive-mcp by ODU33104. Original vector octopus.
// See LICENSE and AGENTS.md.
//
// Octopus r1 — Coral Drifter
//
// References:
//   chars-wip/src/chars/ghost.ts
//   chars-wip/src/chars/slime.ts
//   chars-wip/src/mascotTemplate.ts
//   chars-wip/src/rivWriter.ts
//
// Palette audit:
//   Confirmed palette keys used by mascotTemplate.ts:
//     primary
//     primaryStrong
//     accent
//
//   Palette keys consumed by this character:
//     [] (none)
//
//   Character-specific colors intentionally override pal,
//   following the approach used by ghost.ts and slime.ts.
//
// Design:
//   - Rounded, slightly asymmetric coral-colored mantle.
//   - Eight individually articulated, tapered arms.
//   - Four rear arms and four foreground arms.
//   - Continuous cubic contours with rounded arm tips.
//   - Anatomically attached, animated suction cups.
//   - Warm coral, peach and muted plum color hierarchy.
//   - Glossy expressive eyes, blush and reflected light.
//   - Small ink puff with drifting satellite droplets.
//
// Animation:
//   - 240–300 frames at 60 fps.
//   - Two swimming pulses per loop.
//   - Anticipation, propulsion, drag and elastic recovery.
//   - Root-to-tip traveling waves along all eight arms.
//   - Phase-shifted secondary motion.
//   - Volume-conscious mantle squash and stretch.
//   - Three irregular blinks with asymmetric timing.
//   - Anticipatory mouth contraction and ink release.
//   - Matching animation endpoint values.
//
// Implementation notes:
//   - Only asymmetric cubic vertices receive animated
//     inDistance / outDistance properties.
//   - Animated contours do not specify inRotation.
//   - Vertex target syntax follows slime.ts.
//   - Static cubic contours may use mirrored vertices.
//   - No clipping is required.
//   - No external helper dependencies.
//
// Verification status:
//   Repository sources and writer contracts inspected
//   through GitHub on chars-wip.
//   This implementation has not been compiled against the
//   repository or rendered in an actual Rive runtime.
//   Visual quality and continuous playback remain unverified.
//   No repository files have been modified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Keyframe = TrackSpec["keyframes"][number];
type Property = TrackSpec["property"];
type Easing = NonNullable<Keyframe["easing"]>;

type Vec = {
  x: number;
  y: number;
};

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
];

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing
];

type VertexPose = {
  x: number;
  y: number;
  rotation: number;
  inDistance: number;
  outDistance: number;
};

type VertexProperty = keyof VertexPose;

type ArmSpec = {
  name: string;
  rear: boolean;
  side: -1 | 1;
  phase: number;
  amplitude: number;
  centers: Vec[];
  widths: number[];
  cups: number[];
};

type ArmSample = {
  center: Vec;
  tangent: Vec;
  normal: Vec;
  width: number;
};

type ArmPose = {
  points: VertexPose[];
  sample: (u: number) => ArmSample;
};

type MantleState = {
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
};

const FPS = 60;
const BASE = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const EASE = {
  smooth: [0.42, 0, 0.58, 1],
  anticipate: [0.48, 0.04, 0.78, 0.45],
  release: [0.12, 0.70, 0.28, 1],
  settle: [0.18, 0.66, 0.36, 1],
  close: [0.48, 0.02, 0.84, 0.52],
  open: [0.12, 0.74, 0.32, 1],
  drift: [0.18, 0.42, 0.44, 1],
  linear: "linear",
  hold: "hold"
} satisfies Record<string, Easing>;

const VERTEX_PROPERTIES = [
  "x",
  "y",
  "rotation",
  "inDistance",
  "outDistance"
] as const satisfies readonly VertexProperty[];

// ============================================================
// NUMERIC UTILITIES
// ============================================================

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function round(n: number): number {
  return Math.round(n * 100000) / 100000;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(n: number): number {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
}

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function wrapFrame(f: number): number {
  return ((f % BASE) + BASE) % BASE;
}

function v(x: number, y: number): Vec {
  return { x, y };
}

function add(a: Vec, b: Vec): Vec {
  return v(a.x + b.x, a.y + b.y);
}

function sub(a: Vec, b: Vec): Vec {
  return v(a.x - b.x, a.y - b.y);
}

function mul(a: Vec, s: number): Vec {
  return v(a.x * s, a.y * s);
}

function length(a: Vec): number {
  return Math.hypot(a.x, a.y);
}

function normalize(a: Vec): Vec {
  const d = length(a);

  return d > 1e-8
    ? mul(a, 1 / d)
    : v(1, 0);
}

function normal(a: Vec): Vec {
  return v(-a.y, a.x);
}

function angle(a: Vec): number {
  return Math.atan2(a.y, a.x) / DEG;
}

function rotate(a: Vec, degrees: number): Vec {
  const c = Math.cos(degrees * DEG);
  const s = Math.sin(degrees * DEG);

  return v(
    a.x * c - a.y * s,
    a.x * s + a.y * c
  );
}

function polar(degrees: number, distance: number): Vec {
  return v(
    Math.cos(degrees * DEG) * distance,
    Math.sin(degrees * DEG) * distance
  );
}

function unwrap(value: number, reference: number): number {
  while (value - reference > 180) value -= 360;
  while (value - reference < -180) value += 360;

  return value;
}

function mixVec(a: Vec, b: Vec, t: number): Vec {
  return v(
    lerp(a.x, b.x, t),
    lerp(a.y, b.y, t)
  );
}

// A finite, C2-continuous event envelope.
//
// Unlike a repeating sine, this gives the character
// a distinct anticipation, action and recovery interval.

function pulse(
  f: number,
  start: number,
  peak: number,
  end: number
): number {
  if (f <= start || f >= end) return 0;

  if (f <= peak) {
    return smootherstep(
      (f - start) / (peak - start)
    );
  }

  return 1 - smootherstep(
    (f - peak) / (end - peak)
  );
}

function periodicPulse(
  f: number,
  start: number,
  peak: number,
  end: number
): number {
  const t = wrapFrame(f);

  return (
    pulse(t - BASE, start, peak, end) +
    pulse(t, start, peak, end) +
    pulse(t + BASE, start, peak, end)
  );
}

// ============================================================
// PAINT UTILITIES
// ============================================================

function solid(color: string): Fill {
  return { color };
}

function alpha(color: string, opacity: number): string {
  // rivWriter uses #AARRGGBB for eight-digit colors.
  return (
    "#" +
    Math.round(clamp(opacity, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0") +
    color.replace(/^#/, "")
  );
}

function gradient(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[number, string]>,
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

// ============================================================
// STATIC CUBIC GEOMETRY
// ============================================================

function tangent(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance
    }
  };
}

function anchors(data: Anchor[]): Point[] {
  return data.map((a) => tangent(...a));
}

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return tangent(
    x,
    y,
    rotation,
    distance,
    distance
  );
}

function copyPoints(points: Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  }));
}

function vertexTarget(
  shapeId: string,
  index: number
): string {
  return `${shapeId}#p0_${index}`;
}

function pointFromPose(p: VertexPose): Point {
  return {
    x: round(p.x),
    y: round(p.y),
    cubic: {
      rotation: round(p.rotation),
      inDistance: round(p.inDistance),
      outDistance: round(p.outDistance)
    }
  };
}

function cubicAt(
  a: Vec,
  b: Vec,
  c: Vec,
  d: Vec,
  t: number
): Vec {
  const u = 1 - t;

  return v(
    u * u * u * a.x +
      3 * u * u * t * b.x +
      3 * u * t * t * c.x +
      t * t * t * d.x,

    u * u * u * a.y +
      3 * u * u * t * b.y +
      3 * u * t * t * c.y +
      t * t * t * d.y
  );
}

// ============================================================
// CENTERLINE SPLINE
// ============================================================
//
// Arms are constructed as tapered ribbons around curved
// centerlines. The centerlines are not visible strokes.
//
// Each visible arm is a closed cubic contour:
//
//   inner root
//     -> first side
//     -> rounded distal cap
//     -> opposite side
//     -> concealed proximal cap
//
// This avoids the uniform thickness and mechanical appearance
// of rotated capsule segments.

function spline(points: Vec[], u: number): Vec {
  const count = points.length - 1;
  const scaled = clamp(u, 0, 1) * count;
  const i = Math.min(count - 1, Math.floor(scaled));
  const t = scaled - i;

  const p0 = points[Math.max(0, i - 1)];
  const p1 = points[i];
  const p2 = points[i + 1];
  const p3 = points[Math.min(count, i + 2)];

  const t2 = t * t;
  const t3 = t2 * t;

  const component = (
    a: number,
    b: number,
    c: number,
    d: number
  ): number =>
    0.5 * (
      2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3
    );

  return v(
    component(p0.x, p1.x, p2.x, p3.x),
    component(p0.y, p1.y, p2.y, p3.y)
  );
}

function widthAt(widths: number[], u: number): number {
  const n = widths.length - 1;
  const q = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(q));
  const t = smoothstep(q - i);

  return lerp(widths[i], widths[i + 1], t);
}

// ============================================================
// PERIODIC SWIMMING DYNAMICS
// ============================================================

function anticipationAt(f: number): number {
  return (
    periodicPulse(f, 8, 37, 53) +
    0.72 * periodicPulse(f, 170, 192, 208)
  );
}

function thrustAt(f: number): number {
  return (
    periodicPulse(f, 39, 59, 108) +
    0.74 * periodicPulse(f, 194, 213, 258)
  );
}

function recoilAt(f: number): number {
  return (
    periodicPulse(f, 68, 86, 114) -
    0.30 * periodicPulse(f, 99, 114, 140) +
    0.65 * periodicPulse(f, 222, 237, 263)
  );
}

function inkPreparationAt(f: number): number {
  return periodicPulse(f, 112, 132, 144);
}

function inkRecoilAt(f: number): number {
  return (
    periodicPulse(f, 138, 146, 164) -
    0.20 * periodicPulse(f, 156, 167, 184)
  );
}

function mantleState(f: number): MantleState {
  const t = wrapFrame(f);
  const phase = t / BASE * TAU;

  const anticipation = anticipationAt(t);
  const thrust = thrustAt(t);
  const recoil = recoilAt(t);
  const preparation = inkPreparationAt(t);
  const inkRecoil = inkRecoilAt(t);

  const sy =
    1 +
    0.016 * Math.sin(phase * 2 + 0.4) -
    0.105 * anticipation +
    0.085 * thrust -
    0.028 * recoil -
    0.050 * preparation +
    0.035 * inkRecoil;

  const sx =
    Math.pow(sy, -0.72) *
    (1 + 0.008 * Math.sin(phase - 0.3));

  return {
    x:
      2.8 * Math.sin(phase) -
      3.5 * inkRecoil,

    y:
      3.1 * Math.sin(phase * 2 + 0.8) +
      3.5 * anticipation -
      10.5 * thrust +
      2.1 * recoil,

    rotation:
      2.0 * Math.sin(phase - 0.45) +
      1.3 * anticipation -
      1.8 * thrust -
      2.0 * inkRecoil,

    scaleX: sx,
    scaleY: sy
  };
}

function mantlePoint(p: Vec, state: MantleState): Vec {
  // Mantle pivot is at (0, -28).
  const local = v(
    p.x * state.scaleX,
    (p.y + 28) * state.scaleY
  );

  const rotated = rotate(local, state.rotation);

  return v(
    rotated.x + state.x,
    rotated.y + state.y - 28
  );
}

// ============================================================
// ARM DEFORMATION
// ============================================================
//
// Every material point receives a different motion delay.
// Distal tips do not move simultaneously with the mantle.
//
// The same centerline drives:
//   - silhouette
//   - underside coloration
//   - suction-cup position
//   - suction-cup orientation
//   - small surface highlight
//
// Nothing is animated independently of its host arm.

function armCenter(
  arm: ArmSpec,
  u: number,
  f: number
): Vec {
  const t = wrapFrame(f);
  const phase = t / BASE * TAU;

  const base = spline(arm.centers, u);

  const root = arm.centers[0];
  const rootAnimated = mantlePoint(
    root,
    mantleState(t)
  );

  const rootDelta = sub(rootAnimated, root);

  const lag = 19 * u;
  const delayed = t - lag;

  const delayedState = mantleState(delayed);
  const distalState = mantleState(t - 24 * u);

  const s = smootherstep(u);

  const carrier = mixVec(
    rootDelta,
    v(
      distalState.x,
      distalState.y * 0.64
    ),
    s
  );

  const phaseLag = 3.0 * u;

  const wave =
    Math.sin(
      phase * 2 -
      phaseLag +
      arm.phase
    ) +
    0.24 * Math.sin(
      phase * 4 -
      4.6 * u +
      arm.phase * 0.55
    );

  const curl =
    Math.sin(
      phase * 2 -
      3.8 * u +
      arm.phase +
      1.1
    );

  const anticipation = anticipationAt(delayed);
  const thrust = thrustAt(delayed);
  const recoil = recoilAt(delayed);
  const inkRecoil = inkRecoilAt(delayed);

  const envelope = Math.pow(u, 1.48);

  const spread =
    envelope *
    (
      -5.2 * anticipation +
      5.8 * thrust -
      2.3 * recoil
    );

  const side = arm.side;

  const dx =
    side * spread +
    arm.amplitude *
      envelope *
      wave +
    2.1 * inkRecoil * envelope;

  const dy =
    envelope *
    (
      4.3 * curl +
      5.4 * anticipation -
      6.6 * thrust +
      2.8 * recoil
    ) +
    0.13 *
      delayedState.rotation *
      base.x *
      envelope;

  // A slight proximal compression prevents the arms
  // from looking like rigid appendages attached to
  // an independently deforming head.

  const rootBlend =
    (1 - smootherstep(u * 2.7)) * 0.32;

  const transformed = mantlePoint(
    base,
    mantleState(t)
  );

  const proximalCorrection = mul(
    sub(
      sub(transformed, base),
      rootDelta
    ),
    rootBlend
  );

  return add(
    add(
      add(base, carrier),
      proximalCorrection
    ),
    v(dx, dy)
  );
}

function armSample(
  arm: ArmSpec,
  u: number,
  f: number
): ArmSample {
  const q = clamp(u, 0, 1);
  const e = 0.0005;

  const a = armCenter(
    arm,
    Math.max(0, q - e),
    f
  );

  const b = armCenter(
    arm,
    Math.min(1, q + e),
    f
  );

  const direction = normalize(sub(b, a));

  const delayed = f - q * 19;

  const compression =
    1 +
    0.035 * anticipationAt(delayed) -
    0.025 * thrustAt(delayed);

  return {
    center: armCenter(arm, q, f),
    tangent: direction,
    normal: normal(direction),
    width: widthAt(arm.widths, q) * compression
  };
}

// ============================================================
// TAPERED CUBIC RIBBONS
// ============================================================
//
// The contour includes explicit cap anchors. This gives
// the tips real rounded volume instead of pointed cusps.
//
// Each anchor has independent incoming/outgoing distances.
// A small deliberate difference between these distances
// guarantees CubicAsymmetricVertex at the initial pose.

const ARM_SEGMENTS = 12;

function armContour(
  arm: ArmSpec,
  f: number,
  inset = false
): ArmPose {
  const start = inset ? 0.18 : 0;
  const end = inset ? 0.95 : 1;
  const side = arm.side;

  const sample = (u: number): ArmSample =>
    armSample(arm, u, f);

  const centerOfRibbon = (
    s: ArmSample
  ): Vec => {
    if (!inset) return s.center;

    return add(
      s.center,
      mul(s.normal, side * s.width * 0.30)
    );
  };

  const radiusOfRibbon = (
    s: ArmSample,
    u: number
  ): number => {
    if (!inset) return s.width;

    const entry = smoothstep(
      (u - start) / 0.14
    );

    const exit = smoothstep(
      (end - u) / 0.14
    );

    return s.width *
      lerp(0.20, 0.51, entry * exit);
  };

  const positions: Vec[] = [];

  const first = sample(start);
  const last = sample(end);

  // First side, root to tip.
  for (let i = 0; i <= ARM_SEGMENTS; i++) {
    const u = lerp(
      start,
      end,
      i / ARM_SEGMENTS
    );

    const s = sample(u);

    positions.push(
      add(
        centerOfRibbon(s),
        mul(
          s.normal,
          radiusOfRibbon(s, u)
        )
      )
    );
  }

  // Distal rounded cap.
  positions.push(
    add(
      centerOfRibbon(last),
      mul(
        last.tangent,
        radiusOfRibbon(last, end)
      )
    )
  );

  // Opposite side, tip to root.
  for (let i = ARM_SEGMENTS; i >= 0; i--) {
    const u = lerp(
      start,
      end,
      i / ARM_SEGMENTS
    );

    const s = sample(u);

    positions.push(
      sub(
        centerOfRibbon(s),
        mul(
          s.normal,
          radiusOfRibbon(s, u)
        )
      )
    );
  }

  // Proximal cap, concealed beneath the mantle.
  positions.push(
    sub(
      centerOfRibbon(first),
      mul(
        first.tangent,
        radiusOfRibbon(first, start) * 0.56
      )
    )
  );

  const count = positions.length;

  const poses = positions.map(
    (p, i): VertexPose => {
      const prev = positions[
        (i + count - 1) % count
      ];

      const next = positions[
        (i + 1) % count
      ];

      const direction = normalize(
        sub(next, prev)
      );

      const a = length(sub(p, prev));
      const b = length(sub(next, p));

      let incoming = a * 0.315;
      let outgoing = b * 0.325;

      // Preserve asymmetry after numeric rounding.
      if (
        Math.abs(incoming - outgoing) <
        0.002
      ) {
        outgoing = incoming + 0.004;
      }

      return {
        x: p.x,
        y: p.y,
        rotation: angle(direction),
        inDistance: incoming,
        outDistance: outgoing
      };
    }
  );

  return {
    points: poses,
    sample
  };
}

// ============================================================
// CHARACTER BUILDER
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

  // ==========================================================
  // CHARACTER PALETTE
  // ==========================================================
  //
  // Coral body with warm, almost porcelain highlights.
  // Cool plum shadows separate overlapping appendages.
  //
  // Deliberately avoids highly saturated red and black,
  // which would make the character visually aggressive.

  const C = {
    ink: dark ? "#513549" : "#59394D",
    inkSoft: "#A66B7B",

    crown: "#FFD2B2",
    crownLight: "#FFE7CB",

    coralLight: "#FFB49C",
    coral: "#F89A89",
    coralMid: "#EC827F",
    coralDeep: "#D96E78",

    plum: "#AF607B",
    plumDeep: "#925773",

    rearLight: "#EDAAA6",
    rearMid: "#D98795",
    rearDeep: "#AA607E",

    undersideLight: "#FFE0C5",
    underside: "#FFC6AB",
    undersideDeep: "#ECA099",

    cupRim: "#CE8190",
    cupOuter: "#FFE4CC",
    cupInner: "#C9848D",
    cupDeep: "#AD687F",
    cupGlint: "#FFF4DF",

    white: "#FFFDF7",
    reflected: "#F9BFD0",

    cheek: "#ED7181",
    cheekLight: "#FFD1C4",
    cheekDeep: "#DC7888",

    eyeDark: "#392C43",
    eyeMid: "#51405A",
    eyeLower: "#886780",
    eyeReflect: "#E6ADBD",

    mouth: "#58364E",
    mouthInterior: "#773C5C",
    tongue: "#F39CA6",
    tongueLight: "#FFD0CC",

    inkCloud: dark ? "#8D789F" : "#685675",
    inkCloudLight: dark ? "#B3A3C4" : "#93809F",
    inkCloudDeep: dark ? "#635475" : "#4A405F",
    inkCloudGlint: "#D4C3DB",

    shadow: dark ? "#100C20" : "#8D607E"
  };

  const W = {
    outline: 2.8,
    rearOutline: 2.45,
    face: 2.0,
    eyelid: 2.7,
    cup: 0.85,
    fine: 1.15,
    highlight: 2.25
  };

  const stroke = (
    color = C.ink,
    thickness = W.outline
  ): Stroke => ({
    color,
    thickness,
    cap: "round",
    join: "round"
  });

  // ==========================================================
  // SCENE HELPERS
  // ==========================================================

  const occupied = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id)
  ]);

  const groupIds = new Set<string>([
    "root",
    ...groups.map((g) => g.id)
  ]);

  const shapeMap = new Map<string, ShapeSpec>();

  const trackIds = new Set<string>();

  const id = (name: string): string =>
    `octopus-${name}`;

  function register(target: string): void {
    if (occupied.has(target)) {
      throw new Error(
        `Octopus: duplicate node ${target}`
      );
    }

    occupied.add(target);
  }

  function group(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    opacity = 1
  ): string {
    const target = id(name);

    register(target);

    if (!groupIds.has(parent)) {
      throw new Error(
        `Octopus: unknown parent ${parent}`
      );
    }

    groups.push({
      id: target,
      parent,
      x,
      y,
      rotation,
      scaleX,
      scaleY,
      opacity
    });

    groupIds.add(target);

    return target;
  }

  function addShape(s: ShapeSpec): string {
    register(s.id);

    if (
      s.parent &&
      !groupIds.has(s.parent)
    ) {
      throw new Error(
        `Octopus: unknown shape parent ${s.parent}`
      );
    }

    shapes.push(s);
    shapeMap.set(s.id, s);

    return s.id;
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return addShape({
      id: id(name),
      parent,
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill,
      ...extra
    });
  }

  function path(
    name: string,
    parent: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return addShape({
      id: id(name),
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: true,
      points: copyPoints(points),
      fill,
      ...extra
    });
  }

  function line(
    name: string,
    parent: string,
    points: Point[],
    color = C.ink,
    thickness = W.face,
    opacity = 1
  ): string {
    return addShape({
      id: id(name),
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: false,
      points: copyPoints(points),
      stroke: stroke(color, thickness),
      opacity
    });
  }

  // ==========================================================
  // TIMING AND TRACK GENERATION
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  const sourceFrame = (f: number): number =>
    f * BASE / duration;

  const frame = (f: number): number =>
    clamp(
      Math.round(f * duration / BASE),
      0,
      duration
    );

  function addTrack(
    target: string,
    property: Property,
    keyframes: Keyframe[]
  ): void {
    const label = `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Octopus: duplicate track ${label}`
      );
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Octopus: insufficient keyframes ${label}`
      );
    }

    trackIds.add(label);

    tracks.push({
      target,
      property,
      keyframes
    });
  }

  function tr(
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void {
    const result: Keyframe[] = [];

    for (const [f, value, easing] of keys) {
      const k: Keyframe = {
        frame: frame(f),
        value: round(value),
        easing: easing ?? EASE.smooth
      };

      const last = result[result.length - 1];

      if (last && last.frame === k.frame) {
        result[result.length - 1] = k;
      } else {
        result.push(k);
      }
    }

    addTrack(target, property, result);
  }

  // Spatial deformation is baked to dense linear keys.
  // Easing is already represented by the continuous
  // source functions, so applying ease-in-out between
  // every sample would introduce artificial micro-pauses.

  const geometryFrames: number[] = [];

  for (let f = 0; f < duration; f += 3) {
    geometryFrames.push(f);
  }

  geometryFrames.push(duration);

  const denseFrames: number[] = [];

  for (let f = 0; f <= duration; f++) {
    denseFrames.push(f);
  }

  function sampledTrack(
    target: string,
    property: Property,
    frames: number[],
    evaluate: (f: number) => number
  ): void {
    let first = 0;

    const keys = frames.map(
      (f, i): Keyframe => {
        let value = round(
          evaluate(sourceFrame(f))
        );

        if (i === 0) first = value;

        if (f === duration) value = first;

        return {
          frame: f,
          value,
          easing: EASE.linear
        };
      }
    );

    addTrack(target, property, keys);
  }

  function animateVertices(
    target: string,
    poses: VertexPose[][]
  ): void {
    const count = poses[0].length;

    for (let j = 0; j < count; j++) {
      let previousRotation =
        poses[0][j].rotation;

      for (let i = 1; i < poses.length; i++) {
        const p = poses[i][j];

        p.rotation = unwrap(
          p.rotation,
          previousRotation
        );

        previousRotation = p.rotation;
      }

      // A closed motion cycle must not accumulate
      // an additional full turn at the seam.
      poses[poses.length - 1][j] = {
        ...poses[0][j]
      };

      for (const property of VERTEX_PROPERTIES) {
        const values = poses.map(
          (p) => round(p[j][property])
        );

        if (
          values.every(
            (value) =>
              Math.abs(value - values[0]) < 1e-5
          )
        ) {
          continue;
        }

        addTrack(
          vertexTarget(target, j),
          property,
          geometryFrames.map(
            (f, i): Keyframe => ({
              frame: f,
              value: values[i],
              easing: EASE.linear
            })
          )
        );
      }
    }
  }

  // ==========================================================
  // SOFT AMBIENT SHADOW
  // ==========================================================

  const shadow = group("shadow", "root", 0, 101);

  oval(
    "shadow-ambient",
    shadow,
    0,
    0,
    184,
    24,
    gradient(
      0, 0,
      92, 0,
      [
        [0, alpha(C.shadow, 0.16)],
        [0.55, alpha(C.shadow, 0.09)],
        [1, alpha(C.shadow, 0)]
      ],
      "radial"
    )
  );

  oval(
    "shadow-core",
    shadow,
    0,
    -1,
    122,
    10,
    solid(C.shadow),
    { opacity: 0.105 }
  );

  sampledTrack(
    shadow,
    "scaleX",
    geometryFrames,
    (f) =>
      1 -
      0.10 * thrustAt(f) +
      0.045 * anticipationAt(f)
  );

  sampledTrack(
    shadow,
    "scaleY",
    geometryFrames,
    (f) => 1 - 0.08 * thrustAt(f)
  );

  sampledTrack(
    shadow,
    "opacity",
    geometryFrames,
    (f) => 0.92 - 0.26 * thrustAt(f)
  );

  // ==========================================================
  // CHARACTER HIERARCHY
  // ==========================================================

  const character = group("character");

  const rearArms = group(
    "rear-arms",
    character
  );

  const frontArms = group(
    "front-arms",
    character
  );

  const initialMantle = mantleState(0);

  const mantle = group(
    "mantle",
    character,
    initialMantle.x,
    initialMantle.y - 28,
    initialMantle.rotation,
    initialMantle.scaleX,
    initialMantle.scaleY
  );

  const face = group("face", mantle);

  const inkFx = group("ink-fx");

  // ==========================================================
  // EIGHT HAND-AUTHORED ARM CENTERLINES
  // ==========================================================
  //
  // The rear set reaches farther sideways and has
  // cooler, darker shading.
  //
  // The foreground set fans downward into distinct,
  // independently curled ends.
  //
  // Arms are intentionally not bilateral duplicates.

  const ARMS: ArmSpec[] = [
    {
      name: "rear-outer-L",
      rear: true,
      side: -1,
      phase: 0.10,
      amplitude: 5.7,

      centers: [
        v(-43, 7),
        v(-61, 21),
        v(-82, 29),
        v(-103, 23),
        v(-109, 9),
        v(-99, 1)
      ],

      widths: [
        13.2, 12.0, 10.2,
        7.9, 5.4, 3.9
      ],

      cups: [0.48, 0.63, 0.78]
    },

    {
      name: "rear-outer-R",
      rear: true,
      side: 1,
      phase: 0.82,
      amplitude: 5.5,

      centers: [
        v(43, 8),
        v(63, 24),
        v(84, 33),
        v(105, 27),
        v(110, 14),
        v(101, 7)
      ],

      widths: [
        13.0, 11.8, 10.0,
        7.6, 5.2, 3.7
      ],

      cups: [0.48, 0.64, 0.80]
    },

    {
      name: "rear-lower-L",
      rear: true,
      side: -1,
      phase: 1.37,
      amplitude: 4.4,

      centers: [
        v(-32, 18),
        v(-51, 38),
        v(-78, 52),
        v(-99, 51),
        v(-108, 41),
        v(-103, 32)
      ],

      widths: [
        12.5, 11.4, 9.6,
        7.3, 4.9, 3.4
      ],

      cups: [0.55, 0.70, 0.84]
    },

    {
      name: "rear-lower-R",
      rear: true,
      side: 1,
      phase: 2.05,
      amplitude: 4.6,

      centers: [
        v(32, 18),
        v(51, 41),
        v(76, 55),
        v(98, 55),
        v(107, 46),
        v(102, 37)
      ],

      widths: [
        12.4, 11.3, 9.3,
        7.0, 4.8, 3.4
      ],

      cups: [0.54, 0.69, 0.83]
    },

    {
      name: "front-outer-L",
      rear: false,
      side: -1,
      phase: 2.61,
      amplitude: 4.8,

      centers: [
        v(-35, 21),
        v(-48, 47),
        v(-67, 68),
        v(-87, 76),
        v(-99, 68),
        v(-97, 56)
      ],

      widths: [
        14.6, 13.3, 11.2,
        8.1, 5.7, 3.9
      ],

      cups: [
        0.34, 0.47, 0.60,
        0.73, 0.85
      ]
    },

    {
      name: "front-outer-R",
      rear: false,
      side: 1,
      phase: 3.26,
      amplitude: 5.1,

      centers: [
        v(35, 22),
        v(49, 49),
        v(68, 71),
        v(88, 80),
        v(99, 72),
        v(96, 60)
      ],

      widths: [
        14.3, 13.0, 10.8,
        8.0, 5.5, 3.8
      ],

      cups: [
        0.34, 0.48, 0.61,
        0.74, 0.86
      ]
    },

    {
      name: "front-inner-L",
      rear: false,
      side: -1,
      phase: 3.93,
      amplitude: 3.6,

      centers: [
        v(-15, 24),
        v(-19, 48),
        v(-30, 72),
        v(-47, 88),
        v(-64, 88),
        v(-70, 78)
      ],

      widths: [
        14.4, 13.0, 10.7,
        8.2, 5.7, 4.0
      ],

      cups: [
        0.31, 0.43, 0.56,
        0.69, 0.82
      ]
    },

    {
      name: "front-inner-R",
      rear: false,
      side: 1,
      phase: 4.68,
      amplitude: 3.8,

      centers: [
        v(14, 24),
        v(19, 49),
        v(31, 76),
        v(48, 93),
        v(65, 94),
        v(72, 84)
      ],

      widths: [
        14.2, 12.9, 10.6,
        8.1, 5.6, 3.9
      ],

      cups: [
        0.31, 0.44, 0.57,
        0.70, 0.83
      ]
    }
  ];

  // ==========================================================
  // ARM RENDERING
  // ==========================================================

  function buildArm(arm: ArmSpec): void {
    const parent =
      arm.rear ? rearArms : frontArms;

    const name = `arm-${arm.name}`;

    const armGroup = group(name, parent);

    const poses = geometryFrames.map(
      (f) =>
        armContour(
          arm,
          sourceFrame(f)
        ).points
    );

    const undersidePoses = geometryFrames.map(
      (f) =>
        armContour(
          arm,
          sourceFrame(f),
          true
        ).points
    );

    const armFill = arm.rear
      ? gradient(
          -22, 6,
          arm.side * 95, 87,
          [
            [0, C.rearLight],
            [0.42, C.rearMid],
            [1, C.rearDeep]
          ]
        )
      : gradient(
          -24, 9,
          arm.side * 88, 103,
          [
            [0, C.coralLight],
            [0.43, C.coral],
            [0.78, C.coralMid],
            [1, C.coralDeep]
          ]
        );

    const shell = path(
      `${name}-shell`,
      armGroup,
      poses[0].map(pointFromPose),
      armFill
    );

    animateVertices(shell, poses);

    const underside = path(
      `${name}-underside`,
      armGroup,
      undersidePoses[0].map(pointFromPose),
      gradient(
        0, 27,
        arm.side * 65, 99,
        [
          [0, C.undersideLight],
          [0.55, C.underside],
          [1, C.undersideDeep]
        ]
      ),
      {
        opacity: arm.rear ? 0.62 : 0.96
      }
    );

    animateVertices(
      underside,
      undersidePoses
    );

    // --------------------------------------------------------
    // Suction cups
    // --------------------------------------------------------
    //
    // Two-stage shading:
    //   pale raised rim
    //   darker recessed center
    //
    // The cups become progressively smaller toward the tip.
    // Their local transforms are evaluated from the same
    // deforming centerline used by the arm contour.

    for (
      let i = 0;
      i < arm.cups.length;
      i++
    ) {
      const u = arm.cups[i];
      const cupName = `${name}-cup-${i}`;

      const placement = (f: number) => {
        const s = armSample(arm, u, f);

        const center = add(
          s.center,
          mul(
            s.normal,
            arm.side * s.width * 0.30
          )
        );

        return {
          center,
          rotation: angle(s.tangent)
        };
      };

      const initial = placement(0);
      const s0 = armSample(arm, u, 0);

      const radius =
        clamp(s0.width * 0.37, 1.9, 4.2);

      const cup = group(
        cupName,
        armGroup,
        initial.center.x,
        initial.center.y,
        initial.rotation
      );

      oval(
        `${cupName}-occlusion`,
        cup,
        0.30,
        0.45,
        radius * 2.22,
        radius * 1.70,
        solid(C.cupDeep),
        {
          opacity: arm.rear ? 0.30 : 0.42
        }
      );

      oval(
        `${cupName}-rim`,
        cup,
        0,
        0,
        radius * 2.10,
        radius * 1.60,
        gradient(
          -radius * 0.5,
          -radius,
          radius * 0.6,
          radius,
          [
            [0, C.cupOuter],
            [0.60, C.undersideLight],
            [1, C.undersideDeep]
          ]
        ),
        {
          stroke: stroke(
            C.cupRim,
            arm.rear ? 0.65 : W.cup
          ),

          opacity: arm.rear ? 0.82 : 1
        }
      );

      oval(
        `${cupName}-well`,
        cup,
        0.12,
        0.12,
        radius * 1.06,
        radius * 0.76,
        gradient(
          0,
          -radius * 0.4,
          0,
          radius * 0.4,
          [
            [0, C.cupDeep],
            [1, C.cupInner]
          ]
        )
      );

      oval(
        `${cupName}-glint`,
        cup,
        -radius * 0.42,
        -radius * 0.40,
        radius * 0.62,
        radius * 0.25,
        solid(C.cupGlint),
        {
          rotation: -14,
          opacity: arm.rear ? 0.48 : 0.88
        }
      );

      sampledTrack(
        cup,
        "x",
        geometryFrames,
        (f) => placement(f).center.x
      );

      sampledTrack(
        cup,
        "y",
        geometryFrames,
        (f) => placement(f).center.y
      );

      sampledTrack(
        cup,
        "rotation",
        geometryFrames,
        (f) =>
          unwrap(
            placement(f).rotation,
            initial.rotation
          )
      );

      sampledTrack(
        cup,
        "scaleX",
        geometryFrames,
        (f) => {
          const delayed = f - u * 19;

          return (
            1 -
            0.035 * thrustAt(delayed) +
            0.025 * anticipationAt(delayed)
          );
        }
      );

      sampledTrack(
        cup,
        "scaleY",
        geometryFrames,
        (f) => {
          const phase =
            wrapFrame(f) / BASE * TAU;

          return (
            1 +
            0.075 * Math.sin(
              phase * 2 -
              u * 3 +
              arm.phase
            )
          );
        }
      );
    }

    // --------------------------------------------------------
    // Arm surface reflection
    // --------------------------------------------------------

    if (!arm.rear) {
      const u = 0.36;

      const highlightPose = (f: number) => {
        const s = armSample(arm, u, f);

        return {
          center: sub(
            s.center,
            mul(
              s.normal,
              arm.side * s.width * 0.45
            )
          ),

          rotation: angle(s.tangent)
        };
      };

      const h0 = highlightPose(0);

      const shine = oval(
        `${name}-shine`,
        armGroup,
        h0.center.x,
        h0.center.y,
        13,
        2.9,
        solid(C.crownLight),
        {
          rotation: h0.rotation,
          opacity: 0.46
        }
      );

      sampledTrack(
        shine,
        "x",
        geometryFrames,
        (f) => highlightPose(f).center.x
      );

      sampledTrack(
        shine,
        "y",
        geometryFrames,
        (f) => highlightPose(f).center.y
      );

      sampledTrack(
        shine,
        "rotation",
        geometryFrames,
        (f) =>
          unwrap(
            highlightPose(f).rotation,
            h0.rotation
          )
      );
    }

    // Draw the external outline last so the material
    // accents cannot soften or obscure the silhouette.

    const outline = addShape({
      id: id(`${name}-outline`),
      parent: armGroup,
      type: "polygon",
      x: 0,
      y: 0,
      closed: true,
      points: poses[0].map(pointFromPose),
      stroke: stroke(
        C.ink,
        arm.rear
          ? W.rearOutline
          : W.outline
      )
    });

    // Identical geometry and identical animation keys.
    animateVertices(outline, poses);
  }

  // Explicit painter order:
  // four rear arms, then four foreground arms, then head.

  for (const arm of ARMS) {
    if (arm.rear) buildArm(arm);
  }

  for (const arm of ARMS) {
    if (!arm.rear) buildArm(arm);
  }

  // ==========================================================
  // MANTLE SILHOUETTE
  // ==========================================================
  //
  // Local mantle origin: world (0, -28).
  //
  // Large, rounded upper cranium.
  // Slightly broader lower cheeks.
  // Narrower lower opening concealing the arm roots.
  //
  // Asymmetry is hand-authored rather than introduced
  // by random perturbation.

  const head = anchors([
    [-7, -65,   1, 28, 29],
    [38, -52,  34, 17, 19],
    [62, -19,  75, 18, 19],
    [65,  13, 104, 15, 16],
    [51,  39, 142, 15, 14],
    [25,  54, 166, 13, 15],
    [-4,  58, 182, 15, 16],
    [-34, 51, 207, 14, 13],
    [-58, 32, 233, 13, 15],
    [-67,  4, 266, 15, 18],
    [-62,-27, 294, 17, 18],
    [-40,-53, 326, 17, 18]
  ]);

  path(
    "mantle-shell",
    mantle,
    head,
    gradient(
      -36, -59,
      32, 62,
      [
        [0, C.crown],
        [0.22, C.coralLight],
        [0.51, C.coral],
        [0.80, C.coralMid],
        [1, C.coralDeep]
      ]
    )
  );

  // ==========================================================
  // MANTLE VOLUME AND MATERIAL
  // ==========================================================

  // Broad translucent crown light.
  path(
    "mantle-crown-glow",
    mantle,
    anchors([
      [-43,-35, 306, 10, 11],
      [-18,-54, 349, 12, 15],
      [16, -53,  28, 13, 12],
      [34, -40,  81,  8, 10],
      [20, -28, 164,  9, 11],
      [-9, -31, 185, 12, 13],
      [-33,-22, 228, 10,  8]
    ]),
    gradient(
      -25, -54,
      6, -16,
      [
        [0, alpha(C.crownLight, 0.65)],
        [0.48, alpha(C.crownLight, 0.24)],
        [1, alpha(C.crownLight, 0)]
      ]
    )
  );

  // Warm lower facial volume. Not a separate mask.
  oval(
    "mantle-face-bounce",
    mantle,
    -3,
    24,
    111,
    58,
    gradient(
      -11, 5,
      15, 49,
      [
        [0, alpha(C.undersideLight, 0.12)],
        [0.56, alpha(C.undersideLight, 0.32)],
        [1, alpha(C.undersideLight, 0.05)]
      ]
    ),
    {
      opacity: 0.78
    }
  );

  // Lower mantle fold with continuous cubic geometry.
  path(
    "mantle-lower-fold",
    mantle,
    anchors([
      [-52, 29,  44, 11, 12],
      [-29, 43,  20, 12, 13],
      [0,   46,  -2, 12, 13],
      [30,  42, -21, 13, 12],
      [54,  26,  74,  7,  8],
      [42,  44, 140, 10, 12],
      [17,  53, 173, 11, 11],
      [-15, 53, 187, 13, 12],
      [-41, 43, 222, 11,  8]
    ]),
    gradient(
      0, 28,
      0, 56,
      [
        [0, alpha(C.plum, 0)],
        [0.55, alpha(C.plum, 0.15)],
        [1, alpha(C.plum, 0.36)]
      ]
    )
  );

  // Cool reflected light along the shaded side.
  path(
    "mantle-rim-reflection",
    mantle,
    anchors([
      [51,-13,  75, 10, 11],
      [57,  8,  98, 10, 12],
      [48, 29, 132, 11, 11],
      [28, 42, 166, 10,  9],
      [41, 25, 304,  9, 11],
      [49,  5, 279,  9,  9]
    ]),
    gradient(
      38, -15,
      58, 39,
      [
        [0, alpha(C.reflected, 0)],
        [0.48, alpha(C.reflected, 0.37)],
        [1, alpha(C.reflected, 0.12)]
      ]
    )
  );

  // Small, crisp material reflections.
  line(
    "mantle-main-glint",
    mantle,
    [
      smooth(-43, -30, -68, 5.5),
      smooth(-34, -43, -39, 7.0),
      smooth(-19, -49, -10, 6.3)
    ],
    C.white,
    4.2,
    0.76
  );

  line(
    "mantle-secondary-glint",
    mantle,
    [
      smooth(-12, -50, 0, 2.4),
      smooth(-5, -49, 12, 2.4)
    ],
    C.white,
    W.highlight,
    0.66
  );

  // Sparse chromatophore-like freckles.
  // These create a subtle species-specific surface detail.

  const freckles: Array<
    [number, number, number, number, number]
  > = [
    [-51, -9, 3.8, 3.0, 0.22],
    [-47,-16, 2.6, 2.2, 0.20],
    [-42, -9, 2.2, 1.8, 0.16],
    [46, -12, 3.4, 2.8, 0.20],
    [51,  -4, 2.6, 2.1, 0.24],
    [43,  -3, 1.9, 1.8, 0.16]
  ];

  freckles.forEach(
    ([x, y, w, h, opacity], i) => {
      oval(
        `mantle-freckle-${i}`,
        mantle,
        x,
        y,
        w,
        h,
        solid(C.plum),
        { opacity }
      );
    }
  );

  // Single common external outline.
  addShape({
    id: id("mantle-outline"),
    parent: mantle,
    type: "polygon",
    x: 0,
    y: 0,
    points: copyPoints(head),
    closed: true,
    stroke: stroke()
  });

  // ==========================================================
  // CHEEKS
  // ==========================================================

  const cheeks: string[] = [];

  for (const side of [-1, 1] as const) {
    const suffix = side < 0 ? "L" : "R";

    const cheek = group(
      `cheek-${suffix}`,
      face,
      side * 39,
      28,
      side * -9
    );

    cheeks.push(cheek);

    oval(
      `cheek-${suffix}-halo`,
      cheek,
      0,
      0,
      25,
      15,
      gradient(
        0, 0,
        12.5, 0,
        [
          [0, alpha(C.cheek, 0.48)],
          [0.56, alpha(C.cheek, 0.34)],
          [1, alpha(C.cheek, 0)]
        ],
        "radial"
      )
    );

    oval(
      `cheek-${suffix}-core`,
      cheek,
      0,
      0,
      18.2,
      8.7,
      solid(C.cheek),
      {
        opacity: 0.40
      }
    );

    oval(
      `cheek-${suffix}-glint`,
      cheek,
      -3.1,
      -2.2,
      6.7,
      2.7,
      solid(C.cheekLight),
      {
        opacity: 0.66,
        rotation: -11
      }
    );

    for (let i = 0; i < 3; i++) {
      const x = -4.2 + i * 4.2;

      line(
        `cheek-${suffix}-mark-${i}`,
        cheek,
        [
          smooth(x - 0.8, 1.4, -56, 0.5),
          smooth(x + 0.7, -1.0, -56, 0.5)
        ],
        C.cheekDeep,
        1.0,
        0.58
      );
    }
  }

  // ==========================================================
  // EXPRESSIVE EYES
  // ==========================================================
  //
  // Open and closed representations share the same pivot.
  // The open eye compresses vertically during a blink,
  // then hands off to the curved closed eyelid.
  //
  // Catchlights are explicitly faded before closure.

  type EyeRig = {
    open: string;
    closed: string;
    gaze: string;
    highlights: string;
    brow: string;
  };

  const eyes: EyeRig[] = [];

  for (const side of [-1, 1] as const) {
    const suffix = side < 0 ? "L" : "R";

    const x = side * 23.5;
    const y = 9;

    const socket = group(
      `eye-socket-${suffix}`,
      face,
      x,
      y,
      side * 3
    );

    const brow = group(
      `brow-${suffix}`,
      socket,
      0,
      -22
    );

    line(
      `brow-${suffix}-line`,
      brow,
      [
        smooth(-6.1, 1.6, -25, 2.0),
        smooth(0, -0.8, 0, 2.4),
        smooth(6.0, 1.1, 22, 1.9)
      ],
      C.inkSoft,
      2.1,
      0.82
    );

    const open = group(
      `eye-open-${suffix}`,
      socket
    );

    oval(
      `eye-${suffix}-socket-shadow`,
      open,
      0,
      0.9,
      21.5,
      29.0,
      solid(C.plum),
      {
        opacity: 0.19
      }
    );

    oval(
      `eye-${suffix}-outer`,
      open,
      0,
      0,
      19.1,
      27.2,
      gradient(
        -5, -13,
        4, 13,
        [
          [0, C.eyeDark],
          [0.62, C.eyeMid],
          [1, C.eyeLower]
        ]
      ),
      {
        stroke: stroke(C.ink, 1.55)
      }
    );

    const gaze = group(
      `eye-gaze-${suffix}`,
      open
    );

    oval(
      `eye-${suffix}-pupil`,
      gaze,
      0,
      -0.8,
      13.4,
      21.7,
      solid(C.eyeDark)
    );

    oval(
      `eye-${suffix}-lower-reflection`,
      gaze,
      0.8,
      7.7,
      10.1,
      5.2,
      gradient(
        0, -3,
        0, 3,
        [
          [0, alpha(C.eyeReflect, 0)],
          [1, alpha(C.eyeReflect, 0.56)]
        ]
      ),
      {
        rotation: -5
      }
    );

    const highlights = group(
      `eye-highlights-${suffix}`,
      gaze
    );

    oval(
      `eye-${suffix}-shine-main`,
      highlights,
      -3.2,
      -6.1,
      6.2,
      8.1,
      solid(C.white),
      {
        rotation: 23
      }
    );

    oval(
      `eye-${suffix}-shine-small`,
      highlights,
      3.9,
      2.7,
      3.0,
      3.1,
      solid(C.white),
      {
        opacity: 0.91
      }
    );

    oval(
      `eye-${suffix}-shine-rim`,
      highlights,
      -4.8,
      7.6,
      2.3,
      1.5,
      solid(C.eyeReflect),
      {
        rotation: 36,
        opacity: 0.61
      }
    );

    const closed = group(
      `eye-closed-${suffix}`,
      socket,
      0,
      2.1,
      0,
      1,
      1,
      0
    );

    line(
      `eye-${suffix}-closed-lid`,
      closed,
      [
        tangent(-8.0, -1.0,  31, 0, 3.0),
        smooth(0, 2.4, 0, 3.2),
        tangent(8.0, -1.0, -31, 3.0, 0)
      ],
      C.ink,
      W.eyelid
    );

    eyes.push({
      open,
      closed,
      gaze,
      highlights,
      brow
    });
  }

  // ==========================================================
  // MOUTH
  // ==========================================================
  //
  // Resting smile, anticipatory contraction, then a
  // small rounded ink nozzle expression.
  //
  // The mouth does not move independently of the face.

  const mouth = group(
    "mouth",
    face,
    -0.8,
    31.5
  );

  const smile = group("smile", mouth);

  path(
    "smile-interior",
    smile,
    anchors([
      [-10,-1,   5, 3.0, 3.5],
      [0,   1,   0, 3.7, 3.6],
      [10, -1,  82, 2.0, 3.0],
      [6.5, 6, 143, 3.0, 3.2],
      [0, 8.4, 180, 3.1, 3.0],
      [-7,  5, 225, 3.0, 2.8]
    ]),
    solid(C.mouth),
    {
      stroke: stroke(C.ink, 1.45)
    }
  );

  path(
    "smile-tongue",
    smile,
    anchors([
      [-5, 5.0, -25, 1.4, 1.9],
      [0, 3.9, 0, 2.1, 2.0],
      [5, 5.1, 130, 1.5, 1.5],
      [0, 7.4, 180, 2.1, 2.0]
    ]),
    gradient(
      0, 3.7,
      0, 7.4,
      [
        [0, C.tongueLight],
        [1, C.tongue]
      ]
    )
  );

  const nozzle = group(
    "ink-mouth",
    mouth,
    0,
    2.0,
    0,
    0.78,
    0.78,
    0
  );

  oval(
    "ink-mouth-rim",
    nozzle,
    0,
    0,
    15.1,
    13.8,
    gradient(
      -4, -6,
      4, 6,
      [
        [0, C.coralDeep],
        [0.48, C.underside],
        [1, C.coralMid]
      ]
    ),
    {
      stroke: stroke(C.ink, 1.45)
    }
  );

  oval(
    "ink-mouth-opening",
    nozzle,
    0.1,
    -0.1,
    9.7,
    8.4,
    gradient(
      0, -4,
      0, 4,
      [
        [0, C.mouth],
        [1, C.mouthInterior]
      ]
    )
  );

  oval(
    "ink-mouth-reflection",
    nozzle,
    -2.3,
    4.7,
    5.7,
    1.5,
    solid(C.crownLight),
    {
      rotation: 10,
      opacity: 0.72
    }
  );

  // ==========================================================
  // MAIN MANTLE MOTION
  // ==========================================================

  sampledTrack(
    mantle,
    "x",
    geometryFrames,
    (f) => mantleState(f).x
  );

  sampledTrack(
    mantle,
    "y",
    geometryFrames,
    (f) => mantleState(f).y - 28
  );

  sampledTrack(
    mantle,
    "rotation",
    geometryFrames,
    (f) => mantleState(f).rotation
  );

  sampledTrack(
    mantle,
    "scaleX",
    geometryFrames,
    (f) => mantleState(f).scaleX
  );

  sampledTrack(
    mantle,
    "scaleY",
    geometryFrames,
    (f) => mantleState(f).scaleY
  );

  // ==========================================================
  // IRREGULAR BLINKS
  // ==========================================================

  const BLINKS = [
    {
      start: 24,
      prepare: 27,
      narrow: 29,
      closed: 31,
      release: 33,
      reopen: 37,
      end: 40
    },
    {
      start: 128,
      prepare: 131,
      narrow: 134,
      closed: 136,
      release: 143,
      reopen: 150,
      end: 154
    },
    {
      start: 242,
      prepare: 244,
      narrow: 246,
      closed: 248,
      release: 250,
      reopen: 254,
      end: 258
    }
  ];

  function blinkAperture(f: number): number {
    let aperture = 1;

    for (const b of BLINKS) {
      if (f <= b.start || f >= b.end) {
        continue;
      }

      let value: number;

      if (f < b.prepare) {
        value = lerp(
          1,
          0.91,
          smoothstep(
            (f - b.start) /
            (b.prepare - b.start)
          )
        );
      } else if (f < b.narrow) {
        value = lerp(
          0.91,
          0.53,
          smoothstep(
            (f - b.prepare) /
            (b.narrow - b.prepare)
          )
        );
      } else if (f < b.closed) {
        const q =
          (f - b.narrow) /
          (b.closed - b.narrow);

        value = lerp(
          0.53,
          0.045,
          q * q
        );
      } else if (f <= b.release) {
        value = 0.045;
      } else if (f < b.reopen) {
        const q =
          (f - b.release) /
          (b.reopen - b.release);

        value = lerp(
          0.045,
          0.86,
          1 - Math.pow(1 - q, 2.4)
        );
      } else {
        value = lerp(
          0.86,
          1,
          smoothstep(
            (f - b.reopen) /
            (b.end - b.reopen)
          )
        );
      }

      aperture = Math.min(aperture, value);
    }

    return aperture;
  }

  for (const eye of eyes) {
    sampledTrack(
      eye.open,
      "scaleY",
      denseFrames,
      (f) => blinkAperture(f)
    );

    sampledTrack(
      eye.open,
      "scaleX",
      denseFrames,
      (f) =>
        1 +
        0.04 * (1 - blinkAperture(f))
    );

    sampledTrack(
      eye.open,
      "y",
      denseFrames,
      (f) =>
        2.1 * (1 - blinkAperture(f))
    );

    sampledTrack(
      eye.open,
      "opacity",
      denseFrames,
      (f) =>
        smoothstep(
          (blinkAperture(f) - 0.06) / 0.22
        )
    );

    sampledTrack(
      eye.closed,
      "opacity",
      denseFrames,
      (f) =>
        1 - smoothstep(
          (blinkAperture(f) - 0.06) / 0.22
        )
    );

    sampledTrack(
      eye.highlights,
      "opacity",
      denseFrames,
      (f) =>
        smoothstep(
          (blinkAperture(f) - 0.25) / 0.55
        )
    );

    sampledTrack(
      eye.brow,
      "y",
      denseFrames,
      (f) =>
        -22 +
        1.7 * (1 - blinkAperture(f)) -
        2.4 * inkPreparationAt(f)
    );

    sampledTrack(
      eye.brow,
      "rotation",
      geometryFrames,
      (f) =>
        -5.0 * inkPreparationAt(f) +
        2.0 * inkRecoilAt(f)
    );

    // The eyes briefly look toward the ink puff,
    // then return independently of the mantle sway.

    tr(
      eye.gaze,
      "x",
      [
        [0, 0, EASE.hold],
        [101, 0, EASE.anticipate],
        [116, 1.15, EASE.smooth],
        [130, 1.45, EASE.hold],
        [151, 1.45, EASE.settle],
        [171, 0.65, EASE.smooth],
        [194, 0, EASE.hold],
        [288, 0]
      ]
    );

    tr(
      eye.gaze,
      "y",
      [
        [0, 0, EASE.hold],
        [102, 0, EASE.smooth],
        [119, 0.75, EASE.hold],
        [153, 0.75, EASE.settle],
        [186, 0, EASE.hold],
        [288, 0]
      ]
    );
  }

  // ==========================================================
  // FACIAL SECONDARY MOTION
  // ==========================================================

  for (const cheek of cheeks) {
    sampledTrack(
      cheek,
      "scaleX",
      geometryFrames,
      (f) =>
        1 +
        0.12 * inkPreparationAt(f) +
        0.035 * anticipationAt(f)
    );

    sampledTrack(
      cheek,
      "scaleY",
      geometryFrames,
      (f) =>
        1 +
        0.15 * inkPreparationAt(f) -
        0.025 * thrustAt(f)
    );
  }

  tr(
    smile,
    "opacity",
    [
      [0, 1, EASE.hold],
      [112, 1, EASE.anticipate],
      [131, 0, EASE.hold],
      [157, 0, EASE.settle],
      [177, 1, EASE.hold],
      [288, 1]
    ]
  );

  tr(
    smile,
    "scaleX",
    [
      [0, 1, EASE.hold],
      [112, 1, EASE.anticipate],
      [130, 0.40, EASE.hold],
      [157, 0.40, EASE.release],
      [175, 1.09, EASE.settle],
      [189, 1, EASE.hold],
      [288, 1]
    ]
  );

  tr(
    nozzle,
    "opacity",
    [
      [0, 0, EASE.hold],
      [113, 0, EASE.smooth],
      [130, 1, EASE.hold],
      [155, 1, EASE.settle],
      [174, 0, EASE.hold],
      [288, 0]
    ]
  );

  tr(
    nozzle,
    "scaleX",
    [
      [0, 0.78, EASE.hold],
      [115, 0.78, EASE.anticipate],
      [134, 0.65, EASE.release],
      [141, 1.34, EASE.settle],
      [150, 0.89, EASE.smooth],
      [169, 0.78, EASE.hold],
      [288, 0.78]
    ]
  );

  tr(
    nozzle,
    "scaleY",
    [
      [0, 0.78, EASE.hold],
      [115, 0.78, EASE.anticipate],
      [134, 1.12, EASE.release],
      [141, 0.88, EASE.settle],
      [155, 0.96, EASE.smooth],
      [169, 0.78, EASE.hold],
      [288, 0.78]
    ]
  );

  // ==========================================================
  // INK RELEASE
  // ==========================================================
  //
  // A single compact event, not a persistent cloud.
  //
  // The jet begins at the transformed mouth position
  // and detaches into root-space particles.
  //
  // Effect direction is toward the lower right so the
  // eyes and rounded crown remain unobstructed.

  const RELEASE = 140;
  const CLOUD_END = 192;

  function mouthWorld(f: number): Vec {
    return mantlePoint(
      v(-0.8, -28 + 31.5 + 2.0),
      mantleState(f)
    );
  }

  const releaseOrigin = mouthWorld(RELEASE);

  const jet = group(
    "ink-jet",
    inkFx,
    mouthWorld(0).x,
    mouthWorld(0).y,
    26,
    0.05,
    0.05,
    0
  );

  path(
    "ink-jet-body",
    jet,
    anchors([
      [0,-2.0,  -9, 0.8, 4.4],
      [9,-3.2,   7, 3.4, 3.5],
      [20,-1.9, 58, 3.0, 2.8],
      [22, 3.0,133, 2.3, 3.2],
      [13, 3.7,183, 3.7, 3.8],
      [0,  1.8,260, 2.3, 0.7]
    ]),
    gradient(
      0, 0,
      22, 0,
      [
        [0, alpha(C.inkCloudDeep, 0.76)],
        [0.48, C.inkCloud],
        [1, alpha(C.inkCloudLight, 0.78)]
      ]
    )
  );

  sampledTrack(
    jet,
    "x",
    denseFrames,
    (f) => mouthWorld(f).x
  );

  sampledTrack(
    jet,
    "y",
    denseFrames,
    (f) => mouthWorld(f).y
  );

  tr(
    jet,
    "opacity",
    [
      [0, 0, EASE.hold],
      [137, 0, EASE.release],
      [141, 0.92, EASE.smooth],
      [145, 0.66, EASE.settle],
      [151, 0, EASE.hold],
      [288, 0]
    ]
  );

  tr(
    jet,
    "scaleX",
    [
      [0, 0.05, EASE.hold],
      [137, 0.05, EASE.release],
      [144, 1.25, EASE.settle],
      [150, 0.40, EASE.smooth],
      [154, 0.05, EASE.hold],
      [288, 0.05]
    ]
  );

  tr(
    jet,
    "scaleY",
    [
      [0, 0.05, EASE.hold],
      [137, 0.05, EASE.release],
      [141, 1, EASE.settle],
      [151, 0.15, EASE.smooth],
      [154, 0.05, EASE.hold],
      [288, 0.05]
    ]
  );

  // ==========================================================
  // ORGANIC INK CLOUD
  // ==========================================================
  //
  // One continuous scalloped cubic contour.
  // The silhouette is closer to a fluid plume than a
  // collection of disconnected opaque circles.

  const cloud = group(
    "ink-cloud",
    inkFx,
    releaseOrigin.x + 14,
    releaseOrigin.y + 5,
    -8,
    0.08,
    0.08,
    0
  );

  const cloudPoints = anchors([
    [-20,-5,  281, 5.0, 5.0],
    [-11,-14,  18, 5.1, 4.5],
    [-3,-17,   12, 4.4, 4.6],
    [9,-20,    24, 5.5, 5.8],
    [22,-12,   79, 6.1, 5.8],
    [31,-3,    91, 4.7, 5.0],
    [26, 10,  147, 5.6, 5.4],
    [13, 18,  184, 5.3, 5.7],
    [1,  14,  187, 4.4, 4.3],
    [-11,17,  218, 5.0, 4.7],
    [-21, 8,  266, 4.7, 4.8]
  ]);

  path(
    "ink-cloud-body",
    cloud,
    cloudPoints,
    gradient(
      -18, -17,
      26, 18,
      [
        [0, C.inkCloudLight],
        [0.36, C.inkCloud],
        [1, C.inkCloudDeep]
      ]
    ),
    {
      stroke: stroke(
        C.inkCloudDeep,
        1.45
      )
    }
  );

  path(
    "ink-cloud-inner-current",
    cloud,
    anchors([
      [-13,-5,  -60, 3.6, 4.0],
      [-2,-12,    0, 4.4, 4.6],
      [12,-9,    44, 3.8, 4.0],
      [17, 0,   103, 3.4, 3.2],
      [7,  5,   184, 4.0, 4.0],
      [-6, 2,   205, 4.3, 3.9]
    ]),
    gradient(
      -11, -11,
      13, 8,
      [
        [0, alpha(C.inkCloudGlint, 0.34)],
        [0.55, alpha(C.inkCloudGlint, 0.12)],
        [1, alpha(C.inkCloudGlint, 0)]
      ]
    )
  );

  line(
    "ink-cloud-highlight",
    cloud,
    [
      smooth(-12, -7, -37, 3.1),
      smooth(-5, -11, -10, 3.0),
      smooth(3, -10, 16, 2.5)
    ],
    C.inkCloudGlint,
    1.8,
    0.33
  );

  tr(
    cloud,
    "opacity",
    [
      [0, 0, EASE.hold],
      [140, 0, EASE.release],
      [147, 0.88, EASE.smooth],
      [158, 0.68, EASE.drift],
      [176, 0.27, EASE.smooth],
      [CLOUD_END, 0, EASE.hold],
      [288, 0]
    ]
  );

  tr(
    cloud,
    "x",
    [
      [0, releaseOrigin.x + 14, EASE.hold],
      [140, releaseOrigin.x + 14, EASE.release],
      [150, releaseOrigin.x + 30, EASE.drift],
      [167, releaseOrigin.x + 49, EASE.drift],
      [CLOUD_END, releaseOrigin.x + 71, EASE.hold],
      [193, releaseOrigin.x + 14, EASE.hold],
      [288, releaseOrigin.x + 14]
    ]
  );

  tr(
    cloud,
    "y",
    [
      [0, releaseOrigin.y + 5, EASE.hold],
      [140, releaseOrigin.y + 5, EASE.release],
      [150, releaseOrigin.y + 12, EASE.drift],
      [170, releaseOrigin.y + 20, EASE.drift],
      [CLOUD_END, releaseOrigin.y + 25, EASE.hold],
      [193, releaseOrigin.y + 5, EASE.hold],
      [288, releaseOrigin.y + 5]
    ]
  );

  tr(
    cloud,
    "scaleX",
    [
      [0, 0.08, EASE.hold],
      [140, 0.08, EASE.release],
      [149, 0.72, EASE.settle],
      [164, 0.92, EASE.drift],
      [CLOUD_END, 1.12, EASE.hold],
      [193, 0.08, EASE.hold],
      [288, 0.08]
    ]
  );

  tr(
    cloud,
    "scaleY",
    [
      [0, 0.08, EASE.hold],
      [140, 0.08, EASE.release],
      [149, 0.61, EASE.settle],
      [164, 0.86, EASE.drift],
      [CLOUD_END, 1.04, EASE.hold],
      [193, 0.08, EASE.hold],
      [288, 0.08]
    ]
  );

  tr(
    cloud,
    "rotation",
    [
      [0, -8, EASE.hold],
      [140, -8, EASE.release],
      [151, 5, EASE.drift],
      [173, 13, EASE.drift],
      [CLOUD_END, 22, EASE.hold],
      [193, -8, EASE.hold],
      [288, -8]
    ]
  );

  // ==========================================================
  // SATELLITE INK DROPLETS
  // ==========================================================

  const droplets = [
    {
      delay: 0,
      x: 10,
      y: 3,
      dx: 60,
      dy: -7,
      size: 8.0,
      life: 34,
      rotation: 22
    },
    {
      delay: 3,
      x: 13,
      y: 6,
      dx: 71,
      dy: 12,
      size: 5.8,
      life: 39,
      rotation: -14
    },
    {
      delay: 6,
      x: 16,
      y: 8,
      dx: 54,
      dy: 28,
      size: 6.5,
      life: 34,
      rotation: 41
    },
    {
      delay: 9,
      x: 18,
      y: 4,
      dx: 81,
      dy: 2,
      size: 3.8,
      life: 35,
      rotation: 0
    },
    {
      delay: 11,
      x: 13,
      y: 8,
      dx: 44,
      dy: 33,
      size: 3.5,
      life: 31,
      rotation: 56
    }
  ];

  droplets.forEach((d, i) => {
    const start = RELEASE + d.delay;
    const end = start + d.life;

    const ox = releaseOrigin.x + d.x;
    const oy = releaseOrigin.y + d.y;

    const drop = group(
      `ink-drop-${i}`,
      inkFx,
      ox,
      oy,
      d.rotation,
      0.12,
      0.12,
      0
    );

    oval(
      `ink-drop-${i}-body`,
      drop,
      0,
      0,
      d.size,
      d.size * 0.78,
      gradient(
        -d.size * 0.4,
        -d.size * 0.4,
        d.size * 0.4,
        d.size * 0.4,
        [
          [0, C.inkCloudLight],
          [1, C.inkCloud]
        ]
      )
    );

    oval(
      `ink-drop-${i}-shine`,
      drop,
      -d.size * 0.19,
      -d.size * 0.17,
      d.size * 0.25,
      d.size * 0.15,
      solid(C.inkCloudGlint),
      {
        opacity: 0.38
      }
    );

    tr(
      drop,
      "opacity",
      [
        [0, 0, EASE.hold],
        [start, 0, EASE.release],
        [start + 4, 0.78, EASE.smooth],
        [start + 12, 0.63, EASE.drift],
        [end, 0, EASE.hold],
        [288, 0]
      ]
    );

    tr(
      drop,
      "x",
      [
        [0, ox, EASE.hold],
        [start, ox, EASE.release],
        [start + 12, ox + d.dx * 0.58, EASE.drift],
        [end, ox + d.dx, EASE.hold],
        [end + 1, ox, EASE.hold],
        [288, ox]
      ]
    );

    tr(
      drop,
      "y",
      [
        [0, oy, EASE.hold],
        [start, oy, EASE.release],
        [start + 12, oy + d.dy * 0.48, EASE.drift],
        [end, oy + d.dy, EASE.hold],
        [end + 1, oy, EASE.hold],
        [288, oy]
      ]
    );

    for (const property of [
      "scaleX",
      "scaleY"
    ] as const) {
      tr(
        drop,
        property,
        [
          [0, 0.12, EASE.hold],
          [start, 0.12, EASE.release],
          [start + 5, 1, EASE.settle],
          [start + 15, 1.12, EASE.drift],
          [end, 0.68, EASE.hold],
          [end + 1, 0.12, EASE.hold],
          [288, 0.12]
        ]
      );
    }

    tr(
      drop,
      "rotation",
      [
        [0, d.rotation, EASE.hold],
        [start, d.rotation, EASE.release],
        [end, d.rotation + 65, EASE.hold],
        [end + 1, d.rotation, EASE.hold],
        [288, d.rotation]
      ]
    );
  });

  // ==========================================================
  // VALIDATION
  // ==========================================================
  //
  // Structural checks catch invalid generated specifications.
  // They are not a substitute for actual runtime rendering.

  if (ARMS.length !== 8) {
    throw new Error(
      "Octopus: exactly eight arms required"
    );
  }

  if (
    ARMS.filter((a) => a.rear).length !== 4
  ) {
    throw new Error(
      "Octopus: invalid rear/front arm distribution"
    );
  }

  const vertexProperties =
    new Set<string>(VERTEX_PROPERTIES);

  const trackMap =
    new Map<string, TrackSpec>();

  for (const t of tracks) {
    const label = `${t.target}.${t.property}`;

    if (trackMap.has(label)) {
      throw new Error(
        `Octopus: duplicate track ${label}`
      );
    }

    trackMap.set(label, t);

    if (t.target.includes("#p")) {
      const m = t.target.match(
        /^(.*)#p(\d+)_(\d+)$/
      );

      if (!m) {
        throw new Error(
          `Octopus: invalid vertex target ${t.target}`
        );
      }

      if (Number(m[2]) !== 0) {
        throw new Error(
          `Octopus: unexpected subpath ${label}`
        );
      }

      const point =
        shapeMap.get(m[1])
          ?.points?.[Number(m[3])];

      if (!point?.cubic) {
        throw new Error(
          `Octopus: missing cubic vertex ${label}`
        );
      }

      if (!vertexProperties.has(t.property)) {
        throw new Error(
          `Octopus: invalid vertex property ${label}`
        );
      }

      if (point.cubic.inRotation !== undefined) {
        throw new Error(
          `Octopus: detached animated vertex ${label}`
        );
      }

      const incoming =
        point.cubic.inDistance ??
        point.cubic.distance ??
        0;

      const outgoing =
        point.cubic.outDistance ??
        point.cubic.distance ??
        0;

      if (
        incoming === outgoing &&
        (
          t.property === "inDistance" ||
          t.property === "outDistance"
        )
      ) {
        throw new Error(
          `Octopus: mirrored handle track ${label}`
        );
      }
    } else if (
      !groupIds.has(t.target) &&
      !shapeMap.has(t.target)
    ) {
      throw new Error(
        `Octopus: missing target ${label}`
      );
    }

    const keys = t.keyframes;

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Octopus: incomplete loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||
      Math.abs(first.value - last.value) > 1e-5
    ) {
      throw new Error(
        `Octopus: loop seam mismatch ${label}`
      );
    }

    let previous = -1;

    for (const k of keys) {
      if (
        !Number.isInteger(k.frame) ||
        k.frame <= previous ||
        k.frame < 0 ||
        k.frame > duration
      ) {
        throw new Error(
          `Octopus: invalid frame order ${label}`
        );
      }

      previous = k.frame;

      const value = k.value;

      if (
        value === undefined ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Octopus: invalid numeric key ${label}`
        );
      }

      if (
        (
          t.property === "scaleX" ||
          t.property === "scaleY"
        ) &&
        value <= 0
      ) {
        throw new Error(
          `Octopus: non-positive scale ${label}`
        );
      }

      if (
        t.property === "opacity" &&
        (value < 0 || value > 1)
      ) {
        throw new Error(
          `Octopus: invalid opacity ${label}`
        );
      }

      if (
        (
          t.property === "inDistance" ||
          t.property === "outDistance"
        ) &&
        value < 0
      ) {
        throw new Error(
          `Octopus: negative handle length ${label}`
        );
      }
    }
  }

  // ==========================================================
  // ARM SHELL / OUTLINE SYNCHRONIZATION
  // ==========================================================

  function compareTracks(
    a: TrackSpec | undefined,
    b: TrackSpec | undefined,
    label: string
  ): void {
    if (!a && !b) return;

    if (
      !a ||
      !b ||
      a.keyframes.length !== b.keyframes.length
    ) {
      throw new Error(
        `Octopus: synchronized track mismatch ${label}`
      );
    }

    for (let i = 0; i < a.keyframes.length; i++) {
      const ak = a.keyframes[i];
      const bk = b.keyframes[i];

      if (
        ak.frame !== bk.frame ||
        ak.value !== bk.value ||
        ak.easing !== bk.easing
      ) {
        throw new Error(
          `Octopus: track divergence ${label}`
        );
      }
    }
  }

  for (const arm of ARMS) {
    const shellId =
      id(`arm-${arm.name}-shell`);

    const outlineId =
      id(`arm-${arm.name}-outline`);

    const shell = shapeMap.get(shellId);
    const outline = shapeMap.get(outlineId);

    if (
      !shell?.points ||
      !outline?.points ||
      shell.points.length !== outline.points.length
    ) {
      throw new Error(
        `Octopus: contour mismatch ${arm.name}`
      );
    }

    for (let i = 0; i < shell.points.length; i++) {
      const a = shell.points[i];
      const b = outline.points[i];

      if (
        a.x !== b.x ||
        a.y !== b.y ||
        a.cubic?.rotation !== b.cubic?.rotation ||
        a.cubic?.inDistance !== b.cubic?.inDistance ||
        a.cubic?.outDistance !== b.cubic?.outDistance
      ) {
        throw new Error(
          `Octopus: initial contour divergence ${arm.name}`
        );
      }

      for (const property of VERTEX_PROPERTIES) {
        compareTracks(
          trackMap.get(
            `${vertexTarget(shellId, i)}.${property}`
          ),

          trackMap.get(
            `${vertexTarget(outlineId, i)}.${property}`
          ),

          `${arm.name}.${i}.${property}`
        );
      }
    }
  }

  // ==========================================================
  // GEOMETRIC ENVELOPE CHECKS
  // ==========================================================

  type Bounds = {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };

  function emptyBounds(): Bounds {
    return {
      minX: Infinity,
      minY: Infinity,
      maxX: -Infinity,
      maxY: -Infinity
    };
  }

  function include(
    bounds: Bounds,
    p: Vec
  ): void {
    bounds.minX = Math.min(bounds.minX, p.x);
    bounds.minY = Math.min(bounds.minY, p.y);
    bounds.maxX = Math.max(bounds.maxX, p.x);
    bounds.maxY = Math.max(bounds.maxY, p.y);
  }

  function sampleBounds(
    points: Point[],
    bounds: Bounds,
    transform: (p: Vec) => Vec =
      (p) => p
  ): void {
    for (let i = 0; i < points.length; i++) {
      const a = points[i];

      const d = points[
        (i + 1) % points.length
      ];

      if (!a.cubic || !d.cubic) {
        throw new Error(
          "Octopus: non-cubic silhouette"
        );
      }

      const b = add(
        a,
        polar(
          a.cubic.rotation,
          a.cubic.outDistance ??
          a.cubic.distance ??
          0
        )
      );

      const c = add(
        d,
        polar(
          d.cubic.rotation + 180,
          d.cubic.inDistance ??
          d.cubic.distance ??
          0
        )
      );

      for (let j = 0; j <= 12; j++) {
        include(
          bounds,
          transform(
            cubicAt(
              a,
              b,
              c,
              d,
              j / 12
            )
          )
        );
      }
    }
  }

  function silhouetteBounds(f: number): Bounds {
    const bounds = emptyBounds();

    const state = mantleState(f);

    sampleBounds(
      head,
      bounds,
      (p) =>
        mantlePoint(
          v(p.x, p.y - 28),
          state
        )
    );

    for (const arm of ARMS) {
      sampleBounds(
        armContour(arm, f).points.map(
          pointFromPose
        ),
        bounds
      );
    }

    return bounds;
  }

  // Evaluate the actual sampled cubic contours,
  // not just their anchor positions.

  for (let f = 0; f <= BASE; f += 4) {
    const b = silhouetteBounds(f);

    const height = b.maxY - b.minY;

    if (height < 256 * 0.55) {
      throw new Error(
        "Octopus: insufficient silhouette height " +
        `at frame ${f}; height=${height}`
      );
    }

    const margin = W.outline / 2;

    if (
      b.minX - margin < -128 ||
      b.maxX + margin > 128 ||
      b.minY - margin < -128 ||
      b.maxY + margin > 128
    ) {
      throw new Error(
        "Octopus: silhouette outside canvas " +
        `at frame ${f}`
      );
    }
  }

  // ==========================================================
  // FOLLOW-THROUGH AND BLINK REGRESSIONS
  // ==========================================================

  for (const arm of ARMS) {
    let movement = 0;

    const reference = armCenter(arm, 1, 0);

    for (let f = 0; f < BASE; f += 12) {
      movement = Math.max(
        movement,

        length(
          sub(
            armCenter(arm, 1, f),
            reference
          )
        )
      );

      // The proximal anchor must stay attached
      // to the transformed mantle.

      const root = armCenter(arm, 0, f);

      const expected = mantlePoint(
        arm.centers[0],
        mantleState(f)
      );

      if (
        length(sub(root, expected)) > 1e-5
      ) {
        throw new Error(
          `Octopus: detached arm root ${arm.name}`
        );
      }
    }

    if (movement < 5) {
      throw new Error(
        `Octopus: insufficient tip motion ${arm.name}`
      );
    }
  }

  for (const b of BLINKS) {
    if (blinkAperture(b.closed) > 0.05) {
      throw new Error(
        "Octopus: incomplete blink closure"
      );
    }

    if (blinkAperture(b.end) < 0.99) {
      throw new Error(
        "Octopus: incomplete blink recovery"
      );
    }

    if (
      b.end - b.release <=
      b.closed - b.narrow
    ) {
      throw new Error(
        "Octopus: insufficient blink timing contrast"
      );
    }
  }

  // Main propulsion must create a visibly different
  // mantle aspect from anticipation.

  const compressed = mantleState(37);
  const extended = mantleState(59);

  if (
    extended.scaleY /
    compressed.scaleY < 1.10
  ) {
    throw new Error(
      "Octopus: insufficient squash/stretch contrast"
    );
  }

  if (
    compressed.scaleX <= extended.scaleX
  ) {
    throw new Error(
      "Octopus: invalid reciprocal horizontal scale"
    );
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================
  //
  // Standard review frames at speed=1:
  //
  // f0:
  //   Neutral drifting pose.
  //
  // f18:
  //   Initial anticipation and proximal arm compression.
  //
  // f37:
  //   Broad, compressed mantle.
  //
  // f59:
  //   Propulsion with elongated mantle.
  //   Arm tips still responding to earlier movement.
  //
  // f72:
  //   Distal traveling wave and delayed curl.
  //
  // f96:
  //   Elastic recovery.
  //
  // f132:
  //   Cheek inflation and ink-mouth preparation.
  //
  // f140:
  //   Ink release with closed eyelids.
  //
  // f150:
  //   Eyes reopening; compact ink cloud visible.
  //
  // f168:
  //   Ink cloud drifting and dissolving.
  //
  // f192:
  //   Secondary swimming anticipation.
  //
  // f213:
  //   Secondary propulsion.
  //
  // f248:
  //   Brief irregular blink during recovery.
  //
  // f288:
  //   Exact loop endpoint.
  //
  // Remaining verification:
  //   - TypeScript compilation in the actual repository.
  //   - Rive binary generation.
  //   - Continuous runtime playback.
  //   - Arm readability and overlap in both themes.
  //   - Ink compositing and apparent material attachment.
  //   - Runtime performance of baked vertex tracks.

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
