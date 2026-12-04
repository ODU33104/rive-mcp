// rive-mcp by ODU33104. Original vector ghost.
// See LICENSE and AGENTS.md.
//
// Ghost r5 — Soft Spirit
//
// Based on:
// ODU33104/rive-mcp
// chars-wip/src/chars/ghost.ts
// Blob: 58b49197dd06b49ea7b66b796f247eb1f0506bd4
//
// Main revision:
// Replace overlapping arm/body shapes with a single
// continuous cubic silhouette.
//
// Design:
// - Warm porcelain crown.
// - Mint body with lavender hem shading.
// - Long raised arms integrated into the body contour.
// - Three flowing hem lobes.
// - Glossy eyes, soft rose cheeks and expressive mouth.
// - Fixed ground plane with altitude-dependent shadow.
//
// Animation:
// - 240–300 frames at 60 fps.
// - Two floating cycles per loop.
// - Delayed arm and hem deformation.
// - Reciprocal squash and stretch.
// - Damped shiver with anticipation and recovery.
// - Three asymmetric blinks.
// - Continuous cubic mouth morph.
// - Periodic monotone cubic interpolation.
// - Frame-zero synchronization.
//
// Nominal body height: 200 / 256 = 78.125%.
// The height diagnostic excludes shadow and particles.
//
// Character-specific colors intentionally override pal.
// Actual Rive compilation and rendering remain unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Gradient = NonNullable<Fill["gradient"]>;

type Keyframe = TrackSpec["keyframes"][number];
type Property = TrackSpec["property"];
type Easing = NonNullable<Keyframe["easing"]>;

type Vec = {
  x: number;
  y: number;
};

type Segment = [
  control1: Vec,
  control2: Vec,
  end: Vec
];

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing
];

type TransformNode = {
  id: string;
  x: number;
  y: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
};

type VertexPose = {
  x: number;
  y: number;
  inRotation: number;
  outRotation: number;
  inDistance: number;
  outDistance: number;
};

type Field = (
  x: number,
  y: number,
  phase: number
) => Vec;

type FlexiblePath = {
  target: string;
  points: Point[];
  field: Field;
};

const FPS = 60;
const BASE_DURATION = 288;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const EASE = {
  smooth: [0.42, 0, 0.58, 1],
  close: [0.48, 0.02, 0.82, 0.48],
  open: [0.12, 0.75, 0.30, 1],
  accelerate: [0.55, 0.02, 0.82, 0.45],
  decelerate: [0.15, 0.65, 0.32, 1],
  settle: [0.22, 0.74, 0.38, 1],
  linear: "linear",
  hold: "hold"
} satisfies Record<string, Easing>;

// ============================================================
// GEOMETRY
// ============================================================

function clamp(
  n: number,
  min: number,
  max: number
): number {
  return Math.max(min, Math.min(max, n));
}

function round(n: number): number {
  return Math.round(n * 100000) / 100000;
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

function length(a: Vec): number {
  return Math.hypot(a.x, a.y);
}

function angle(a: Vec): number {
  return Math.atan2(a.y, a.x) / DEG;
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function lerpVec(
  a: Vec,
  b: Vec,
  t: number
): Vec {
  return v(
    lerp(a.x, b.x, t),
    lerp(a.y, b.y, t)
  );
}

function smootherstep(n: number): number {
  const t = clamp(n, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function handleVector(
  rotation: number,
  distance: number
): Vec {
  const a = rotation * DEG;

  return v(
    Math.cos(a) * distance,
    Math.sin(a) * distance
  );
}

function unwrapAngle(
  value: number,
  reference: number
): number {
  while (value - reference > 180) {
    value -= 360;
  }

  while (value - reference < -180) {
    value += 360;
  }

  return value;
}

function copyPoints(points: Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {})
  }));
}

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      distance
    }
  };
}

// Construct a tangent-continuous cubic anchor.
// Incoming and outgoing handle lengths may differ.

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
      inRotation: rotation + 180,
      inDistance,
      outDistance
    }
  };
}

// Convert explicitly authored cubic segments into
// detached cubic vertices.

function bezier(
  start: Vec,
  segments: Segment[],
  closed = true
): Point[] {
  if (segments.length === 0) {
    throw new Error("Ghost: empty cubic path");
  }

  const anchors = [
    start,
    ...segments.map((s) => s[2])
  ];

  if (closed) {
    const last = anchors[anchors.length - 1];

    if (
      Math.abs(last.x - start.x) > 1e-6 ||
      Math.abs(last.y - start.y) > 1e-6
    ) {
      throw new Error(
        "Ghost: cubic contour is not closed"
      );
    }

    anchors.pop();
  }

  return anchors.map((p, i): Point => {
    const incoming =
      i > 0
        ? segments[i - 1]
        : closed
          ? segments[segments.length - 1]
          : undefined;

    const outgoing =
      i < segments.length
        ? segments[i]
        : undefined;

    const ih = incoming
      ? sub(incoming[1], p)
      : v(0, 0);

    const oh = outgoing
      ? sub(outgoing[0], p)
      : v(0, 0);

    const inDistance = length(ih);
    const outDistance = length(oh);

    const rotation =
      outDistance > 1e-8
        ? angle(oh)
        : inDistance > 1e-8
          ? angle(ih) + 180
          : 0;

    return {
      x: p.x,
      y: p.y,
      cubic: {
        rotation,
        inRotation:
          inDistance > 1e-8
            ? angle(ih)
            : rotation + 180,
        inDistance,
        outDistance
      }
    };
  });
}

function mirror(points: Point[]): Point[] {
  return points.map((p): Point => ({
    ...p,
    x: -p.x,
    ...(p.cubic
      ? {
          cubic: {
            ...p.cubic,
            rotation: 180 - p.cubic.rotation,
            ...(p.cubic.inRotation !== undefined
              ? {
                  inRotation:
                    180 - p.cubic.inRotation
                }
              : {})
          }
        }
      : {})
  }));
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
    u * u * u * a.x
      + 3 * u * u * t * b.x
      + 3 * u * t * t * c.x
      + t * t * t * d.x,

    u * u * u * a.y
      + 3 * u * u * t * b.y
      + 3 * u * t * t * c.y
      + t * t * t * d.y
  );
}

function sampleContour(
  points: Point[],
  resolution = 32
): Vec[] {
  const result: Vec[] = [];

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const d = points[(i + 1) % points.length];

    if (!a.cubic || !d.cubic) {
      throw new Error(
        "Ghost: expected cubic contour"
      );
    }

    const b = add(
      a,
      handleVector(
        a.cubic.rotation,
        a.cubic.outDistance ??
          a.cubic.distance ??
          0
      )
    );

    const c = add(
      d,
      handleVector(
        d.cubic.inRotation ??
          d.cubic.rotation + 180,
        d.cubic.inDistance ??
          d.cubic.distance ??
          0
      )
    );

    for (let j = 0; j < resolution; j++) {
      result.push(
        cubicAt(
          a,
          b,
          c,
          d,
          j / resolution
        )
      );
    }
  }

  return result;
}

// ============================================================
// PAINT
// ============================================================

function alpha(
  color: string,
  opacity: number
): string {
  return (
    "#" +
    Math.round(clamp(opacity, 0, 1) * 255)
      .toString(16)
      .padStart(2, "0") +
    color.replace(/^#/, "")
  );
}

function solid(color: string): Fill {
  return { color };
}

function gradient(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[number, string]>,
  type: "linear" | "radial" = "linear"
): Gradient {
  return {
    type,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    stops: stops.map(([position, color]) => ({
      position,
      color
    }))
  };
}

function painted(value: Gradient): Fill {
  return { gradient: value };
}

// ============================================================
// CHARACTER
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

  const nodes = new Map<string, TransformNode>();
  const shapeNodes = new Map<string, ShapeSpec>();
  const flexiblePaths: FlexiblePath[] = [];
  const trackIds = new Set<string>();

  const dark = theme === "dark";

  const C = {
    ink: dark ? "#363D59" : "#404A63",
    inkSoft: "#76839E",

    white: "#FFFFFF",
    porcelain: "#FFFDF5",
    ivory: "#FAFCF7",

    mintLight: "#EAF8F2",
    mint: "#D5EFE8",
    mintDeep: "#B9DFDA",

    aqua: "#9CCACE",
    aquaDeep: "#7FB5C3",

    lavenderLight: "#E4E8F5",
    lavender: "#C6D0EC",
    lavenderDeep: "#A4B1D1",

    fold: "#91ACBE",
    reflected: "#D8FFF2",

    eyeDark: "#30364F",
    eyeMid: "#414E68",
    eyeLight: "#60778D",
    eyeReflection: "#B3DEE0",

    blush: "#F1A7B8",
    blushLight: "#FFDEDB",
    blushDeep: "#DB91A9",

    mouth: "#373F59",
    tongue: "#ECA7BB",
    tongueLight: "#FFD1D8",

    shadow: dark ? "#151B35" : "#68778E",

    sparkle: dark ? "#D0FFF4" : "#91C9C8",
    sparkleWarm: dark ? "#FFF0CD" : "#D9B788"
  };

  const W = {
    outline: 2.85,
    face: 2.10,
    eyelid: 2.65,
    fold: 1.60,
    fine: 1.15,
    highlight: 2.65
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

  const id = (name: string): string =>
    `ghost-${name}`;

  const occupiedIds = new Set<string>([
    ...groups.map((g) => g.id),
    ...shapes.map((s) => s.id)
  ]);

  const register = (
    node: TransformNode
  ): void => {
    if (occupiedIds.has(node.id)) {
      throw new Error(
        `Ghost: duplicate id ${node.id}`
      );
    }

    occupiedIds.add(node.id);
    nodes.set(node.id, node);
  };

  const g = (
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    rotation = 0,
    scaleX = 1,
    scaleY = 1,
    opacity = 1
  ): string => {
    const group = {
      id: id(name),
      parent,
      x,
      y,
      rotation,
      scaleX,
      scaleY,
      opacity
    };

    register(group);
    groups.push(group);

    return group.id;
  };

  const addShape = (
    shape: ShapeSpec
  ): string => {
    register(shape);
    shapes.push(shape);
    shapeNodes.set(shape.id, shape);

    return shape.id;
  };

  const oval = (
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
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

  const path = (
    name: string,
    parent: string,
    points: Point[],
    fill: Fill,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
    id: id(name),
    parent,
    type: "polygon",
    x: 0,
    y: 0,
    points: copyPoints(points),
    closed: true,
    fill,
    ...extra
  });

  const line = (
    name: string,
    parent: string,
    points: Point[],
    color = C.ink,
    thickness = W.face,
    opacity = 1,
    extra: Partial<ShapeSpec> = {}
  ): string => addShape({
    id: id(name),
    parent,
    type: "polygon",
    x: 0,
    y: 0,
    points: copyPoints(points),
    closed: false,
    stroke: stroke(color, thickness),
    opacity,
    ...extra
  });

  const flexible = (
    target: string,
    points: Point[],
    field: Field
  ): void => {
    flexiblePaths.push({
      target,
      points: copyPoints(points),
      field
    });
  };

  // ==========================================================
  // TIMING
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE_DURATION / safeSpeed),
    240,
    300
  );

  const frame = (f: number): number =>
    clamp(
      Math.round(
        f * duration / BASE_DURATION
      ),
      0,
      duration
    );

  const phaseAt = (f: number): number =>
    f / BASE_DURATION * TAU;

  const sourceFrame = (p: number): number =>
    p / TAU * BASE_DURATION;

  const tr = (
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void => {
    const label = `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Ghost: duplicate track ${label}`
      );
    }

    const keyframes: Keyframe[] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value, easing] = keys[i];

      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Ghost: invalid key ${label}`
        );
      }

      const key: Keyframe = {
        frame: frame(f),
        value: round(value)
      };

      if (i < keys.length - 1) {
        key.easing = easing ?? EASE.smooth;
      }

      const previous =
        keyframes[keyframes.length - 1];

      if (
        previous &&
        previous.frame === key.frame
      ) {
        keyframes[keyframes.length - 1] = key;
      } else {
        keyframes.push(key);
      }
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Ghost: insufficient keys ${label}`
      );
    }

    delete keyframes[keyframes.length - 1].easing;

    trackIds.add(label);

    tracks.push({
      target,
      property,
      keyframes
    });
  };

  const uniformSamples = (
    step: number
  ): number[] => {
    const result: number[] = [];

    for (
      let f = 0;
      f < BASE_DURATION;
      f += step
    ) {
      result.push(f);
    }

    result.push(BASE_DURATION);

    return result;
  };

  const denseSamples = (
    step = 6,
    start = 120,
    end = 210,
    denseStep = 2
  ): number[] => {
    const result = new Set(
      uniformSamples(step)
    );

    for (
      let f = start;
      f <= end;
      f += denseStep
    ) {
      result.add(f);
    }

    return [...result].sort((a, b) => a - b);
  };

  const motionSamples = denseSamples();

  // ==========================================================
  // CYCLIC MONOTONE CUBIC INTERPOLATION
  //
  // Neighboring intervals share tangent velocities.
  // The first and last knot share the same slope.
  //
  // No ease-in-out restart at every sampled keyframe.
  // ==========================================================

  const cyclic = (
    target: string,
    property: Property,
    fn: (p: number) => number,
    sourceSamples: number[] = uniformSamples(6)
  ): void => {
    const sampleMap = new Map<number, number>();

    for (const f of sourceSamples) {
      sampleMap.set(frame(f), f);
    }

    sampleMap.set(0, 0);
    sampleMap.set(duration, BASE_DURATION);

    const times = [...sampleMap.keys()]
      .sort((a, b) => a - b);

    const initial = fn(0);

    const values = times.map((time) =>
      time === duration
        ? initial
        : fn(phaseAt(sampleMap.get(time)!))
    );

    const n = times.length - 1;

    const intervals: number[] = [];
    const secants: number[] = [];
    const slopes: number[] = [];

    for (let i = 0; i < n; i++) {
      const dt = times[i + 1] - times[i];

      intervals.push(dt);

      secants.push(
        (values[i + 1] - values[i]) / dt
      );
    }

    for (let i = 0; i < n; i++) {
      const previous = (i - 1 + n) % n;

      const left = secants[previous];
      const right = secants[i];

      if (
        Math.abs(left) < 1e-10 ||
        Math.abs(right) < 1e-10 ||
        left * right <= 0
      ) {
        slopes.push(0);
        continue;
      }

      const hl = intervals[previous];
      const hr = intervals[i];

      const w1 = 2 * hr + hl;
      const w2 = hr + 2 * hl;

      slopes.push(
        (w1 + w2) /
        (w1 / left + w2 / right)
      );
    }

    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const d = secants[i];

      if (Math.abs(d) < 1e-10) {
        slopes[i] = 0;
        slopes[next] = 0;
        continue;
      }

      if (slopes[i] / d < 0) {
        slopes[i] = 0;
      }

      if (slopes[next] / d < 0) {
        slopes[next] = 0;
      }

      const a = slopes[i] / d;
      const b = slopes[next] / d;
      const magnitude = Math.hypot(a, b);

      if (magnitude > 3) {
        const factor = 3 / magnitude;

        slopes[i] *= factor;
        slopes[next] *= factor;
      }
    }

    slopes.push(slopes[0]);

    const keys: MotionKey[] = [];

    for (let i = 0; i <= n; i++) {
      let easing: Easing = EASE.linear;

      if (i < n) {
        const d = secants[i];

        if (Math.abs(d) > 1e-10) {
          easing = [
            1 / 3,
            clamp(slopes[i] / d, 0, 3) / 3,
            2 / 3,
            1 - clamp(
              slopes[i + 1] / d,
              0,
              3
            ) / 3
          ];
        }
      }

      keys.push([
        times[i] * BASE_DURATION / duration,
        values[i],
        easing
      ]);
    }

    tr(target, property, keys);
  };

  // ==========================================================
  // MOTION FUNCTIONS
  //
  // At speed = 1:
  //
  // t0.3 = frame 18
  // t1.2 = frame 72
  //
  // floatY:
  // -9.94975 -> -5.00000
  //
  // stretch:
  // approximately 0.99725 -> 1.01880
  //
  // Left arm tip's primary vertical wave:
  // approximately -2.0141 -> 4.6602
  //
  // Distinct phases create visible secondary motion.
  // ==========================================================

  const floatX = (p: number): number =>
    1.20 * Math.sin(p)
      + 0.40 * Math.sin(2 * p);

  const floatY = (p: number): number =>
    -5 - 7 * Math.sin(2 * p);

  const swayAngle = (p: number): number =>
    0.90 * Math.sin(2 * p - 0.70)
      + 0.22 * Math.sin(p - 0.30);

  const stretch = (p: number): number =>
    1 + 0.024 * Math.sin(2 * p - 0.90);

  const startled = (f: number): number =>
    smootherstep((f - 125) / 17)
      * (
        1 - smootherstep(
          (f - 156) / 45
        )
      );

  const shiverEnvelope = (
    f: number
  ): number => {
    if (f <= 132 || f >= 184) {
      return 0;
    }

    return (
      smootherstep((f - 132) / 11)
      * (
        1 - smootherstep(
          (f - 148) / 36
        )
      )
      * Math.exp(
        -Math.max(0, f - 145) / 24
      )
    );
  };

  const shiverWave = (
    f: number,
    delay = 0
  ): number => {
    const t = f - delay;

    return (
      shiverEnvelope(t)
      * Math.sin(TAU * (t - 140) / 9.2)
    );
  };

  const shiverScale = (
    p: number
  ): number => {
    const f = sourceFrame(p);

    return (
      1
      - 0.022 * startled(f)
      + 0.010 * shiverWave(f, 1.5)
    );
  };

  // ==========================================================
  // SHARED DEFORMATION FIELD
  //
  // Arms and body are no longer independently transformed.
  //
  // Arm deformation is concentrated near the exposed tips.
  // Shoulder roots remain stable, and deformation blends
  // continuously into the torso.
  //
  // Hem deformation travels from left to right.
  //
  // Every affected highlight, fold and shade uses this same
  // field in the same body-local coordinate system.
  // ==========================================================

  const bodyField: Field = (
    x,
    y,
    p
  ) => {
    const f = sourceFrame(p);

    const side = x < 0 ? -1 : 1;

    const absX = Math.abs(x);

    const armOuterWeight = smootherstep(
      (absX - 83) / 35
    );

    const armVerticalWeight =
      smootherstep((-y + 6) / 48)
      * (
        1 - smootherstep(
          (-y - 77) / 25
        )
      );

    const armWeight =
      armOuterWeight * armVerticalWeight;

    const armLag =
      side < 0 ? 1.20 : 1.66;

    const armDelay =
      side < 0 ? 3 : 7;

    const armWave =
      Math.sin(2 * p - armLag);

    const armReaction = startled(
      f - armDelay
    );

    const armTremor = shiverWave(
      f,
      armDelay
    );

    const armDX =
      side * armWeight * (
        0.70 * Math.sin(
          2 * p - armLag - 0.6
        )
        - 1.10 * armReaction
        + 0.30 * armTremor
      );

    const armDY =
      armWeight * (
        5.0 * armWave
        + 2.10 * armReaction
        + 1.15 * armTremor
      );

    const hemWeight = smootherstep(
      (y - 15) / 84
    );

    const horizontal = clamp(
      (x + 112) / 224,
      0,
      1
    );

    const hemLag =
      1.05 + horizontal * 1.35;

    const ripple = Math.sin(
      4 * p - hemLag * 1.25 + 0.3
    );

    const hemTremor = shiverWave(
      f,
      5 + horizontal * 6
    );

    const hemDX =
      hemWeight * (
        2.45 * Math.sin(2 * p - hemLag)
        + 0.45 * ripple
        + 0.65 * hemTremor
      );

    const hemDY =
      hemWeight * (
        3.15 * Math.sin(
          2 * p - hemLag - 0.62
        )
        + 0.50 * ripple
        + 0.65 * hemTremor
      );

    return v(
      armDX + hemDX,
      armDY + hemDY
    );
  };

  // ==========================================================
  // GROUP HIERARCHY
  //
  // root
  //   shadow
  //   float
  //     sway
  //       shiver
  //         deform
  //           cloth
  //           face
  //   particles
  //
  // No separate arm groups are required.
  // ==========================================================

  const shadow = g(
    "shadow",
    "root",
    0,
    105
  );

  const floating = g(
    "float",
    "root",
    floatX(0),
    floatY(0)
  );

  const sway = g("sway", floating);

  const shiver = g("shiver", sway);

  const deform = g("deform", shiver);

  const cloth = g("cloth", deform);

  const face = g(
    "face",
    deform,
    0,
    -15
  );

  const browLeft = g(
    "brow-left",
    face,
    -29,
    -34
  );

  const browRight = g(
    "brow-right",
    face,
    29,
    -34
  );

  const eyePositionLeft = g(
    "eye-position-left",
    face,
    -29,
    -5
  );

  const eyePositionRight = g(
    "eye-position-right",
    face,
    29,
    -5
  );

  const eyeLeft = g(
    "eye-left",
    eyePositionLeft
  );

  const eyeRight = g(
    "eye-right",
    eyePositionRight
  );

  const pupilLeft = g(
    "pupil-left",
    eyeLeft
  );

  const pupilRight = g(
    "pupil-right",
    eyeRight
  );

  const cheekLeft = g(
    "cheek-left",
    face,
    -48,
    15
  );

  const cheekRight = g(
    "cheek-right",
    face,
    48,
    15
  );

  const mouth = g(
    "mouth",
    face,
    0,
    23
  );

  // ==========================================================
  // GROUND SHADOW
  //
  // Fixed ground plane.
  // Broad, low-profile shadow with soft outer falloff.
  //
  // It is not included in the character-height diagnostic.
  // ==========================================================

  const shadowLayers = 18;

  for (let i = 0; i < shadowLayers; i++) {
    const t = i / (shadowLayers - 1);

    const scale = 1 - t * 0.84;

    oval(
      `shadow-layer-${i}`,
      shadow,
      0,
      -0.55 * t,
      160 * scale,
      20 * scale,
      solid(C.shadow),
      {
        opacity:
          (dark ? 0.063 : 0.045)
          * (0.30 + 0.70 * t)
      }
    );
  }

  oval(
    "shadow-core",
    shadow,
    0,
    -0.5,
    82,
    7.5,
    solid(C.shadow),
    {
      opacity: dark ? 0.085 : 0.060
    }
  );

  // ==========================================================
  // MAIN SILHOUETTE
  //
  // The critical r5 change.
  //
  // A SINGLE CLOSED CUBIC PATH contains:
  //
  // - Crown
  // - Right shoulder
  // - Right raised arm
  // - Right torso
  // - Three lower hem lobes
  // - Left torso
  // - Left raised arm
  // - Left shoulder
  //
  // Arm tips are located near (+/-118, -60).
  // Lower arm attachments are near (+/-96, +5).
  //
  // The approximately 65-unit longitudinal arm span
  // creates a diagonal raised-arm gesture.
  //
  // The shoulder's concave transitions are explicitly
  // authored with short, continuous tangent handles.
  //
  // Unlike r4, no body fill is drawn over the arms.
  // Unlike separate foreground arms, no root seam is needed.
  // ==========================================================

  const bodyPoints: Point[] = [
    // Crown.

    tangent(
      -3, -101,
      0,
      35, 32
    ),

    // Upper-right dome.

    tangent(
      57, -83,
      36,
      23, 17
    ),

    tangent(
      78, -59,
      61,
      15, 12
    ),

    // Upper right arm root.
    // Concave shoulder transition.

    tangent(
      87, -35,
      18,
      5.8, 4.0
    ),

    // Rising inner arm edge.

    tangent(
      105, -49,
      -48,
      8.5, 8.0
    ),

    // Rounded right arm tip.

    tangent(
      117, -59,
      0,
      5.4, 5.0
    ),

    tangent(
      121, -49,
      96,
      5.0, 9.0
    ),

    // Long exposed outer arm edge.

    tangent(
      113, -20,
      126,
      11.0, 10.5
    ),

    // Lower right arm root.
    // The arm transitions directly into the torso.

    tangent(
      97, 4,
      98,
      7.0, 8.0
    ),

    // Full lower-right torso.

    tangent(
      99, 41,
      85,
      15.0, 13.0
    ),

    tangent(
      108, 69,
      63,
      12.0, 9.0
    ),

    // Trailing right hem tip.

    tangent(
      101, 89,
      170,
      8.5, 12.0
    ),

    // Right hem valley.

    tangent(
      61, 73,
      180,
      15.0, 13.0
    ),

    // Central hanging lobe.

    tangent(
      19, 99,
      180,
      19.0, 19.0
    ),

    // Left hem valley.

    tangent(
      -28, 76,
      180,
      14.0, 14.0
    ),

    // Left hanging lobe.

    tangent(
      -69, 91,
      198,
      17.0, 19.0
    ),

    // Lower-left torso.

    tangent(
      -104, 35,
      263,
      24.0, 13.0
    ),

    // Lower left arm root.

    tangent(
      -98, 5,
      238,
      7.0, 8.0
    ),

    // Long exposed outer arm edge.

    tangent(
      -113, -18,
      238,
      10.0, 11.0
    ),

    tangent(
      -121, -47,
      267,
      9.0, 5.0
    ),

    // Rounded left arm tip.

    tangent(
      -117, -58,
      0,
      5.0, 5.4
    ),

    // Rising inner arm edge.

    tangent(
      -104, -47,
      48,
      8.0, 8.5
    ),

    // Upper left arm root.

    tangent(
      -87, -33,
      -18,
      4.0, 5.8
    ),

    // Upper-left shoulder and dome.

    tangent(
      -78, -57,
      -61,
      12.0, 15.0
    ),

    tangent(
      -57, -82,
      -36,
      17.0, 23.0
    )
  ];

  const bodyId = path(
    "body",
    cloth,
    bodyPoints,
    painted(
      gradient(
        -67, -93,
        86, 105,
        [
          [0.00, C.white],
          [0.15, C.porcelain],
          [0.36, C.ivory],
          [0.57, C.mintLight],
          [0.76, C.mint],
          [0.90, C.lavenderLight],
          [1.00, C.lavender]
        ]
      )
    )
  );

  flexible(
    bodyId,
    bodyPoints,
    bodyField
  );

  // The actual outer stroke is drawn after the internal
  // shading. It uses exactly the same cubic geometry.
  //
  // This avoids soft overlays obscuring the outline.

  // ==========================================================
  // BODY VOLUME
  // ==========================================================

  const sideShadePoints = bezier(
    v(25, -95),
    [
      [
        v(58, -86),
        v(77, -61),
        v(84, -33)
      ],
      [
        v(91, -5),
        v(89, 28),
        v(96, 54)
      ],
      [
        v(102, 76),
        v(113, 84),
        v(100, 85)
      ],
      [
        v(87, 86),
        v(76, 69),
        v(61, 68)
      ],
      [
        v(48, 67),
        v(57, 39),
        v(64, 11)
      ],
      [
        v(74, -31),
        v(55, -70),
        v(25, -95)
      ]
    ]
  );

  const sideShadeId = path(
    "body-side-shade",
    cloth,
    sideShadePoints,
    painted(
      gradient(
        20, -90,
        101, 100,
        [
          [0.00, alpha(C.lavenderDeep, 0)],
          [0.28, alpha(C.lavenderDeep, 0.04)],
          [0.54, alpha(C.lavenderDeep, 0.14)],
          [0.78, alpha(C.lavenderDeep, 0.32)],
          [1.00, alpha(C.lavenderDeep, 0.50)]
        ]
      )
    ),
    {
      opacity: 0.84,
      clipBy: bodyId
    }
  );

  flexible(
    sideShadeId,
    sideShadePoints,
    bodyField
  );

  oval(
    "body-diffuse-light",
    cloth,
    -20,
    -24,
    151,
    145,
    painted(
      gradient(
        -16, -12,
        76, 0,
        [
          [0.00, alpha(C.white, 0.76)],
          [0.36, alpha(C.white, 0.46)],
          [0.68, alpha(C.white, 0.16)],
          [1.00, alpha(C.white, 0)]
        ],
        "radial"
      )
    ),
    {
      opacity: 0.60,
      rotation: -12,
      clipBy: bodyId
    }
  );

  const bouncePoints = bezier(
    v(-96, 5),
    [
      [
        v(-104, 28),
        v(-95, 57),
        v(-79, 74)
      ],
      [
        v(-65, 87),
        v(-53, 89),
        v(-47, 80)
      ],
      [
        v(-57, 70),
        v(-68, 56),
        v(-77, 37)
      ],
      [
        v(-85, 17),
        v(-81, 3),
        v(-89, -4)
      ],
      [
        v(-92, -7),
        v(-94, -1),
        v(-96, 5)
      ]
    ]
  );

  const bounceId = path(
    "body-bounce",
    cloth,
    bouncePoints,
    painted(
      gradient(
        -98, 0,
        -49, 92,
        [
          [0.00, alpha(C.reflected, 0)],
          [0.35, alpha(C.reflected, 0.20)],
          [0.72, alpha(C.reflected, 0.52)],
          [1.00, alpha(C.reflected, 0.78)]
        ]
      )
    ),
    {
      opacity: 0.76,
      clipBy: bodyId
    }
  );

  flexible(
    bounceId,
    bouncePoints,
    bodyField
  );

  // ==========================================================
  // INTEGRATED ARM SHADING
  //
  // These are internal painted regions, not independent arms.
  //
  // The external silhouette already contains both arms.
  // Their shading simply emphasizes the long diagonal form.
  //
  // Every region fades into the shoulder without a dark
  // attachment seam.
  // ==========================================================

  const rightArmShade = bezier(
    v(116, -51),
    [
      [
        v(120, -38),
        v(112, -18),
        v(103, -4)
      ],
      [
        v(98, 5),
        v(94, 10),
        v(89, 11)
      ],
      [
        v(94, 1),
        v(96, -10),
        v(102, -24)
      ],
      [
        v(109, -40),
        v(112, -48),
        v(116, -51)
      ]
    ]
  );

  const leftArmShade = mirror(
    rightArmShade
  );

  for (const [suffix, side, points] of [
    ["left", -1, leftArmShade],
    ["right", 1, rightArmShade]
  ] as const) {
    const target = path(
      `arm-${suffix}-shade`,
      cloth,
      points,
      painted(
        gradient(
          side * 114, -51,
          side * 89, 12,
          [
            [
              0.00,
              alpha(C.lavenderDeep, 0.08)
            ],
            [
              0.34,
              alpha(C.lavenderDeep, 0.22)
            ],
            [
              0.65,
              alpha(C.lavenderDeep, 0.14)
            ],
            [
              1.00,
              alpha(C.lavenderDeep, 0)
            ]
          ]
        )
      ),
      {
        opacity: side < 0 ? 0.72 : 0.90,
        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      bodyField
    );
  }

  // Long reflected highlights communicate arm length.
  // The full light streak follows the same deformation.

  const rightArmHighlight = bezier(
    v(115, -52),
    [
      [
        v(116, -42),
        v(110, -29),
        v(104, -19)
      ],
      [
        v(100, -12),
        v(96, -7),
        v(93, -4)
      ]
    ],
    false
  );

  const leftArmHighlight = mirror(
    rightArmHighlight
  );

  for (const [suffix, points, opacity] of [
    ["left", leftArmHighlight, 0.84],
    ["right", rightArmHighlight, 0.72]
  ] as const) {
    const target = line(
      `arm-${suffix}-highlight`,
      cloth,
      points,
      C.white,
      W.highlight,
      opacity,
      {
        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      bodyField
    );
  }

  // Small luminous upper surfaces at the rounded tips.

  const rightTipLight = bezier(
    v(111, -52),
    [
      [
        v(113, -56),
        v(117, -57),
        v(118, -53)
      ],
      [
        v(119, -49),
        v(116, -45),
        v(114, -45)
      ],
      [
        v(111, -45),
        v(109, -48),
        v(111, -52)
      ]
    ]
  );

  for (const [suffix, points] of [
    ["left", mirror(rightTipLight)],
    ["right", rightTipLight]
  ] as const) {
    const target = path(
      `arm-${suffix}-tip-light`,
      cloth,
      points,
      solid(C.white),
      {
        opacity: 0.42,
        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      bodyField
    );
  }

  // ==========================================================
  // LOWER FOLDS
  // ==========================================================

  const leftFold = bezier(
    v(-47, 34),
    [
      [
        v(-40, 51),
        v(-47, 68),
        v(-63, 81)
      ],
      [
        v(-69, 86),
        v(-61, 90),
        v(-52, 84)
      ],
      [
        v(-33, 69),
        v(-31, 49),
        v(-40, 36)
      ],
      [
        v(-43, 32),
        v(-45, 30),
        v(-47, 34)
      ]
    ]
  );

  const centerFold = bezier(
    v(7, 38),
    [
      [
        v(20, 54),
        v(24, 73),
        v(12, 89)
      ],
      [
        v(6, 97),
        v(20, 96),
        v(29, 91)
      ],
      [
        v(46, 80),
        v(39, 59),
        v(22, 42)
      ],
      [
        v(16, 36),
        v(10, 35),
        v(7, 38)
      ]
    ]
  );

  const rightFold = bezier(
    v(68, 30),
    [
      [
        v(73, 49),
        v(84, 65),
        v(98, 79)
      ],
      [
        v(106, 85),
        v(99, 87),
        v(91, 82)
      ],
      [
        v(72, 70),
        v(58, 50),
        v(61, 36)
      ],
      [
        v(62, 32),
        v(65, 28),
        v(68, 30)
      ]
    ]
  );

  const folds = [
    {
      name: "left",
      points: leftFold,
      start: v(-46, 31),
      end: v(-58, 94),
      opacity: 0.68
    },
    {
      name: "center",
      points: centerFold,
      start: v(8, 37),
      end: v(28, 101),
      opacity: 0.72
    },
    {
      name: "right",
      points: rightFold,
      start: v(65, 29),
      end: v(100, 91),
      opacity: 0.54
    }
  ];

  for (const fold of folds) {
    const target = path(
      `fold-${fold.name}-shade`,
      cloth,
      fold.points,
      painted(
        gradient(
          fold.start.x,
          fold.start.y,
          fold.end.x,
          fold.end.y,
          [
            [0.00, alpha(C.fold, 0)],
            [0.32, alpha(C.fold, 0.065)],
            [0.65, alpha(C.fold, 0.23)],
            [1.00, alpha(C.fold, 0.47)]
          ]
        )
      ),
      {
        opacity: fold.opacity,
        clipBy: bodyId
      }
    );

    flexible(
      target,
      fold.points,
      bodyField
    );
  }

  const creases = [
    {
      name: "left",
      points: bezier(
        v(-47, 44),
        [
          [
            v(-43, 58),
            v(-50, 72),
            v(-59, 80)
          ]
        ],
        false
      )
    },
    {
      name: "center",
      points: bezier(
        v(12, 47),
        [
          [
            v(22, 63),
            v(23, 77),
            v(16, 87)
          ]
        ],
        false
      )
    },
    {
      name: "right",
      points: bezier(
        v(69, 43),
        [
          [
            v(75, 57),
            v(84, 70),
            v(94, 77)
          ]
        ],
        false
      )
    }
  ];

  for (const crease of creases) {
    const target = line(
      `fold-${crease.name}-crease`,
      cloth,
      crease.points,
      C.fold,
      W.fold,
      0.43,
      {
        clipBy: bodyId
      }
    );

    flexible(
      target,
      crease.points,
      bodyField
    );
  }

  // ==========================================================
  // HEM REFLECTED LIGHT
  // ==========================================================

  const hemLights = [
    {
      name: "left",
      opacity: 0.76,
      points: bezier(
        v(-94, 52),
        [
          [
            v(-88, 69),
            v(-77, 79),
            v(-67, 85)
          ]
        ],
        false
      )
    },
    {
      name: "center",
      opacity: 0.72,
      points: bezier(
        v(3, 87),
        [
          [
            v(9, 94),
            v(18, 95),
            v(26, 92)
          ]
        ],
        false
      )
    },
    {
      name: "right",
      opacity: 0.46,
      points: bezier(
        v(90, 79),
        [
          [
            v(97, 84),
            v(103, 85),
            v(106, 81)
          ]
        ],
        false
      )
    }
  ];

  for (const light of hemLights) {
    const target = line(
      `hem-${light.name}-light`,
      cloth,
      light.points,
      C.reflected,
      W.face,
      light.opacity,
      {
        clipBy: bodyId
      }
    );

    flexible(
      target,
      light.points,
      bodyField
    );
  }

  // ==========================================================
  // CROWN HIGHLIGHTS
  // ==========================================================

  const crownHighlight = path(
    "crown-highlight",
    cloth,
    bezier(
      v(-65, -65),
      [
        [
          v(-56, -83),
          v(-34, -92),
          v(-11, -92)
        ],
        [
          v(1, -92),
          v(6, -87),
          v(-5, -83)
        ],
        [
          v(-24, -80),
          v(-44, -71),
          v(-54, -57)
        ],
        [
          v(-62, -47),
          v(-70, -54),
          v(-65, -65)
        ]
      ]
    ),
    painted(
      gradient(
        -49, -92,
        -35, -49,
        [
          [0.00, C.white],
          [0.44, alpha(C.white, 0.90)],
          [1.00, alpha(C.white, 0.16)]
        ]
      )
    ),
    {
      opacity: 0.92,
      clipBy: bodyId
    }
  );

  line(
    "crown-glint",
    cloth,
    bezier(
      v(-53, -77),
      [
        [
          v(-41, -87),
          v(-28, -90),
          v(-17, -91)
        ]
      ],
      false
    ),
    C.white,
    W.highlight,
    0.78,
    {
      clipBy: bodyId
    }
  );

  oval(
    "crown-glint-dot",
    cloth,
    -7,
    -90,
    5.2,
    3.6,
    solid(C.white),
    {
      opacity: 0.90,
      rotation: -8,
      clipBy: bodyId
    }
  );

  oval(
    "shoulder-glint",
    cloth,
    -72,
    -48,
    4.8,
    13,
    solid(C.white),
    {
      opacity: 0.56,
      rotation: 26,
      clipBy: bodyId
    }
  );

  // ==========================================================
  // FINAL EXTERIOR OUTLINE
  //
  // One closed stroke, no internal arm/body seam.
  //
  // Exactly the same anchors, handles, displacement field
  // and interpolation samples as the base body fill.
  // ==========================================================

  const outlineId = addShape({
    id: id("body-outline"),
    parent: cloth,
    type: "polygon",
    x: 0,
    y: 0,
    closed: true,
    points: copyPoints(bodyPoints),
    stroke: stroke()
  });

  flexible(
    outlineId,
    bodyPoints,
    bodyField
  );

  // ==========================================================
  // CHEEKS
  // ==========================================================

  const cheekCoreIds: string[] = [];

  for (const [suffix, parent, side] of [
    ["left", cheekLeft, -1],
    ["right", cheekRight, 1]
  ] as const) {
    oval(
      `cheek-${suffix}-diffuse`,
      parent,
      0,
      0,
      34,
      22,
      painted(
        gradient(
          0, 0,
          17, 0,
          [
            [0.00, alpha(C.blush, 0.68)],
            [0.35, alpha(C.blush, 0.48)],
            [0.72, alpha(C.blush, 0.18)],
            [1.00, alpha(C.blush, 0)]
          ],
          "radial"
        )
      ),
      {
        rotation: -side * 7
      }
    );

    const core = oval(
      `cheek-${suffix}-core`,
      parent,
      0,
      0,
      18,
      8.2,
      painted(
        gradient(
          -7, -4,
          8, 4,
          [
            [0.00, C.blushLight],
            [1.00, C.blush]
          ]
        )
      ),
      {
        opacity: 0.75,
        rotation: -side * 7
      }
    );

    cheekCoreIds.push(core);

    for (let i = 0; i < 2; i++) {
      const x = -3 + i * 5.5;

      line(
        `cheek-${suffix}-mark-${i}`,
        parent,
        bezier(
          v(x + 1, -2.2),
          [
            [
              v(x + 0.5, -0.6),
              v(x, 1.1),
              v(x - 0.8, 2.8)
            ]
          ],
          false
        ),
        C.blushDeep,
        W.fine,
        0.56
      );
    }
  }

  // ==========================================================
  // EYEBROWS
  // ==========================================================

  const leftBrowPoints = bezier(
    v(-9, 2),
    [
      [
        v(-5.5, -3.3),
        v(1.5, -5),
        v(8, -1)
      ]
    ],
    false
  );

  line(
    "brow-left-shape",
    browLeft,
    leftBrowPoints,
    C.inkSoft,
    W.face,
    0.88
  );

  line(
    "brow-right-shape",
    browRight,
    mirror(leftBrowPoints),
    C.inkSoft,
    W.face,
    0.88
  );

  // ==========================================================
  // EYES
  //
  // Keep the successful r4 eye treatment.
  //
  // The pupil depth layer moves slightly with gaze.
  // The principal catchlights remain fixed relative
  // to the eye cavity and upper-left light source.
  // ==========================================================

  const reflectionShapes: Array<{
    target: string;
    opacity: number;
    delay: number;
  }> = [];

  for (const eye of [
    {
      name: "left",
      parent: eyeLeft,
      pupil: pupilLeft,
      width: 25.8,
      height: 34,
      delay: 0
    },
    {
      name: "right",
      parent: eyeRight,
      pupil: pupilRight,
      width: 25.4,
      height: 33.5,
      delay: 1
    }
  ]) {
    const socket = oval(
      `eye-${eye.name}-socket`,
      eye.parent,
      0,
      1,
      eye.width + 4,
      eye.height + 4,
      solid(C.aquaDeep),
      {
        opacity: 0.17
      }
    );

    reflectionShapes.push({
      target: socket,
      opacity: 0.17,
      delay: eye.delay
    });

    const cavity = oval(
      `eye-${eye.name}-cavity`,
      eye.parent,
      0,
      0,
      eye.width,
      eye.height,
      painted(
        gradient(
          -5, -17,
          6, 18,
          [
            [0.00, C.eyeDark],
            [0.44, C.eyeDark],
            [0.73, C.eyeMid],
            [1.00, C.eyeLight]
          ]
        )
      )
    );

    oval(
      `eye-${eye.name}-inner-depth`,
      eye.pupil,
      0,
      -1,
      19,
      25,
      painted(
        gradient(
          -3, -12,
          4, 12,
          [
            [0.00, alpha(C.eyeDark, 0.76)],
            [0.65, alpha(C.eyeDark, 0.32)],
            [1.00, alpha(C.eyeDark, 0)]
          ]
        )
      ),
      {
        opacity: 0.72,
        clipBy: cavity
      }
    );

    const lowerReflection = path(
      `eye-${eye.name}-lower-reflection`,
      eye.parent,
      bezier(
        v(-8.7, 6),
        [
          [
            v(-7.8, 11.5),
            v(-4, 14),
            v(0, 14)
          ],
          [
            v(4, 14),
            v(8, 10),
            v(9, 6)
          ],
          [
            v(4, 10.5),
            v(-3.2, 11),
            v(-8.7, 6)
          ]
        ]
      ),
      painted(
        gradient(
          0, 5,
          0, 14,
          [
            [
              0.00,
              alpha(C.eyeReflection, 0.16)
            ],
            [
              1.00,
              alpha(C.eyeReflection, 0.56)
            ]
          ]
        )
      ),
      {
        opacity: 0.65,
        clipBy: cavity
      }
    );

    const mainCatchlight = oval(
      `eye-${eye.name}-main-catchlight`,
      eye.parent,
      -4.7,
      -7.2,
      8.1,
      9.8,
      solid(C.white),
      {
        rotation: -16,
        clipBy: cavity
      }
    );

    const smallCatchlight = oval(
      `eye-${eye.name}-small-catchlight`,
      eye.parent,
      4.6,
      5.8,
      3.8,
      4.4,
      solid(C.mintLight),
      {
        opacity: 0.94,
        clipBy: cavity
      }
    );

    const microGlint = oval(
      `eye-${eye.name}-micro-glint`,
      eye.parent,
      -0.7,
      -12.2,
      1.8,
      1.6,
      solid(C.white),
      {
        opacity: 0.72,
        clipBy: cavity
      }
    );

    reflectionShapes.push(
      {
        target: lowerReflection,
        opacity: 0.65,
        delay: eye.delay
      },
      {
        target: mainCatchlight,
        opacity: 1,
        delay: eye.delay
      },
      {
        target: smallCatchlight,
        opacity: 0.94,
        delay: eye.delay
      },
      {
        target: microGlint,
        opacity: 0.72,
        delay: eye.delay
      }
    );
  }

  // ==========================================================
  // CLOSED EYELIDS
  // ==========================================================

  const lidLeft = g(
    "lid-left",
    eyePositionLeft,
    0,
    0,
    0,
    1,
    1,
    0
  );

  const lidRight = g(
    "lid-right",
    eyePositionRight,
    0,
    0,
    0,
    1,
    1,
    0
  );

  const lidPoints = bezier(
    v(-12, -0.7),
    [
      [
        v(-6.5, 3.7),
        v(6.5, 3.7),
        v(12, -0.7)
      ]
    ],
    false
  );

  line(
    "lid-left-shape",
    lidLeft,
    lidPoints,
    C.eyeDark,
    W.eyelid
  );

  line(
    "lid-right-shape",
    lidRight,
    lidPoints,
    C.eyeDark,
    W.eyelid
  );

  // ==========================================================
  // CONTINUOUS MOUTH MORPH
  //
  // Four corresponding cubic anchors.
  // Smile and surprised mouth share identical topology.
  //
  // There is only one opaque mouth cavity.
  // No overlapping translucent mouth silhouettes.
  // ==========================================================

  const smileStart = v(0, -5.4);

  const smileSegments: Segment[] = [
    [
      v(5.5, -5.4),
      v(12.4, -5.2),
      v(11.5, -1)
    ],
    [
      v(10.3, 4.6),
      v(6.2, 9.2),
      v(0, 9.2)
    ],
    [
      v(-6.2, 9.2),
      v(-10.3, 4.6),
      v(-11.5, -1)
    ],
    [
      v(-12.4, -5.2),
      v(-5.5, -5.4),
      v(0, -5.4)
    ]
  ];

  const surpriseStart = v(0, -8.5);

  const surpriseSegments: Segment[] = [
    [
      v(5.7, -8.5),
      v(8.0, -4.2),
      v(7.0, 1.8)
    ],
    [
      v(6.0, 7.8),
      v(3.5, 12),
      v(0, 12)
    ],
    [
      v(-3.5, 12),
      v(-6.0, 7.8),
      v(-7.0, 1.8)
    ],
    [
      v(-8.0, -4.2),
      v(-5.7, -8.5),
      v(0, -8.5)
    ]
  ];

  const mouthGeometry = (
    amount: number
  ): Point[] => {
    const t = clamp(amount, 0, 1);

    const segments = smileSegments.map(
      (s, i): Segment => [
        lerpVec(
          s[0],
          surpriseSegments[i][0],
          t
        ),
        lerpVec(
          s[1],
          surpriseSegments[i][1],
          t
        ),
        lerpVec(
          s[2],
          surpriseSegments[i][2],
          t
        )
      ]
    );

    return bezier(
      lerpVec(
        smileStart,
        surpriseStart,
        t
      ),
      segments
    );
  };

  const mouthPoints = mouthGeometry(0);

  const mouthId = path(
    "mouth-cavity",
    mouth,
    mouthPoints,
    painted(
      gradient(
        0, -8,
        0, 12,
        [
          [0.00, C.eyeDark],
          [1.00, C.mouth]
        ]
      )
    )
  );

  const tongue = oval(
    "mouth-tongue",
    mouth,
    0,
    6,
    11.6,
    5.1,
    painted(
      gradient(
        0, -2.5,
        0, 2.5,
        [
          [0.00, C.tongueLight],
          [1.00, C.tongue]
        ]
      )
    ),
    {
      opacity: 0.96,
      clipBy: mouthId
    }
  );

  const tongueLight = oval(
    "mouth-tongue-light",
    mouth,
    -1.2,
    5.1,
    4,
    1.3,
    solid(C.tongueLight),
    {
      opacity: 0.67,
      clipBy: mouthId
    }
  );

  // ==========================================================
  // SPIRIT PARTICLES
  //
  // Minimal accents only.
  // Positioned above or below the raised arms.
  //
  // No halo or exterior glow.
  // ==========================================================

  const sparkLeft = g(
    "spark-left",
    "root",
    -108,
    -84,
    0,
    1,
    1,
    0
  );

  const sparkRight = g(
    "spark-right",
    "root",
    107,
    -83,
    0,
    1,
    1,
    0
  );

  const moteLeft = g(
    "mote-left",
    "root",
    -118,
    51,
    0,
    1,
    1,
    0
  );

  const moteRight = g(
    "mote-right",
    "root",
    116,
    27,
    0,
    1,
    1,
    0
  );

  const sparkle = (
    name: string,
    parent: string,
    s: number,
    color: string
  ): void => {
    path(
      name,
      parent,
      [
        smooth(
          0, -s,
          0,
          s * 0.055
        ),

        smooth(
          s * 0.25,
          -s * 0.25,
          45,
          s * 0.19
        ),

        smooth(
          s, 0,
          90,
          s * 0.055
        ),

        smooth(
          s * 0.25,
          s * 0.25,
          135,
          s * 0.19
        ),

        smooth(
          0, s,
          180,
          s * 0.055
        ),

        smooth(
          -s * 0.25,
          s * 0.25,
          225,
          s * 0.19
        ),

        smooth(
          -s, 0,
          270,
          s * 0.055
        ),

        smooth(
          -s * 0.25,
          -s * 0.25,
          315,
          s * 0.19
        )
      ],
      solid(color)
    );
  };

  sparkle(
    "spark-left-shape",
    sparkLeft,
    4.6,
    C.sparkle
  );

  sparkle(
    "spark-right-shape",
    sparkRight,
    4.2,
    C.sparkleWarm
  );

  oval(
    "mote-left-shape",
    moteLeft,
    0,
    0,
    3.8,
    3.8,
    solid(C.sparkle)
  );

  oval(
    "mote-right-shape",
    moteRight,
    0,
    0,
    2.8,
    2.8,
    solid(C.sparkleWarm)
  );

  // ==========================================================
  // PRIMARY FLOATING
  // ==========================================================

  cyclic(
    floating,
    "x",
    floatX
  );

  cyclic(
    floating,
    "y",
    floatY
  );

  cyclic(
    sway,
    "rotation",
    swayAngle
  );

  cyclic(
    deform,
    "scaleY",
    stretch
  );

  // Reciprocal scale preserves approximate volume.

  cyclic(
    deform,
    "scaleX",
    (p) => 1 / stretch(p)
  );

  // ==========================================================
  // SHIVER
  //
  // A brief anticipation, reflex blink, damped oscillation
  // and gradual recovery.
  //
  // Hovering continues independently underneath.
  // ==========================================================

  cyclic(
    shiver,
    "x",
    (p) =>
      1.80 * shiverWave(
        sourceFrame(p)
      ),
    motionSamples
  );

  cyclic(
    shiver,
    "y",
    (p) => {
      const f = sourceFrame(p);

      return (
        0.65 * shiverWave(f, 1.7)
        - 0.75 * startled(f)
      );
    },
    motionSamples
  );

  cyclic(
    shiver,
    "rotation",
    (p) =>
      0.80 * shiverWave(
        sourceFrame(p),
        1.1
      ),
    motionSamples
  );

  cyclic(
    shiver,
    "scaleY",
    shiverScale,
    motionSamples
  );

  cyclic(
    shiver,
    "scaleX",
    (p) => 1 / shiverScale(p),
    motionSamples
  );

  // ==========================================================
  // CUBIC VERTEX DEFORMATION
  //
  // Anchors are transformed by the shared displacement field.
  //
  // Incoming/outgoing control handles are transformed by
  // the local Jacobian of the same field.
  //
  // Collinear tangent handles remain collinear at each
  // sampled pose, preserving smooth shoulder transitions.
  // ==========================================================

  const deformPoint = (
    point: Vec,
    p: number,
    field: Field
  ): Vec =>
    add(
      point,
      field(point.x, point.y, p)
    );

  const transformHandles = (
    anchor: Vec,
    inHandle: Vec,
    outHandle: Vec,
    p: number,
    field: Field
  ): [Vec, Vec] => {
    const epsilon = 0.05;

    const x0 = deformPoint(
      v(anchor.x - epsilon, anchor.y),
      p,
      field
    );

    const x1 = deformPoint(
      v(anchor.x + epsilon, anchor.y),
      p,
      field
    );

    const y0 = deformPoint(
      v(anchor.x, anchor.y - epsilon),
      p,
      field
    );

    const y1 = deformPoint(
      v(anchor.x, anchor.y + epsilon),
      p,
      field
    );

    const jxx =
      (x1.x - x0.x) / (2 * epsilon);

    const jyx =
      (x1.y - x0.y) / (2 * epsilon);

    const jxy =
      (y1.x - y0.x) / (2 * epsilon);

    const jyy =
      (y1.y - y0.y) / (2 * epsilon);

    const apply = (h: Vec): Vec => v(
      jxx * h.x + jxy * h.y,
      jyx * h.x + jyy * h.y
    );

    return [
      apply(inHandle),
      apply(outHandle)
    ];
  };

  const vertexPose = (
    point: Point,
    p: number,
    field: Field
  ): VertexPose => {
    const c = point.cubic;

    if (!c) {
      throw new Error(
        "Ghost: flexible vertex is not cubic"
      );
    }

    const baseInRotation =
      c.inRotation ?? c.rotation + 180;

    const baseOutRotation =
      c.rotation;

    const inHandle = handleVector(
      baseInRotation,
      c.inDistance ?? c.distance ?? 0
    );

    const outHandle = handleVector(
      baseOutRotation,
      c.outDistance ?? c.distance ?? 0
    );

    const anchor = deformPoint(
      point,
      p,
      field
    );

    const [ih, oh] = transformHandles(
      point,
      inHandle,
      outHandle,
      p,
      field
    );

    const inDistance = length(ih);
    const outDistance = length(oh);

    return {
      x: anchor.x,
      y: anchor.y,

      inRotation:
        inDistance > 1e-8
          ? unwrapAngle(
              angle(ih),
              baseInRotation
            )
          : baseInRotation,

      outRotation:
        outDistance > 1e-8
          ? unwrapAngle(
              angle(oh),
              baseOutRotation
            )
          : baseOutRotation,

      inDistance,
      outDistance
    };
  };

  const rawVertexPose = (
    point: Point,
    reference: Point
  ): VertexPose => {
    const c = point.cubic;
    const base = reference.cubic;

    if (!c || !base) {
      throw new Error(
        "Ghost: invalid morph vertex"
      );
    }

    return {
      x: point.x,
      y: point.y,

      inRotation: unwrapAngle(
        c.inRotation ?? c.rotation + 180,
        base.inRotation ??
          base.rotation + 180
      ),

      outRotation: unwrapAngle(
        c.rotation,
        base.rotation
      ),

      inDistance:
        c.inDistance ?? c.distance ?? 0,

      outDistance:
        c.outDistance ?? c.distance ?? 0
    };
  };

  const vertexProperties = [
    "x",
    "y",
    "inRotation",
    "outRotation",
    "inDistance",
    "outDistance"
  ] as const;

  const resolveVertex = (
    target: string
  ): Point | undefined => {
    const match =
      /^(.*)#p(\d+)_(\d+)$/.exec(target);

    if (!match) {
      return undefined;
    }

    const shape = shapeNodes.get(match[1]);

    if (!shape) {
      return undefined;
    }

    const subpathIndex = Number(match[2]);
    const vertexIndex = Number(match[3]);

    if (shape.subpaths) {
      return shape
        .subpaths[subpathIndex]
        ?.points[vertexIndex];
    }

    if (subpathIndex !== 0) {
      return undefined;
    }

    return shape.points?.[vertexIndex];
  };

  const applyVertexPose = (
    point: Point,
    pose: VertexPose
  ): void => {
    point.x = round(pose.x);
    point.y = round(pose.y);

    point.cubic = {
      rotation: round(pose.outRotation),
      inRotation: round(pose.inRotation),
      inDistance: round(pose.inDistance),
      outDistance: round(pose.outDistance)
    };

    delete point.radius;
  };

  const animateVertex = (
    target: string,
    poseAt: (p: number) => VertexPose,
    sampleFrames: number[]
  ): void => {
    const actual = resolveVertex(target);

    if (!actual) {
      throw new Error(
        `Ghost: missing vertex ${target}`
      );
    }

    applyVertexPose(
      actual,
      poseAt(0)
    );

    for (const property of vertexProperties) {
      let min = Infinity;
      let max = -Infinity;

      for (const f of sampleFrames) {
        const value =
          poseAt(phaseAt(f))[property];

        min = Math.min(min, value);
        max = Math.max(max, value);
      }

      // Omit genuinely constant properties.
      // Body fill and outline use identical thresholds.

      if (max - min < 0.00001) {
        continue;
      }

      cyclic(
        target,
        property,
        (p) => poseAt(p)[property],
        sampleFrames
      );
    }
  };

  for (const item of flexiblePaths) {
    for (
      let index = 0;
      index < item.points.length;
      index++
    ) {
      const point = item.points[index];

      const target =
        `${item.target}#p0_${index}`;

      const cache =
        new Map<number, VertexPose>();

      const poseAt = (
        p: number
      ): VertexPose => {
        const key = Math.round(
          p * 100000000
        );

        const existing = cache.get(key);

        if (existing) {
          return existing;
        }

        const pose = vertexPose(
          point,
          p,
          item.field
        );

        cache.set(key, pose);

        return pose;
      };

      animateVertex(
        target,
        poseAt,
        motionSamples
      );
    }
  }

  // ==========================================================
  // FACE FOLLOW-THROUGH
  //
  // Small motion relative to the main body.
  // All facial components share the same face transform.
  // ==========================================================

  cyclic(
    face,
    "x",
    (p) =>
      0.42 * Math.sin(p - 0.87),
    uniformSamples(12)
  );

  cyclic(
    face,
    "y",
    (p) =>
      -15
      + 0.68 * Math.sin(
        2 * p - 1.06
      ),
    uniformSamples(12)
  );

  cyclic(
    face,
    "rotation",
    (p) =>
      -0.28 * Math.sin(
        2 * p - 0.54
      ),
    uniformSamples(12)
  );

  // ==========================================================
  // GAZE
  // ==========================================================

  const gazeX: MotionKey[] = [
    [0, 0, EASE.hold],

    [26, 0, EASE.decelerate],
    [32, -1.65, EASE.settle],
    [38, -1.45, EASE.hold],
    [61, -1.45, EASE.smooth],
    [71, 0, EASE.hold],

    [105, 0, EASE.decelerate],
    [113, 1.55, EASE.settle],
    [120, 1.35, EASE.hold],
    [133, 1.35, EASE.smooth],
    [145, 0, EASE.hold],

    [201, 0, EASE.decelerate],
    [209, 0.85, EASE.hold],
    [225, 0.85, EASE.smooth],
    [239, 0, EASE.hold],

    [288, 0]
  ];

  const gazeY: MotionKey[] = [
    [0, 0, EASE.hold],

    [26, 0, EASE.decelerate],
    [34, -0.85, EASE.hold],
    [61, -0.85, EASE.smooth],
    [71, 0, EASE.hold],

    [105, 0, EASE.decelerate],
    [115, -0.35, EASE.hold],
    [133, -0.35, EASE.smooth],
    [145, 0.55, EASE.settle],
    [172, 0, EASE.hold],

    [201, 0, EASE.decelerate],
    [210, -0.65, EASE.hold],
    [225, -0.65, EASE.smooth],
    [239, 0, EASE.hold],

    [288, 0]
  ];

  for (const pupil of [
    pupilLeft,
    pupilRight
  ]) {
    tr(
      pupil,
      "x",
      gazeX
    );

    tr(
      pupil,
      "y",
      gazeY
    );
  }

  for (const [target, baseX] of [
    [eyePositionLeft, -29],
    [eyePositionRight, 29]
  ] as const) {
    tr(
      target,
      "x",
      gazeX.map(
        ([f, value, easing]): MotionKey => [
          f,
          baseX + value * 0.68,
          easing
        ]
      )
    );

    tr(
      target,
      "y",
      gazeY.map(
        ([f, value, easing]): MotionKey => [
          f,
          -5 + value * 0.42,
          easing
        ]
      )
    );
  }

  // ==========================================================
  // BLINKING
  //
  // Three separate blinks:
  //
  // 54–72:
  //   relaxed natural blink
  //
  // 135–170:
  //   reflex blink and surprised recovery
  //
  // 224–244:
  //   relaxed recovery blink
  //
  // Closure is faster than reopening.
  // The right eye follows the left by one base frame.
  // ==========================================================

  const blinkKeys = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [54 + delay, 1, EASE.close],
    [57 + delay, 0.42, EASE.accelerate],
    [60 + delay, 0.055, EASE.hold],
    [62 + delay, 0.055, EASE.open],
    [66 + delay, 0.76, EASE.settle],
    [72 + delay, 1, EASE.hold],

    [135 + delay, 1, EASE.close],
    [138 + delay, 0.32, EASE.accelerate],
    [141 + delay, 0.045, EASE.hold],
    [143 + delay, 0.045, EASE.open],
    [149 + delay, 1.04, EASE.settle],
    [154 + delay, 1.09, EASE.smooth],
    [170 + delay, 1, EASE.hold],

    [224 + delay, 1, EASE.close],
    [227 + delay, 0.43, EASE.accelerate],
    [230 + delay, 0.055, EASE.hold],
    [232 + delay, 0.055, EASE.open],
    [237 + delay, 0.76, EASE.settle],
    [244 + delay, 1, EASE.hold],

    [288, 1]
  ];

  const blinkWidth = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [54 + delay, 1, EASE.smooth],
    [60 + delay, 1.045, EASE.hold],
    [62 + delay, 1.045, EASE.open],
    [72 + delay, 1, EASE.hold],

    [135 + delay, 1, EASE.smooth],
    [141 + delay, 1.045, EASE.hold],
    [143 + delay, 1.045, EASE.open],
    [154 + delay, 0.975, EASE.settle],
    [170 + delay, 1, EASE.hold],

    [224 + delay, 1, EASE.smooth],
    [230 + delay, 1.045, EASE.hold],
    [232 + delay, 1.045, EASE.open],
    [244 + delay, 1, EASE.hold],

    [288, 1]
  ];

  const openEyeOpacity = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [57 + delay, 1, EASE.smooth],
    [60 + delay, 0, EASE.hold],
    [62 + delay, 0, EASE.open],
    [65 + delay, 1, EASE.hold],

    [138 + delay, 1, EASE.smooth],
    [141 + delay, 0, EASE.hold],
    [143 + delay, 0, EASE.open],
    [148 + delay, 1, EASE.hold],

    [227 + delay, 1, EASE.smooth],
    [230 + delay, 0, EASE.hold],
    [232 + delay, 0, EASE.open],
    [236 + delay, 1, EASE.hold],

    [288, 1]
  ];

  for (const [eye, lid, delay] of [
    [eyeLeft, lidLeft, 0],
    [eyeRight, lidRight, 1]
  ] as const) {
    tr(
      eye,
      "scaleY",
      blinkKeys(delay)
    );

    tr(
      eye,
      "scaleX",
      blinkWidth(delay)
    );

    const opacity = openEyeOpacity(delay);

    tr(
      eye,
      "opacity",
      opacity
    );

    tr(
      lid,
      "opacity",
      opacity.map(
        ([f, value, easing]): MotionKey => [
          f,
          1 - value,
          easing
        ]
      )
    );
  }

  const reflectionKeys = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [55 + delay, 1, EASE.accelerate],
    [59 + delay, 0, EASE.hold],
    [63 + delay, 0, EASE.open],
    [69 + delay, 1, EASE.hold],

    [136 + delay, 1, EASE.accelerate],
    [140 + delay, 0, EASE.hold],
    [144 + delay, 0, EASE.open],
    [151 + delay, 1, EASE.hold],

    [225 + delay, 1, EASE.accelerate],
    [229 + delay, 0, EASE.hold],
    [233 + delay, 0, EASE.open],
    [241 + delay, 1, EASE.hold],

    [288, 1]
  ];

  for (const reflection of reflectionShapes) {
    tr(
      reflection.target,
      "opacity",
      reflectionKeys(reflection.delay).map(
        ([f, value, easing]): MotionKey => [
          f,
          value * reflection.opacity,
          easing
        ]
      )
    );
  }

  // ==========================================================
  // BROW EXPRESSIONS
  //
  // Curious lift before first blink.
  // Asymmetric startled expression.
  // Slow relaxation after the shiver.
  // ==========================================================

  for (const [brow, side, delay] of [
    [browLeft, -1, 0],
    [browRight, 1, 3]
  ] as const) {
    tr(
      brow,
      "rotation",
      [
        [0, 0, EASE.hold],

        [25 + delay, 0, EASE.smooth],
        [
          37 + delay,
          side * 3.8,
          EASE.settle
        ],
        [
          51 + delay,
          side * 2.1,
          EASE.smooth
        ],
        [75 + delay, 0, EASE.hold],

        [121 + delay, 0, EASE.smooth],
        [
          136 + delay,
          side * 9.8,
          EASE.decelerate
        ],
        [
          149 + delay,
          side * 7,
          EASE.smooth
        ],
        [
          167 + delay,
          side * 3.6,
          EASE.settle
        ],
        [196 + delay, 0, EASE.hold],

        [213 + delay, 0, EASE.smooth],
        [
          224 + delay,
          side * 2.6,
          EASE.settle
        ],
        [246 + delay, 0, EASE.hold],

        [288, 0]
      ]
    );

    tr(
      brow,
      "y",
      [
        [0, -34, EASE.hold],

        [25 + delay, -34, EASE.smooth],
        [
          37 + delay,
          side < 0 ? -36.1 : -35.2,
          EASE.settle
        ],
        [75 + delay, -34, EASE.hold],

        [121 + delay, -34, EASE.smooth],
        [
          137 + delay,
          side < 0 ? -38.8 : -38.2,
          EASE.decelerate
        ],
        [
          151 + delay,
          -37.2,
          EASE.smooth
        ],
        [
          174 + delay,
          -35,
          EASE.settle
        ],
        [196 + delay, -34, EASE.hold],

        [288, -34]
      ]
    );
  }

  // ==========================================================
  // MOUTH ANIMATION
  // ==========================================================

  const surpriseAmount = (
    p: number
  ): number => {
    const f = sourceFrame(p);

    return (
      smootherstep((f - 123) / 15)
      * (
        1 - smootherstep(
          (f - 157) / 35
        )
      )
    );
  };

  const mouthCache =
    new Map<number, Point[]>();

  const mouthPointsAt = (
    p: number
  ): Point[] => {
    const key = Math.round(
      p * 100000000
    );

    const cached = mouthCache.get(key);

    if (cached) {
      return cached;
    }

    const points = mouthGeometry(
      surpriseAmount(p)
    );

    mouthCache.set(key, points);

    return points;
  };

  for (
    let i = 0;
    i < mouthPoints.length;
    i++
  ) {
    animateVertex(
      `${mouthId}#p0_${i}`,
      (p) =>
        rawVertexPose(
          mouthPointsAt(p)[i],
          mouthPoints[i]
        ),
      motionSamples
    );
  }

  cyclic(
    mouth,
    "scaleX",
    (p) =>
      1
      + 0.035 * Math.sin(2 * p - 0.2)
      + 0.022 * shiverWave(
        sourceFrame(p),
        2
      ),
    motionSamples
  );

  cyclic(
    mouth,
    "scaleY",
    (p) =>
      1
      - 0.020 * Math.sin(2 * p - 0.2)
      + 0.035 * startled(
        sourceFrame(p)
      )
      + 0.022 * shiverWave(
        sourceFrame(p),
        3
      ),
    motionSamples
  );

  cyclic(
    mouth,
    "y",
    (p) =>
      23 + 1.6 * surpriseAmount(p),
    motionSamples
  );

  cyclic(
    tongue,
    "scaleX",
    (p) =>
      lerp(
        1,
        8.3 / 11.6,
        surpriseAmount(p)
      ),
    motionSamples
  );

  cyclic(
    tongue,
    "scaleY",
    (p) =>
      lerp(
        1,
        6 / 5.1,
        surpriseAmount(p)
      ),
    motionSamples
  );

  cyclic(
    tongue,
    "y",
    (p) =>
      lerp(
        6,
        7.8,
        surpriseAmount(p)
      ),
    motionSamples
  );

  cyclic(
    tongue,
    "opacity",
    (p) =>
      lerp(
        0.96,
        0.85,
        surpriseAmount(p)
      ),
    motionSamples
  );

  cyclic(
    tongueLight,
    "y",
    (p) =>
      lerp(
        5.1,
        6.4,
        surpriseAmount(p)
      ),
    motionSamples
  );

  cyclic(
    tongueLight,
    "opacity",
    (p) =>
      lerp(
        0.67,
        0.18,
        surpriseAmount(p)
      ),
    motionSamples
  );

  // ==========================================================
  // CHEEK RESPONSE
  // ==========================================================

  for (const [target, delay] of [
    [cheekLeft, 0],
    [cheekRight, 2]
  ] as const) {
    tr(
      target,
      "y",
      [
        [0, 15, EASE.hold],

        [126 + delay, 15, EASE.smooth],
        [
          144 + delay,
          13.6,
          EASE.decelerate
        ],
        [
          163 + delay,
          14.1,
          EASE.settle
        ],
        [196 + delay, 15, EASE.hold],

        [288, 15]
      ]
    );

    tr(
      target,
      "scaleY",
      [
        [0, 1, EASE.hold],

        [126 + delay, 1, EASE.smooth],
        [
          144 + delay,
          0.91,
          EASE.decelerate
        ],
        [
          164 + delay,
          0.96,
          EASE.settle
        ],
        [196 + delay, 1, EASE.hold],

        [288, 1]
      ]
    );
  }

  for (const target of cheekCoreIds) {
    tr(
      target,
      "opacity",
      [
        [0, 0.75, EASE.hold],

        [128, 0.75, EASE.smooth],
        [148, 0.92, EASE.decelerate],
        [178, 0.85, EASE.settle],
        [211, 0.75, EASE.hold],

        [288, 0.75]
      ]
    );
  }

  // ==========================================================
  // SHADOW ANIMATION
  //
  // Higher ghost:
  // broad and soft shadow.
  //
  // Lower ghost:
  // narrower and denser shadow.
  //
  // Ground Y remains fixed.
  // ==========================================================

  const altitude = (
    p: number
  ): number => clamp(
    (-floatY(p) + 2) / 14,
    0,
    1
  );

  cyclic(
    shadow,
    "x",
    (p) => floatX(p) * 0.86
  );

  cyclic(
    shadow,
    "scaleX",
    (p) =>
      0.93 + 0.15 * altitude(p)
  );

  cyclic(
    shadow,
    "scaleY",
    (p) =>
      0.94 + 0.10 * altitude(p)
  );

  cyclic(
    shadow,
    "opacity",
    (p) =>
      0.98 - 0.24 * altitude(p)
  );

  // ==========================================================
  // SUBTLE INTERNAL LIGHT RESPONSE
  // ==========================================================

  cyclic(
    crownHighlight,
    "opacity",
    (p) =>
      0.88
      + 0.035 * Math.sin(
        2 * p - 0.38
      ),
    uniformSamples(12)
  );

  cyclic(
    bounceId,
    "opacity",
    (p) =>
      0.76
      + 0.045 * Math.sin(
        2 * p - 1.22
      ),
    uniformSamples(12)
  );

  cyclic(
    sideShadeId,
    "opacity",
    (p) =>
      0.84
      + 0.025 * Math.sin(
        2 * p - 0.90
      ),
    uniformSamples(12)
  );

  // ==========================================================
  // PARTICLE ANIMATION
  //
  // Each particle resets position only while invisible.
  // All tracks close at their original values.
  // ==========================================================

  const particle = (
    target: string,
    x: number,
    y: number,
    start: number,
    end: number,
    rise: number,
    drift: number,
    peak: number,
    baseRotation = 0
  ): void => {
    const span = end - start;

    const fadeIn =
      Math.round(start + span * 0.25);

    const fadeOut =
      Math.round(start + span * 0.68);

    const reset = end + 3;

    tr(
      target,
      "opacity",
      [
        [0, 0, EASE.hold],
        [start, 0, EASE.decelerate],
        [fadeIn, peak, EASE.smooth],
        [
          fadeOut,
          peak * 0.62,
          EASE.accelerate
        ],
        [end, 0, EASE.hold],
        [288, 0]
      ]
    );

    tr(
      target,
      "x",
      [
        [0, x, EASE.hold],
        [start, x, EASE.smooth],
        [end, x + drift, EASE.hold],
        [reset, x, EASE.hold],
        [288, x]
      ]
    );

    tr(
      target,
      "y",
      [
        [0, y, EASE.hold],
        [start, y, EASE.smooth],
        [end, y - rise, EASE.hold],
        [reset, y, EASE.hold],
        [288, y]
      ]
    );

    tr(
      target,
      "rotation",
      [
        [0, baseRotation, EASE.hold],
        [start, baseRotation, EASE.smooth],
        [
          end,
          baseRotation + 24,
          EASE.hold
        ],
        [reset, baseRotation, EASE.hold],
        [288, baseRotation]
      ]
    );

    const scaleKeys: MotionKey[] = [
      [0, 0.48, EASE.hold],
      [start, 0.48, EASE.decelerate],
      [fadeIn, 1, EASE.settle],
      [fadeOut, 0.79, EASE.smooth],
      [end, 0.32, EASE.hold],
      [reset, 0.48, EASE.hold],
      [288, 0.48]
    ];

    tr(
      target,
      "scaleX",
      scaleKeys
    );

    tr(
      target,
      "scaleY",
      scaleKeys
    );
  };

  particle(
    sparkLeft,
    -108,
    -84,
    12,
    98,
    16,
    -1,
    0.80,
    -12
  );

  particle(
    sparkRight,
    107,
    -83,
    181,
    265,
    15,
    2,
    0.81,
    9
  );

  particle(
    moteLeft,
    -118,
    51,
    34,
    153,
    20,
    1,
    0.63
  );

  particle(
    moteRight,
    116,
    27,
    105,
    194,
    13,
    1,
    0.52
  );

  // ==========================================================
  // FRAME-ZERO SYNCHRONIZATION
  //
  // Static geometry must match the first animation frame.
  //
  // This prevents the character jumping when idle playback
  // begins after the artboard has already been displayed.
  // ==========================================================

  for (const track of tracks) {
    const first = track.keyframes[0];

    if (
      !first ||
      first.frame !== 0 ||
      typeof first.value !== "number"
    ) {
      throw new Error(
        `Ghost: invalid initial key ${track.target}`
      );
    }

    const value = first.value;

    if (track.target.includes("#p")) {
      const point = resolveVertex(
        track.target
      );

      if (!point || !point.cubic) {
        throw new Error(
          `Ghost: unresolved vertex ${track.target}`
        );
      }

      switch (track.property) {
        case "x":
          point.x = value;
          break;

        case "y":
          point.y = value;
          break;

        case "inRotation":
          point.cubic.inRotation = value;
          break;

        case "outRotation":
          point.cubic.rotation = value;
          break;

        case "inDistance":
          point.cubic.inDistance = value;
          break;

        case "outDistance":
          point.cubic.outDistance = value;
          break;

        case "distance":
          point.cubic.distance = value;
          break;

        default:
          throw new Error(
            `Ghost: invalid vertex property ${track.property}`
          );
      }

      continue;
    }

    const node = nodes.get(track.target);

    if (!node) {
      throw new Error(
        `Ghost: unresolved node ${track.target}`
      );
    }

    switch (track.property) {
      case "x":
        node.x = value;
        break;

      case "y":
        node.y = value;
        break;

      case "rotation":
        node.rotation = value;
        break;

      case "scaleX":
        node.scaleX = value;
        break;

      case "scaleY":
        node.scaleY = value;
        break;

      case "opacity":
        node.opacity = value;
        break;

      case "width": {
        const shape = shapeNodes.get(
          track.target
        );

        if (!shape) {
          throw new Error(
            "Ghost: width target is not a shape"
          );
        }

        shape.width = value;
        break;
      }

      case "height": {
        const shape = shapeNodes.get(
          track.target
        );

        if (!shape) {
          throw new Error(
            "Ghost: height target is not a shape"
          );
        }

        shape.height = value;
        break;
      }

      default:
        throw new Error(
          `Ghost: unsupported property ${track.property}`
        );
    }
  }

  // ==========================================================
  // HEIGHT DIAGNOSTIC
  //
  // Requirement:
  // Character bounding-box height / canvas height >= 0.55.
  //
  // No filled-area calculation.
  // No shadow or particle contribution.
  //
  // Evaluate sampled cubic geometry over the full loop.
  // The diagnostic uses the nominal 256-unit coordinate
  // system and assumes the caller's root has unit scale.
  //
  // This is a geometric approximation, not a raster test.
  // ==========================================================

  const nominalHeight = 256;
  const requiredHeightRatio = 0.55;

  let minimumHeightRatio = Infinity;

  for (
    let f = 0;
    f <= BASE_DURATION;
    f += 3
  ) {
    const p = phaseAt(f);

    const animatedPoints = bodyPoints.map(
      (point): Point => {
        const pose = vertexPose(
          point,
          p,
          bodyField
        );

        return {
          x: pose.x,
          y: pose.y,
          cubic: {
            rotation: pose.outRotation,
            inRotation: pose.inRotation,
            inDistance: pose.inDistance,
            outDistance: pose.outDistance
          }
        };
      }
    );

    const samples = sampleContour(
      animatedPoints,
      16
    );

    const sy =
      stretch(p) * shiverScale(p);

    const sx = 1 / sy;

    const rotation = (
      swayAngle(p)
      + 0.80 * shiverWave(f, 1.1)
    ) * DEG;

    const c = Math.cos(rotation);
    const s = Math.sin(rotation);

    let minY = Infinity;
    let maxY = -Infinity;

    for (const point of samples) {
      const y =
        point.x * sx * s
        + point.y * sy * c;

      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }

    const heightRatio =
      (maxY - minY) / nominalHeight;

    minimumHeightRatio = Math.min(
      minimumHeightRatio,
      heightRatio
    );
  }

  if (
    !Number.isFinite(minimumHeightRatio) ||
    minimumHeightRatio < requiredHeightRatio
  ) {
    throw new Error(
      "Ghost: character height below 55%"
    );
  }

  // ==========================================================
  // ARM GEOMETRY DIAGNOSTIC
  //
  // Confirm that the authored arm span is not reduced
  // to a small rounded protrusion.
  //
  // Each arm's exposed contour is defined directly by its
  // root, tip and outer edge, with no overlapping body.
  //
  // The diagnostic uses the undeformed anchor geometry.
  // ==========================================================

  const rightUpperRoot = bodyPoints[3];
  const rightTip = bodyPoints[5];
  const rightLowerRoot = bodyPoints[8];

  const leftLowerRoot = bodyPoints[17];
  const leftTip = bodyPoints[20];
  const leftUpperRoot = bodyPoints[22];

  const rightArmSpan = length(
    sub(rightTip, rightLowerRoot)
  );

  const leftArmSpan = length(
    sub(leftTip, leftLowerRoot)
  );

  const rightArmExtension =
    rightTip.x - rightUpperRoot.x;

  const leftArmExtension =
    leftUpperRoot.x - leftTip.x;

  if (
    rightArmSpan < 45 ||
    leftArmSpan < 45 ||
    rightArmExtension < 25 ||
    leftArmExtension < 25
  ) {
    throw new Error(
      "Ghost: raised arms are undersized"
    );
  }

  // ==========================================================
  // BODY FILL / OUTLINE CONSISTENCY
  //
  // Both paths must be geometrically identical.
  //
  // Their deformation fields and sampling schedules are
  // identical by construction.
  // ==========================================================

  const actualBody =
    shapeNodes.get(bodyId)?.points;

  const actualOutline =
    shapeNodes.get(outlineId)?.points;

  if (
    !actualBody ||
    !actualOutline ||
    actualBody.length !== actualOutline.length
  ) {
    throw new Error(
      "Ghost: body/outline topology mismatch"
    );
  }

  for (let i = 0; i < actualBody.length; i++) {
    const a = actualBody[i];
    const b = actualOutline[i];

    if (
      Math.abs(a.x - b.x) > 1e-5 ||
      Math.abs(a.y - b.y) > 1e-5
    ) {
      throw new Error(
        "Ghost: body/outline anchor mismatch"
      );
    }

    if (!a.cubic || !b.cubic) {
      throw new Error(
        "Ghost: missing cubic contour handles"
      );
    }

    const ac = a.cubic;
    const bc = b.cubic;

    if (
      Math.abs(
        ac.rotation - bc.rotation
      ) > 1e-5 ||
      Math.abs(
        (ac.inRotation ?? 0)
        - (bc.inRotation ?? 0)
      ) > 1e-5 ||
      Math.abs(
        (ac.inDistance ?? 0)
        - (bc.inDistance ?? 0)
      ) > 1e-5 ||
      Math.abs(
        (ac.outDistance ?? 0)
        - (bc.outDistance ?? 0)
      ) > 1e-5
    ) {
      throw new Error(
        "Ghost: body/outline handle mismatch"
      );
    }
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================

  if (duration < 240 || duration > 300) {
    throw new Error(
      "Ghost: invalid animation duration"
    );
  }

  for (const node of nodes.values()) {
    for (const value of [
      node.x,
      node.y,
      node.rotation,
      node.scaleX,
      node.scaleY,
      node.opacity
    ]) {
      if (
        value !== undefined &&
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Ghost: invalid transform ${node.id}`
        );
      }
    }

    if (
      node.opacity !== undefined &&
      (
        node.opacity < 0 ||
        node.opacity > 1
      )
    ) {
      throw new Error(
        `Ghost: invalid opacity ${node.id}`
      );
    }

    if (
      (
        node.scaleX !== undefined &&
        node.scaleX <= 0
      ) ||
      (
        node.scaleY !== undefined &&
        node.scaleY <= 0
      )
    ) {
      throw new Error(
        `Ghost: invalid scale ${node.id}`
      );
    }
  }

  for (const group of groups) {
    if (
      nodes.has(group.id) &&
      group.parent &&
      group.parent !== "root" &&
      !occupiedIds.has(group.parent)
    ) {
      throw new Error(
        `Ghost: missing group parent ${group.parent}`
      );
    }
  }

  for (const shape of shapeNodes.values()) {
    if (
      shape.parent &&
      shape.parent !== "root" &&
      !occupiedIds.has(shape.parent)
    ) {
      throw new Error(
        `Ghost: missing shape parent ${shape.parent}`
      );
    }

    if (
      shape.clipBy &&
      !shapeNodes.has(shape.clipBy)
    ) {
      throw new Error(
        `Ghost: missing clip source ${shape.clipBy}`
      );
    }

    if (shape.type === "ellipse") {
      if (
        shape.width === undefined ||
        shape.height === undefined ||
        !Number.isFinite(shape.width) ||
        !Number.isFinite(shape.height) ||
        shape.width <= 0 ||
        shape.height <= 0
      ) {
        throw new Error(
          `Ghost: invalid ellipse ${shape.id}`
        );
      }
    }

    if (
      shape.stroke &&
      (
        !Number.isFinite(
          shape.stroke.thickness
        ) ||
        shape.stroke.thickness <= 0
      )
    ) {
      throw new Error(
        `Ghost: invalid stroke ${shape.id}`
      );
    }

    const paths = shape.subpaths
      ? shape.subpaths.map(
          (subpath) => subpath.points
        )
      : shape.points
        ? [shape.points]
        : [];

    for (const points of paths) {
      if (points.length < 2) {
        throw new Error(
          `Ghost: insufficient vertices ${shape.id}`
        );
      }

      for (const point of points) {
        if (
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y)
        ) {
          throw new Error(
            `Ghost: invalid vertex ${shape.id}`
          );
        }

        if (!point.cubic) {
          throw new Error(
            `Ghost: non-cubic path ${shape.id}`
          );
        }

        const c = point.cubic;

        if (
          !Number.isFinite(c.rotation) ||
          (
            c.inRotation !== undefined &&
            !Number.isFinite(c.inRotation)
          )
        ) {
          throw new Error(
            `Ghost: invalid handle angle ${shape.id}`
          );
        }

        for (const distance of [
          c.distance,
          c.inDistance,
          c.outDistance
        ]) {
          if (
            distance !== undefined &&
            (
              !Number.isFinite(distance) ||
              distance < 0
            )
          ) {
            throw new Error(
              `Ghost: invalid handle length ${shape.id}`
            );
          }
        }
      }
    }

    if (shape.fill?.gradient) {
      let previous = -Infinity;

      for (
        const stop of shape.fill.gradient.stops
      ) {
        const position = stop.position ?? 0;

        if (
          !Number.isFinite(position) ||
          position < 0 ||
          position > 1 ||
          position < previous
        ) {
          throw new Error(
            `Ghost: invalid gradient ${shape.id}`
          );
        }

        previous = position;
      }
    }
  }

  // ==========================================================
  // ANIMATION VALIDATION
  //
  // Check:
  // - Valid targets
  // - Strictly increasing integer frames
  // - Finite values
  // - Valid opacity and dimensions
  // - Valid cubic handles
  // - Identical first/last values
  // - Valid custom Bézier easing
  // ==========================================================

  for (const track of tracks) {
    const keys = track.keyframes;

    const label =
      `${track.target}.${track.property}`;

    if (keys.length < 2) {
      throw new Error(
        `Ghost: insufficient keys ${label}`
      );
    }

    if (track.target.includes("#p")) {
      if (!resolveVertex(track.target)) {
        throw new Error(
          `Ghost: invalid vertex target ${label}`
        );
      }
    } else if (!nodes.has(track.target)) {
      throw new Error(
        `Ghost: invalid node target ${label}`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Ghost: invalid loop bounds ${label}`
      );
    }

    if (
      typeof first.value !== "number" ||
      typeof last.value !== "number" ||
      Math.abs(first.value - last.value) > 1e-6
    ) {
      throw new Error(
        `Ghost: discontinuous loop ${label}`
      );
    }

    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];

      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Ghost: invalid frame ${label}`
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1].frame
      ) {
        throw new Error(
          `Ghost: unordered keys ${label}`
        );
      }

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Ghost: invalid value ${label}`
        );
      }

      if (
        track.property === "opacity" &&
        (
          key.value < 0 ||
          key.value > 1
        )
      ) {
        throw new Error(
          `Ghost: invalid animated opacity ${label}`
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY" ||
          track.property === "width" ||
          track.property === "height"
        ) &&
        key.value <= 0
      ) {
        throw new Error(
          `Ghost: invalid animated dimension ${label}`
        );
      }

      if (
        (
          track.property === "distance" ||
          track.property === "inDistance" ||
          track.property === "outDistance"
        ) &&
        key.value < 0
      ) {
        throw new Error(
          `Ghost: invalid animated handle ${label}`
        );
      }

      if (Array.isArray(key.easing)) {
        if (
          key.easing.length !== 4 ||
          !key.easing.every(
            (n) => Number.isFinite(n)
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `Ghost: invalid easing ${label}`
          );
        }
      }
    }
  }

  // ==========================================================
  // FINAL ANIMATION
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
