// rive-mcp by ODU33104. Original vector ghost.
// See LICENSE and AGENTS.md.
//
// Ghost r6 — Soft Spirit
//
// Based on:
// ODU33104/rive-mcp
// chars-wip/src/chars/ghost.ts
// Commit: f41ff8d
// Blob: 04e34139dcdf4ffbd6d2dd847d2288f8dff85b46
//
// Changes from r5:
// - Restore a continuously rounded crown.
// - Preserve long, exposed, raised arms.
// - Replace pointed arm tips with rounded mitten-like ends.
// - Soften concave shoulder transitions.
// - Maintain a single continuous cubic silhouette.
// - Improve arm volume and reflected light.
// - Replace layered elliptical shadows with radial gradients.
// - Preserve porcelain, mint and lavender art direction.
// - Improve asymmetric arm and hem follow-through.
// - Maintain continuous mouth morphing and glossy eyes.
// - Preserve fast closure and slower reopening of eyelids.
// - Synchronize static geometry with the first animation frame.
// - Validate character height instead of occupied pixel area.
//
// Integration:
// - Only type imports from ../rivWriter.js.
// - Character-specific colors intentionally override pal.
// - All helpers are contained in this file.
// - Nominal canvas: 256 x 256.
// - Animation: 240–300 frames, 60 fps.
// - Vertex targets: <shapeId>#p0_<pointIndex>.
//
// Actual r6 runtime rendering and repository compilation
// have not yet been verified.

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
// GEOMETRY UTILITIES
// ============================================================

function clamp(
  value: number,
  min: number,
  max: number
): number {
  return Math.max(min, Math.min(max, value));
}

function round(value: number): number {
  return Math.round(value * 100000) / 100000;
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

function smootherstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function handleVector(
  rotation: number,
  distance: number
): Vec {
  const radians = rotation * DEG;

  return v(
    Math.cos(radians) * distance,
    Math.sin(radians) * distance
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
  return points.map((point) => ({
    ...point,
    ...(point.cubic
      ? {
          cubic: {
            ...point.cubic
          }
        }
      : {})
  }));
}

// A tangent-continuous cubic vertex.
//
// Incoming and outgoing handles share one tangent direction.
// Handle lengths can differ independently.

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

// Convert explicitly authored cubic Bézier segments to
// detached cubic vertices.
//
// No straight-vertex corner-radius approximation is used.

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
    ...segments.map((segment) => segment[2])
  ];

  if (closed) {
    const last = anchors[anchors.length - 1];

    if (
      Math.abs(last.x - start.x) > 1e-6 ||
      Math.abs(last.y - start.y) > 1e-6
    ) {
      throw new Error(
        "Ghost: closed contour must return to its start"
      );
    }

    anchors.pop();
  }

  return anchors.map((anchor, index): Point => {
    const incoming =
      index > 0
        ? segments[index - 1]
        : closed
          ? segments[segments.length - 1]
          : undefined;

    const outgoing =
      index < segments.length
        ? segments[index]
        : undefined;

    const ih = incoming
      ? sub(incoming[1], anchor)
      : v(0, 0);

    const oh = outgoing
      ? sub(outgoing[0], anchor)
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
      x: anchor.x,
      y: anchor.y,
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
  return points.map((point): Point => ({
    ...point,
    x: -point.x,
    ...(point.cubic
      ? {
          cubic: {
            ...point.cubic,
            rotation: 180 - point.cubic.rotation,
            ...(point.cubic.inRotation !== undefined
              ? {
                  inRotation:
                    180 - point.cubic.inRotation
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
  resolution = 24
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
// PAINT UTILITIES
// ============================================================

function alpha(
  color: string,
  opacity: number
): string {
  const a = Math.round(
    clamp(opacity, 0, 1) * 255
  );

  return (
    "#" +
    a.toString(16).padStart(2, "0") +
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
    start: {
      x: x1,
      y: y1
    },
    end: {
      x: x2,
      y: y2
    },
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
// CUBIC DEFORMATION UTILITIES
// ============================================================

// Transform the control handles using the local Jacobian
// of the same displacement field used for the anchor.
//
// A pair of collinear control handles remains collinear
// under the local linear transform. This preserves tangent
// continuity around the crown, arms and hanging hem.

function deformVertex(
  point: Point,
  phase: number,
  field: Field
): VertexPose {
  const cubic = point.cubic;

  if (!cubic) {
    throw new Error(
      "Ghost: deformation requires cubic vertices"
    );
  }

  const baseInRotation =
    cubic.inRotation ??
    cubic.rotation + 180;

  const baseOutRotation =
    cubic.rotation;

  const ih = handleVector(
    baseInRotation,
    cubic.inDistance ??
      cubic.distance ??
      0
  );

  const oh = handleVector(
    baseOutRotation,
    cubic.outDistance ??
      cubic.distance ??
      0
  );

  const map = (
    x: number,
    y: number
  ): Vec => add(
    v(x, y),
    field(x, y, phase)
  );

  const epsilon = 0.05;

  const x0 = map(
    point.x - epsilon,
    point.y
  );

  const x1 = map(
    point.x + epsilon,
    point.y
  );

  const y0 = map(
    point.x,
    point.y - epsilon
  );

  const y1 = map(
    point.x,
    point.y + epsilon
  );

  const jxx =
    (x1.x - x0.x) / (2 * epsilon);

  const jyx =
    (x1.y - x0.y) / (2 * epsilon);

  const jxy =
    (y1.x - y0.x) / (2 * epsilon);

  const jyy =
    (y1.y - y0.y) / (2 * epsilon);

  const transformHandle = (
    handle: Vec
  ): Vec => v(
    jxx * handle.x + jxy * handle.y,
    jyx * handle.x + jyy * handle.y
  );

  const actualIn =
    transformHandle(ih);

  const actualOut =
    transformHandle(oh);

  const inDistance =
    length(actualIn);

  const outDistance =
    length(actualOut);

  const anchor = map(
    point.x,
    point.y
  );

  return {
    x: anchor.x,
    y: anchor.y,

    inRotation:
      inDistance > 1e-8
        ? unwrapAngle(
            angle(actualIn),
            baseInRotation
          )
        : baseInRotation,

    outRotation:
      outDistance > 1e-8
        ? unwrapAngle(
            angle(actualOut),
            baseOutRotation
          )
        : baseOutRotation,

    inDistance,
    outDistance
  };
}

function rawVertexPose(
  point: Point,
  reference: Point
): VertexPose {
  const c = point.cubic;
  const base = reference.cubic;

  if (!c || !base) {
    throw new Error(
      "Ghost: invalid morph geometry"
    );
  }

  return {
    x: point.x,
    y: point.y,

    inRotation: unwrapAngle(
      c.inRotation ??
        c.rotation + 180,
      base.inRotation ??
        base.rotation + 180
    ),

    outRotation: unwrapAngle(
      c.rotation,
      base.rotation
    ),

    inDistance:
      c.inDistance ??
      c.distance ??
      0,

    outDistance:
      c.outDistance ??
      c.distance ??
      0
  };
}

function applyVertexPose(
  point: Point,
  pose: VertexPose
): void {
  point.x = round(pose.x);
  point.y = round(pose.y);

  point.cubic = {
    rotation: round(pose.outRotation),
    inRotation: round(pose.inRotation),
    inDistance: round(pose.inDistance),
    outDistance: round(pose.outDistance)
  };

  delete point.radius;
}

function pointFromPose(
  pose: VertexPose
): Point {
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

  const nodes =
    new Map<string, TransformNode>();

  const shapeNodes =
    new Map<string, ShapeSpec>();

  const flexiblePaths: FlexiblePath[] = [];

  const trackIds =
    new Set<string>();

  const occupiedIds = new Set<string>([
    ...groups.map((group) => group.id),
    ...shapes.map((shape) => shape.id)
  ]);

  const dark = theme === "dark";

  // ==========================================================
  // ART DIRECTION
  //
  // Warm porcelain face, cool mint body, lavender hem.
  // The established r5 identity is intentionally preserved.
  //
  // A softer arm-tip treatment and more continuous shading
  // make the raised arms feel like fabric rather than horns.
  // ==========================================================

  const C = {
    ink: dark ? "#363D59" : "#404A63",
    inkSoft: "#7885A0",

    white: "#FFFFFF",
    porcelain: "#FFFDF6",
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

    shadow: dark ? "#080D22" : "#596B83",

    sparkle: dark ? "#D0FFF4" : "#91C9C8",
    sparkleWarm: dark ? "#FFF0CD" : "#D9B788"
  };

  const W = {
    outline: 2.85,
    face: 2.05,
    eyelid: 2.55,
    fold: 1.55,
    fine: 1.10,
    highlight: 2.60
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

  const register = (
    node: TransformNode
  ): void => {
    if (occupiedIds.has(node.id)) {
      throw new Error(
        `Ghost: duplicate node ${node.id}`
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
  // ANIMATION TIMING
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

  const frame = (
    sourceFrame: number
  ): number => clamp(
    Math.round(
      sourceFrame * duration / BASE_DURATION
    ),
    0,
    duration
  );

  const phaseAt = (
    sourceFrame: number
  ): number =>
    sourceFrame / BASE_DURATION * TAU;

  const sourceFrame = (
    phase: number
  ): number =>
    phase / TAU * BASE_DURATION;

  const addTrack = (
    target: string,
    property: Property,
    keyframes: Keyframe[]
  ): void => {
    const label =
      `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Ghost: duplicate track ${label}`
      );
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Ghost: insufficient keys ${label}`
      );
    }

    delete keyframes[
      keyframes.length - 1
    ].easing;

    trackIds.add(label);

    tracks.push({
      target,
      property,
      keyframes
    });
  };

  const tr = (
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void => {
    const keyframes: Keyframe[] = [];

    for (let i = 0; i < keys.length; i++) {
      const [f, value, easing] = keys[i];

      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Ghost: invalid motion key ${target}.${property}`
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
        keyframes[
          keyframes.length - 1
        ] = key;
      } else {
        keyframes.push(key);
      }
    }

    addTrack(
      target,
      property,
      keyframes
    );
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

  const mixedSamples = (
    baseStep: number,
    start: number,
    end: number,
    denseStep: number
  ): number[] => {
    const result = new Set<number>(
      uniformSamples(baseStep)
    );

    for (
      let f = start;
      f <= end;
      f += denseStep
    ) {
      result.add(f);
    }

    return [...result].sort(
      (a, b) => a - b
    );
  };

  const slowSamples =
    uniformSamples(6);

  const motionSamples =
    mixedSamples(6, 120, 210, 2);

  const geometrySamples =
    mixedSamples(8, 128, 200, 2);

  // ==========================================================
  // PERIODIC MONOTONE CUBIC INTERPOLATION
  //
  // Each knot has one slope shared by the adjacent segments.
  //
  // Unlike applying ease-in-out to every sample, this does
  // not unnecessarily stop the motion at intermediate keys.
  //
  // The first and last samples share the same value and slope.
  // ==========================================================

  const cyclic = (
    target: string,
    property: Property,
    fn: (phase: number) => number,
    sourceSamples: number[] = slowSamples
  ): void => {
    const sampleMap =
      new Map<number, number>();

    for (const f of sourceSamples) {
      sampleMap.set(
        frame(f),
        f
      );
    }

    sampleMap.set(0, 0);
    sampleMap.set(duration, BASE_DURATION);

    const times =
      [...sampleMap.keys()].sort(
        (a, b) => a - b
      );

    const initial = fn(0);

    const values = times.map((time) =>
      time === duration
        ? initial
        : fn(
            phaseAt(
              sampleMap.get(time)!
            )
          )
    );

    const n = times.length - 1;

    const intervals: number[] = [];
    const secants: number[] = [];
    const slopes: number[] = [];

    for (let i = 0; i < n; i++) {
      const dt =
        times[i + 1] - times[i];

      if (dt <= 0) {
        throw new Error(
          "Ghost: invalid periodic interval"
        );
      }

      intervals.push(dt);

      secants.push(
        (values[i + 1] - values[i]) / dt
      );
    }

    for (let i = 0; i < n; i++) {
      const previous =
        (i - 1 + n) % n;

      const left =
        secants[previous];

      const right =
        secants[i];

      if (
        Math.abs(left) < 1e-10 ||
        Math.abs(right) < 1e-10 ||
        left * right <= 0
      ) {
        slopes.push(0);
        continue;
      }

      const hl =
        intervals[previous];

      const hr =
        intervals[i];

      const w1 = 2 * hr + hl;
      const w2 = hr + 2 * hl;

      slopes.push(
        (w1 + w2) /
          (w1 / left + w2 / right)
      );
    }

    for (let i = 0; i < n; i++) {
      const next =
        (i + 1) % n;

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

      const magnitude =
        Math.hypot(a, b);

      if (magnitude > 3) {
        const factor =
          3 / magnitude;

        slopes[i] *= factor;
        slopes[next] *= factor;
      }
    }

    slopes.push(slopes[0]);

    const keyframes: Keyframe[] = [];

    for (let i = 0; i <= n; i++) {
      const key: Keyframe = {
        frame: times[i],
        value: round(values[i])
      };

      if (i < n) {
        const d = secants[i];

        key.easing =
          Math.abs(d) < 1e-10
            ? EASE.linear
            : [
                1 / 3,

                clamp(
                  slopes[i] / d,
                  0,
                  3
                ) / 3,

                2 / 3,

                1 - clamp(
                  slopes[i + 1] / d,
                  0,
                  3
                ) / 3
              ];
      }

      keyframes.push(key);
    }

    addTrack(
      target,
      property,
      keyframes
    );
  };

  // ==========================================================
  // PRIMARY MOTION
  //
  // Two floating cycles per 288-frame base loop.
  //
  // A weak secondary harmonic makes the cycles slightly
  // unequal without introducing an obvious timing break.
  //
  // The main body and the secondary cloth motion are
  // intentionally separated.
  // ==========================================================

  const floatX = (
    p: number
  ): number =>
    1.15 * Math.sin(p)
      + 0.35 * Math.sin(2 * p);

  const floatY = (
    p: number
  ): number =>
    -4.8
      - 7.0 * Math.sin(2 * p)
      - 0.85 * Math.sin(p - 0.4);

  const swayAngle = (
    p: number
  ): number =>
    0.92 * Math.sin(2 * p - 0.68)
      + 0.20 * Math.sin(p - 0.3);

  const stretch = (
    p: number
  ): number =>
    1
      + 0.026 * Math.sin(
        2 * p - 0.90
      )
      + 0.003 * Math.sin(
        4 * p - 0.4
      );

  // ==========================================================
  // STARTLE AND DAMPED SHIVER
  //
  // Anticipation: approximately frames 123–139.
  // Shiver: approximately frames 136–184.
  // Recovery: approximately frames 156–204.
  //
  // Secondary motion continues after the strongest shake.
  // ==========================================================

  const startled = (
    f: number
  ): number =>
    smootherstep(
      (f - 123) / 17
    ) * (
      1 - smootherstep(
        (f - 156) / 46
      )
    );

  const shiverEnvelope = (
    f: number
  ): number => {
    if (f <= 132 || f >= 188) {
      return 0;
    }

    const attack =
      smootherstep(
        (f - 132) / 11
      );

    const release =
      1 - smootherstep(
        (f - 149) / 39
      );

    const decay =
      Math.exp(
        -Math.max(0, f - 145) / 25
      );

    return (
      attack *
      release *
      decay
    );
  };

  const shiverWave = (
    f: number,
    delay = 0
  ): number => {
    const t = f - delay;

    return (
      shiverEnvelope(t) *
      Math.sin(
        TAU * (t - 140) / 9.2
      )
    );
  };

  const shiverScale = (
    p: number
  ): number => {
    const f = sourceFrame(p);

    return (
      1
      - 0.023 * startled(f)
      + 0.009 * shiverWave(f, 1.5)
    );
  };

  // ==========================================================
  // SHARED CLOTH DEFORMATION FIELD
  //
  // One coordinate field drives:
  // - the external body silhouette;
  // - the external outline;
  // - both integrated arms;
  // - all arm highlights and volume shading;
  // - the lower cloth folds;
  // - reflected hem lighting.
  //
  // The crown remains stable.
  // The shoulder roots deform less than the arm tips.
  //
  // r6 increases tip follow-through slightly while keeping
  // lateral movement restrained to avoid edge clipping.
  // ==========================================================

  const bodyField: Field = (
    x,
    y,
    p
  ) => {
    const f =
      sourceFrame(p);

    const side =
      x < 0 ? -1 : 1;

    const absX =
      Math.abs(x);

    const outerWeight =
      smootherstep(
        (absX - 82) / 34
      );

    const verticalWeight =
      smootherstep(
        (-y + 8) / 48
      ) * (
        1 - smootherstep(
          (-y - 65) / 32
        )
      );

    const armWeight =
      outerWeight *
      verticalWeight;

    const armLag =
      side < 0 ? 1.22 : 1.72;

    const armDelay =
      side < 0 ? 3 : 7;

    const armReaction =
      startled(f - armDelay);

    const armTremor =
      shiverWave(
        f,
        armDelay
      );

    const armDX =
      side * armWeight * (
        0.80 * Math.sin(
          2 * p - armLag - 0.58
        )
        - 0.95 * armReaction
        + 0.30 * armTremor
      );

    const armDY =
      armWeight * (
        5.5 * Math.sin(
          2 * p - armLag
        )
        + 2.0 * armReaction
        + 1.15 * armTremor
      );

    const hemWeight =
      smootherstep(
        (y - 12) / 87
      );

    const horizontal =
      clamp(
        (x + 110) / 220,
        0,
        1
      );

    const hemLag =
      1.04 + horizontal * 1.38;

    const ripple =
      Math.sin(
        4 * p - hemLag * 1.25 + 0.3
      );

    const hemTremor =
      shiverWave(
        f,
        5 + horizontal * 7
      );

    const hemDX =
      hemWeight * (
        2.30 * Math.sin(
          2 * p - hemLag
        )
        + 0.44 * ripple
        + 0.65 * hemTremor
      );

    const hemDY =
      hemWeight * (
        3.40 * Math.sin(
          2 * p - hemLag - 0.62
        )
        + 0.55 * ripple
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
  //   ghost-shadow
  //     ghost-shadow-soft
  //     ghost-shadow-core
  //   ghost-float
  //     ghost-sway
  //       ghost-shiver
  //         ghost-deform
  //           ghost-cloth
  //           ghost-face
  //   decorative particles
  //
  // Arms remain integrated into the cloth silhouette.
  // ==========================================================

  const shadow = g(
    "shadow",
    "root",
    0,
    106
  );

  const shadowSoft = g(
    "shadow-soft",
    shadow,
    0,
    0,
    0,
    1,
    0.145
  );

  const shadowCore = g(
    "shadow-core",
    shadow,
    0,
    0,
    0,
    1,
    0.105
  );

  const floating = g(
    "float",
    "root",
    floatX(0),
    floatY(0)
  );

  const sway =
    g("sway", floating);

  const shiver =
    g("shiver", sway);

  const deform =
    g("deform", shiver);

  const cloth =
    g("cloth", deform);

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
  // r5 used many concentric ellipses. Their discrete edges
  // produced visible rings in some runtime renders.
  //
  // r6 uses two radial gradients in circular local geometry,
  // flattened by their parent transforms.
  //
  // This gives the shadow an elliptical falloff without
  // requiring a stack of partially transparent hard edges.
  // ==========================================================

  oval(
    "shadow-soft-gradient",
    shadowSoft,
    0,
    0,
    168,
    168,
    painted(
      gradient(
        0, 0,
        84, 0,
        [
          [
            0.00,
            alpha(
              C.shadow,
              dark ? 0.45 : 0.24
            )
          ],
          [
            0.24,
            alpha(
              C.shadow,
              dark ? 0.34 : 0.18
            )
          ],
          [
            0.50,
            alpha(
              C.shadow,
              dark ? 0.20 : 0.11
            )
          ],
          [
            0.76,
            alpha(
              C.shadow,
              dark ? 0.07 : 0.035
            )
          ],
          [
            1.00,
            alpha(C.shadow, 0)
          ]
        ],
        "radial"
      )
    )
  );

  oval(
    "shadow-core-gradient",
    shadowCore,
    0,
    0,
    100,
    100,
    painted(
      gradient(
        0, 0,
        50, 0,
        [
          [
            0.00,
            alpha(
              C.shadow,
              dark ? 0.34 : 0.18
            )
          ],
          [
            0.35,
            alpha(
              C.shadow,
              dark ? 0.22 : 0.12
            )
          ],
          [
            0.68,
            alpha(
              C.shadow,
              dark ? 0.07 : 0.04
            )
          ],
          [
            1.00,
            alpha(C.shadow, 0)
          ]
        ],
        "radial"
      )
    )
  );

  // ==========================================================
  // MAIN SILHOUETTE
  //
  // Critical r6 geometry revision.
  //
  // The crown uses longer, gradually turning cubic handles.
  // The transition from crown to shoulder is continuous.
  //
  // Arm tips are rounded using multiple cubic anchors,
  // rather than a narrow point with a short horizontal handle.
  //
  // The arm span remains approximately 55–60 units.
  // The shoulders remain sufficiently narrow to make the
  // arms clearly distinguishable from the head.
  //
  // One closed path contains the complete character.
  // ==========================================================

  const bodyPoints: Point[] = [
    // 0: crown apex.

    tangent(
      -2, -104,
      0,
      29, 29
    ),

    // 1: upper-right crown.

    tangent(
      48, -91,
      29,
      18, 17
    ),

    // 2: rounded right dome.

    tangent(
      75, -66,
      57,
      15, 13
    ),

    // 3: outer head / shoulder.

    tangent(
      86, -40,
      77,
      11, 5.5
    ),

    // 4: softened inner shoulder valley.
    //
    // A short horizontal tangent turns the contour upward
    // without creating the deep, sharp notch seen in r5.

    tangent(
      93, -32,
      0,
      5.4, 6.8
    ),

    // 5: right inner forearm.

    tangent(
      107, -43,
      -47,
      7.0, 5.8
    ),

    // 6: rounded upper arm tip.
    //
    // The extra tip width removes the horn-like point.

    tangent(
      115, -53,
      -20,
      5.0, 5.0
    ),

    // 7: outer tip cap.

    tangent(
      121, -47,
      80,
      4.8, 6.7
    ),

    // 8: outer forearm.

    tangent(
      116, -25,
      118,
      9.0, 9.5
    ),

    // 9: lower arm attachment.

    tangent(
      101, -3,
      119,
      8.2, 6.5
    ),

    // 10: underarm / torso transition.
    //
    // Near-vertical tangent prevents a visible angular
    // indentation at the bottom of the arm.

    tangent(
      98, 15,
      91,
      7.0, 10.0
    ),

    // 11: right torso.

    tangent(
      101, 45,
      82,
      12.0, 11.0
    ),

    // 12: flowing lower-right edge.

    tangent(
      108, 69,
      66,
      9.5, 8.5
    ),

    // 13: rounded trailing hem tip.

    tangent(
      100, 91,
      170,
      9.5, 12.0
    ),

    // 14: right hem valley.

    tangent(
      62, 75,
      180,
      13.5, 13.5
    ),

    // 15: central hanging lobe.

    tangent(
      19, 101,
      180,
      17.5, 17.5
    ),

    // 16: left hem valley.

    tangent(
      -28, 79,
      180,
      14.0, 14.0
    ),

    // 17: left hanging lobe.

    tangent(
      -69, 94,
      197,
      14.5, 17.0
    ),

    // 18: rounded lower-left torso.

    tangent(
      -101, 55,
      248,
      19.0, 15.5
    ),

    // 19: left torso.

    tangent(
      -103, 28,
      275,
      10.0, 8.0
    ),

    // 20: softened left underarm.

    tangent(
      -99, 9,
      267,
      7.0, 6.5
    ),

    // 21: left lower arm attachment.

    tangent(
      -105, -7,
      239,
      7.0, 8.5
    ),

    // 22: left outer forearm.

    tangent(
      -117, -27,
      244,
      9.0, 8.0
    ),

    // 23: left outer arm tip.

    tangent(
      -121, -46,
      280,
      6.5, 4.8
    ),

    // 24: rounded left upper arm tip.

    tangent(
      -115, -52,
      20,
      5.0, 5.0
    ),

    // 25: left inner forearm.

    tangent(
      -106, -42,
      47,
      5.8, 7.0
    ),

    // 26: softened left shoulder valley.

    tangent(
      -93, -31,
      0,
      6.8, 5.4
    ),

    // 27: left shoulder.

    tangent(
      -85, -40,
      -77,
      5.5, 11.0
    ),

    // 28: rounded left dome.

    tangent(
      -74, -66,
      -57,
      13.0, 15.0
    ),

    // 29: upper-left crown.

    tangent(
      -48, -91,
      -29,
      17.0, 18.0
    )
  ];

  const bodyId = path(
    "body",
    cloth,
    bodyPoints,
    painted(
      gradient(
        -68, -98,
        86, 108,
        [
          [0.00, C.white],
          [0.14, C.porcelain],
          [0.36, C.ivory],
          [0.56, C.mintLight],
          [0.75, C.mint],
          [0.89, C.lavenderLight],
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

  // ==========================================================
  // BODY VOLUME
  //
  // Broad side shading creates depth without making the
  // porcelain body feel like a hard plastic shell.
  //
  // All moving shade boundaries use the cloth field.
  // ==========================================================

  const sideShadePoints = bezier(
    v(22, -99),
    [
      [
        v(57, -91),
        v(75, -67),
        v(82, -40)
      ],
      [
        v(89, -13),
        v(87, 21),
        v(94, 49)
      ],
      [
        v(100, 73),
        v(111, 84),
        v(100, 87)
      ],
      [
        v(87, 89),
        v(77, 71),
        v(62, 70)
      ],
      [
        v(47, 69),
        v(55, 38),
        v(62, 10)
      ],
      [
        v(72, -33),
        v(54, -76),
        v(22, -99)
      ]
    ]
  );

  const sideShadeId = path(
    "body-side-shade",
    cloth,
    sideShadePoints,
    painted(
      gradient(
        18, -94,
        104, 103,
        [
          [
            0.00,
            alpha(C.lavenderDeep, 0)
          ],
          [
            0.26,
            alpha(C.lavenderDeep, 0.035)
          ],
          [
            0.53,
            alpha(C.lavenderDeep, 0.13)
          ],
          [
            0.77,
            alpha(C.lavenderDeep, 0.30)
          ],
          [
            1.00,
            alpha(C.lavenderDeep, 0.48)
          ]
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
    -21,
    -27,
    154,
    148,
    painted(
      gradient(
        -16, -12,
        77, 0,
        [
          [
            0.00,
            alpha(C.white, 0.78)
          ],
          [
            0.35,
            alpha(C.white, 0.46)
          ],
          [
            0.68,
            alpha(C.white, 0.15)
          ],
          [
            1.00,
            alpha(C.white, 0)
          ]
        ],
        "radial"
      )
    ),
    {
      rotation: -12,
      opacity: 0.60,
      clipBy: bodyId
    }
  );

  const bouncePoints = bezier(
    v(-97, 17),
    [
      [
        v(-106, 38),
        v(-94, 64),
        v(-79, 80)
      ],
      [
        v(-65, 93),
        v(-53, 92),
        v(-47, 83)
      ],
      [
        v(-57, 73),
        v(-69, 57),
        v(-78, 38)
      ],
      [
        v(-85, 20),
        v(-82, 9),
        v(-89, 3)
      ],
      [
        v(-94, -1),
        v(-95, 7),
        v(-97, 17)
      ]
    ]
  );

  const bounceId = path(
    "body-bounce",
    cloth,
    bouncePoints,
    painted(
      gradient(
        -98, 4,
        -48, 96,
        [
          [
            0.00,
            alpha(C.reflected, 0)
          ],
          [
            0.35,
            alpha(C.reflected, 0.18)
          ],
          [
            0.72,
            alpha(C.reflected, 0.48)
          ],
          [
            1.00,
            alpha(C.reflected, 0.78)
          ]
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
  // INTEGRATED ARM VOLUME
  //
  // The arms are never independent opaque shapes.
  //
  // These soft regions emphasize a long, rounded arm shaft.
  // Their lower ends fade into the torso instead of creating
  // a visible shoulder joint.
  // ==========================================================

  const rightArmShade = bezier(
    v(117, -48),
    [
      [
        v(121, -38),
        v(113, -20),
        v(105, -7)
      ],
      [
        v(99, 3),
        v(97, 11),
        v(92, 17)
      ],
      [
        v(94, 2),
        v(97, -12),
        v(104, -25)
      ],
      [
        v(110, -38),
        v(113, -46),
        v(117, -48)
      ]
    ]
  );

  for (const [suffix, side, points] of [
    [
      "left",
      -1,
      mirror(rightArmShade)
    ],
    [
      "right",
      1,
      rightArmShade
    ]
  ] as const) {
    const target = path(
      `arm-${suffix}-shade`,
      cloth,
      points,
      painted(
        gradient(
          side * 116, -48,
          side * 91, 17,
          [
            [
              0.00,
              alpha(C.lavenderDeep, 0.06)
            ],
            [
              0.32,
              alpha(C.lavenderDeep, 0.20)
            ],
            [
              0.62,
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
        opacity:
          side < 0 ? 0.68 : 0.90,

        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      bodyField
    );
  }

  // Rounded upper arm surfaces.
  //
  // The broad glint near each tip helps the hand read as
  // a soft mitten-like end, not a pointed horn.

  const rightTipLight = bezier(
    v(109, -44),
    [
      [
        v(111, -48),
        v(115, -51),
        v(117, -47)
      ],
      [
        v(119, -43),
        v(116, -38),
        v(113, -38)
      ],
      [
        v(110, -38),
        v(107, -40),
        v(109, -44)
      ]
    ]
  );

  for (const [suffix, points, opacity] of [
    [
      "left",
      mirror(rightTipLight),
      0.58
    ],
    [
      "right",
      rightTipLight,
      0.48
    ]
  ] as const) {
    const target = path(
      `arm-${suffix}-tip-light`,
      cloth,
      points,
      solid(C.white),
      {
        opacity,
        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      bodyField
    );
  }

  // Long curved highlights define the forearm direction.
  // The endpoints deliberately stop before the underarm.

  const rightArmHighlight = bezier(
    v(116, -44),
    [
      [
        v(118, -34),
        v(111, -22),
        v(105, -13)
      ],
      [
        v(101, -7),
        v(98, -3),
        v(96, 0)
      ]
    ],
    false
  );

  for (const [suffix, points, opacity] of [
    [
      "left",
      mirror(rightArmHighlight),
      0.84
    ],
    [
      "right",
      rightArmHighlight,
      0.73
    ]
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

  // A restrained crease at the lower shoulder suggests
  // bending fabric rather than a separate limb socket.

  const rightArmCrease = bezier(
    v(99, -12),
    [
      [
        v(95, -5),
        v(92, 1),
        v(93, 8)
      ]
    ],
    false
  );

  for (const [suffix, points] of [
    [
      "left",
      mirror(rightArmCrease)
    ],
    [
      "right",
      rightArmCrease
    ]
  ] as const) {
    const target = line(
      `arm-${suffix}-crease`,
      cloth,
      points,
      C.fold,
      W.fine,
      0.23,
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

  // ==========================================================
  // LOWER CLOTH FOLDS
  //
  // Three soft volume regions reinforce the three-lobed hem.
  //
  // Each fold shares the same delayed displacement field
  // as the outer cloth contour.
  // ==========================================================

  const leftFold = bezier(
    v(-47, 35),
    [
      [
        v(-40, 52),
        v(-47, 71),
        v(-63, 85)
      ],
      [
        v(-69, 90),
        v(-61, 94),
        v(-52, 87)
      ],
      [
        v(-33, 72),
        v(-31, 50),
        v(-40, 37)
      ],
      [
        v(-43, 33),
        v(-45, 31),
        v(-47, 35)
      ]
    ]
  );

  const centerFold = bezier(
    v(7, 39),
    [
      [
        v(20, 55),
        v(24, 76),
        v(12, 92)
      ],
      [
        v(6, 100),
        v(20, 98),
        v(29, 93)
      ],
      [
        v(46, 82),
        v(39, 60),
        v(22, 43)
      ],
      [
        v(16, 37),
        v(10, 36),
        v(7, 39)
      ]
    ]
  );

  const rightFold = bezier(
    v(68, 32),
    [
      [
        v(73, 51),
        v(84, 68),
        v(98, 81)
      ],
      [
        v(106, 87),
        v(99, 89),
        v(91, 84)
      ],
      [
        v(72, 72),
        v(58, 51),
        v(61, 38)
      ],
      [
        v(62, 34),
        v(65, 30),
        v(68, 32)
      ]
    ]
  );

  const folds = [
    {
      name: "left",
      points: leftFold,
      start: v(-46, 32),
      end: v(-58, 97),
      opacity: 0.68
    },
    {
      name: "center",
      points: centerFold,
      start: v(8, 38),
      end: v(28, 103),
      opacity: 0.72
    },
    {
      name: "right",
      points: rightFold,
      start: v(65, 30),
      end: v(100, 94),
      opacity: 0.55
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
            [
              0.00,
              alpha(C.fold, 0)
            ],
            [
              0.32,
              alpha(C.fold, 0.055)
            ],
            [
              0.65,
              alpha(C.fold, 0.22)
            ],
            [
              1.00,
              alpha(C.fold, 0.46)
            ]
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

  // ==========================================================
  // FOLD CREASES
  // ==========================================================

  const creases = [
    {
      name: "left",
      points: bezier(
        v(-47, 45),
        [
          [
            v(-43, 59),
            v(-50, 75),
            v(-59, 84)
          ]
        ],
        false
      )
    },
    {
      name: "center",
      points: bezier(
        v(12, 48),
        [
          [
            v(22, 64),
            v(23, 80),
            v(16, 90)
          ]
        ],
        false
      )
    },
    {
      name: "right",
      points: bezier(
        v(69, 45),
        [
          [
            v(75, 59),
            v(84, 72),
            v(94, 79)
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
      0.41,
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
        v(-94, 57),
        [
          [
            v(-88, 73),
            v(-77, 84),
            v(-67, 88)
          ]
        ],
        false
      )
    },
    {
      name: "center",
      opacity: 0.72,
      points: bezier(
        v(3, 90),
        [
          [
            v(9, 97),
            v(18, 98),
            v(26, 95)
          ]
        ],
        false
      )
    },
    {
      name: "right",
      opacity: 0.48,
      points: bezier(
        v(90, 81),
        [
          [
            v(97, 86),
            v(103, 87),
            v(106, 83)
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
  //
  // r6 follows the revised crown curvature.
  //
  // A broad, tapered soft light region and one restrained
  // specular streak replace the flatter r5 highlight.
  // ==========================================================

  const crownHighlightPoints = bezier(
    v(-67, -65),
    [
      [
        v(-57, -84),
        v(-34, -95),
        v(-10, -95)
      ],
      [
        v(3, -95),
        v(9, -89),
        v(-4, -85)
      ],
      [
        v(-24, -81),
        v(-44, -72),
        v(-55, -58)
      ],
      [
        v(-63, -48),
        v(-73, -54),
        v(-67, -65)
      ]
    ]
  );

  const crownHighlight = path(
    "crown-highlight",
    cloth,
    crownHighlightPoints,
    painted(
      gradient(
        -51, -95,
        -36, -50,
        [
          [0.00, C.white],
          [
            0.42,
            alpha(C.white, 0.90)
          ],
          [
            1.00,
            alpha(C.white, 0.12)
          ]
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
      v(-53, -79),
      [
        [
          v(-42, -88),
          v(-29, -92),
          v(-16, -93)
        ]
      ],
      false
    ),
    C.white,
    W.highlight,
    0.76,
    {
      clipBy: bodyId
    }
  );

  oval(
    "crown-glint-dot",
    cloth,
    -6.5,
    -92.4,
    5.0,
    3.5,
    solid(C.white),
    {
      opacity: 0.86,
      rotation: -8,
      clipBy: bodyId
    }
  );

  oval(
    "shoulder-glint",
    cloth,
    -72,
    -48,
    4.4,
    12.0,
    solid(C.white),
    {
      opacity: 0.48,
      rotation: 24,
      clipBy: bodyId
    }
  );

  // ==========================================================
  // FINAL EXTERIOR OUTLINE
  //
  // The outline is drawn after the internal volume shading.
  //
  // Its geometry, field and keyframe sampling are identical
  // to the main body fill.
  //
  // No separate arm outline or attachment seam exists.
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
  //
  // Preserve the soft r5 blush.
  // Each cheek has a diffuse outer glow, a warm inner core
  // and two small tapered expression marks.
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
            [
              0.00,
              alpha(C.blush, 0.67)
            ],
            [
              0.35,
              alpha(C.blush, 0.47)
            ],
            [
              0.72,
              alpha(C.blush, 0.17)
            ],
            [
              1.00,
              alpha(C.blush, 0)
            ]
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
      const x =
        -3 + i * 5.5;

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
        0.55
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
        v(-5.5, -3.6),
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
  // The eyes remain glossy and substantial.
  //
  // Layers:
  // 1. Soft ambient socket.
  // 2. Dark gradient eye cavity.
  // 3. Moving inner-depth region.
  // 4. Lower reflected light.
  // 5. Large upper-left catchlight.
  // 6. Small lower-right reflection.
  // 7. Micro glint.
  //
  // All eye components share the same blink transform.
  // ==========================================================

  const reflectionShapes: Array<{
    target: string;
    opacity: number;
    delay: number;
  }> = [];

  const eyeSpecs = [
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
  ];

  for (const eye of eyeSpecs) {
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
            [0.43, C.eyeDark],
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
            [
              0.00,
              alpha(C.eyeDark, 0.76)
            ],
            [
              0.65,
              alpha(C.eyeDark, 0.32)
            ],
            [
              1.00,
              alpha(C.eyeDark, 0)
            ]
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
              alpha(C.eyeReflection, 0.15)
            ],
            [
              1.00,
              alpha(C.eyeReflection, 0.58)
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
  //
  // Independent curved lid strokes avoid the appearance of
  // a flattened dark oval during complete eye closure.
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
  // A single opaque cavity changes from a small happy smile
  // to a surprised rounded mouth.
  //
  // Both expressions share four corresponding cubic anchors.
  // There is no overlapping translucent second mouth.
  // ==========================================================

  const smileStart = v(0, -5.4);

  const smileSegments: Segment[] = [
    [
      v(5.5, -5.4),
      v(12.2, -5.2),
      v(11.5, -1)
    ],
    [
      v(10.5, 5.0),
      v(6.2, 9.2),
      v(0, 9.2)
    ],
    [
      v(-6.2, 9.2),
      v(-10.5, 5.0),
      v(-11.5, -1)
    ],
    [
      v(-12.2, -5.2),
      v(-5.5, -5.4),
      v(0, -5.4)
    ]
  ];

  const surpriseStart = v(0, -8.5);

  const surpriseSegments: Segment[] = [
    [
      v(5.5, -8.5),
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
      v(-5.5, -8.5),
      v(0, -8.5)
    ]
  ];

  const mouthGeometry = (
    amount: number
  ): Point[] => {
    const t =
      clamp(amount, 0, 1);

    const segments =
      smileSegments.map(
        (segment, i): Segment => [
          lerpVec(
            segment[0],
            surpriseSegments[i][0],
            t
          ),
          lerpVec(
            segment[1],
            surpriseSegments[i][1],
            t
          ),
          lerpVec(
            segment[2],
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

  const mouthPoints =
    mouthGeometry(0);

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
  // Minimal decorative accents.
  //
  // They do not contribute to the character's height
  // diagnostic and are not used to inflate occupancy.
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
    108,
    -82,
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
    118,
    29,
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
    4.5,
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
    3.7,
    3.7,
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
  // PRIMARY FLOATING ANIMATION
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

  // Reciprocal scaling preserves the projected area
  // approximately during squash and stretch.

  cyclic(
    deform,
    "scaleY",
    stretch
  );

  cyclic(
    deform,
    "scaleX",
    (p) =>
      1 / stretch(p)
  );

  // ==========================================================
  // SHIVER ANIMATION
  //
  // The shiver is isolated from the floating layer.
  // Floating never stops while the reaction occurs.
  // ==========================================================

  cyclic(
    shiver,
    "x",
    (p) =>
      1.75 * shiverWave(
        sourceFrame(p)
      ),
    motionSamples
  );

  cyclic(
    shiver,
    "y",
    (p) => {
      const f =
        sourceFrame(p);

      return (
        0.65 * shiverWave(f, 1.7)
        - 0.80 * startled(f)
      );
    },
    motionSamples
  );

  cyclic(
    shiver,
    "rotation",
    (p) =>
      0.78 * shiverWave(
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
    (p) =>
      1 / shiverScale(p),
    motionSamples
  );

  // ==========================================================
  // CUBIC VERTEX ANIMATION
  // ==========================================================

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

    const shape =
      shapeNodes.get(match[1]);

    if (!shape) {
      return undefined;
    }

    const subpathIndex =
      Number(match[2]);

    const pointIndex =
      Number(match[3]);

    if (shape.subpaths) {
      return shape
        .subpaths[subpathIndex]
        ?.points[pointIndex];
    }

    if (subpathIndex !== 0) {
      return undefined;
    }

    return shape.points?.[pointIndex];
  };

  const animateVertex = (
    target: string,
    poseAt: (phase: number) => VertexPose,
    sampleFrames: number[]
  ): void => {
    const point =
      resolveVertex(target);

    if (!point) {
      throw new Error(
        `Ghost: missing vertex ${target}`
      );
    }

    const cache =
      new Map<number, VertexPose>();

    const cachedPose = (
      p: number
    ): VertexPose => {
      const key =
        Math.round(p * 100000000);

      const cached =
        cache.get(key);

      if (cached) {
        return cached;
      }

      const pose =
        poseAt(p);

      cache.set(key, pose);

      return pose;
    };

    applyVertexPose(
      point,
      cachedPose(0)
    );

    const sampledPoses =
      sampleFrames.map((f) =>
        cachedPose(
          phaseAt(f)
        )
      );

    for (const property of vertexProperties) {
      let min = Infinity;
      let max = -Infinity;

      for (const pose of sampledPoses) {
        min = Math.min(
          min,
          pose[property]
        );

        max = Math.max(
          max,
          pose[property]
        );
      }

      // Constant properties need no animation track.
      // Their static values have already been synchronized.

      if (max - min < 0.00001) {
        continue;
      }

      cyclic(
        target,
        property,
        (p) =>
          cachedPose(p)[property],
        sampleFrames
      );
    }
  };

  for (const item of flexiblePaths) {
    for (
      let i = 0;
      i < item.points.length;
      i++
    ) {
      const point =
        item.points[i];

      animateVertex(
        `${item.target}#p0_${i}`,
        (p) =>
          deformVertex(
            point,
            p,
            item.field
          ),
        geometrySamples
      );
    }
  }

  // ==========================================================
  // FACE FOLLOW-THROUGH
  //
  // Subtle inertia, not large independent facial movement.
  //
  // Every facial feature shares the face group, preventing
  // the eyes, cheeks and mouth from drifting apart.
  // ==========================================================

  cyclic(
    face,
    "x",
    (p) =>
      0.42 * Math.sin(
        p - 0.87
      )
  );

  cyclic(
    face,
    "y",
    (p) =>
      -15
      + 0.72 * Math.sin(
        2 * p - 1.10
      )
  );

  cyclic(
    face,
    "rotation",
    (p) =>
      -0.30 * Math.sin(
        2 * p - 0.56
      )
  );

  // ==========================================================
  // GAZE
  //
  // Small, intermittent changes in attention.
  // The main catchlights stay attached to the eye cavity.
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
  // Three nonuniform blinks.
  //
  // Relaxed blink:
  //   54–60: closure
  //   60–62: closed hold
  //   62–72: reopening
  //
  // Reflex blink:
  //   135–141: closure
  //   141–143: closed hold
  //   143–154: reopening and small overshoot
  //
  // Recovery blink:
  //   224–230: closure
  //   230–232: closed hold
  //   232–244: reopening
  //
  // The right eye follows by one source frame.
  // ==========================================================

  const blinkKeys = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [54 + delay, 1, EASE.close],
    [57 + delay, 0.38, EASE.accelerate],
    [60 + delay, 0.055, EASE.hold],
    [62 + delay, 0.055, EASE.open],
    [66 + delay, 0.72, EASE.settle],
    [72 + delay, 1, EASE.hold],

    [135 + delay, 1, EASE.close],
    [138 + delay, 0.30, EASE.accelerate],
    [141 + delay, 0.045, EASE.hold],
    [143 + delay, 0.045, EASE.open],
    [149 + delay, 0.98, EASE.settle],
    [154 + delay, 1.08, EASE.smooth],
    [171 + delay, 1, EASE.hold],

    [224 + delay, 1, EASE.close],
    [227 + delay, 0.40, EASE.accelerate],
    [230 + delay, 0.055, EASE.hold],
    [232 + delay, 0.055, EASE.open],
    [237 + delay, 0.72, EASE.settle],
    [244 + delay, 1, EASE.hold],

    [288, 1]
  ];

  const blinkWidth = (
    delay: number
  ): MotionKey[] => [
    [0, 1, EASE.hold],

    [54 + delay, 1, EASE.smooth],
    [60 + delay, 1.04, EASE.hold],
    [62 + delay, 1.04, EASE.open],
    [72 + delay, 1, EASE.hold],

    [135 + delay, 1, EASE.smooth],
    [141 + delay, 1.04, EASE.hold],
    [143 + delay, 1.04, EASE.open],
    [154 + delay, 0.978, EASE.settle],
    [171 + delay, 1, EASE.hold],

    [224 + delay, 1, EASE.smooth],
    [230 + delay, 1.04, EASE.hold],
    [232 + delay, 1.04, EASE.open],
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

    const opacity =
      openEyeOpacity(delay);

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
      reflectionKeys(
        reflection.delay
      ).map(
        ([f, value, easing]): MotionKey => [
          f,
          value * reflection.opacity,
          easing
        ]
      )
    );
  }

  // ==========================================================
  // EYEBROW EXPRESSIONS
  //
  // Curious lift before the first blink.
  // Asymmetric raised brows during the reflex.
  // Delayed relaxation after the shiver.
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

        [120 + delay, 0, EASE.smooth],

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
          168 + delay,
          side * 3.6,
          EASE.settle
        ],

        [198 + delay, 0, EASE.hold],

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

        [120 + delay, -34, EASE.smooth],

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

        [198 + delay, -34, EASE.hold],

        [288, -34]
      ]
    );
  }

  // ==========================================================
  // MOUTH MORPH ANIMATION
  // ==========================================================

  const surpriseAmount = (
    p: number
  ): number => {
    const f =
      sourceFrame(p);

    return (
      smootherstep(
        (f - 123) / 15
      ) * (
        1 - smootherstep(
          (f - 157) / 39
        )
      )
    );
  };

  const mouthCache =
    new Map<number, Point[]>();

  const mouthPointsAt = (
    p: number
  ): Point[] => {
    const key =
      Math.round(
        p * 100000000
      );

    const cached =
      mouthCache.get(key);

    if (cached) {
      return cached;
    }

    const points =
      mouthGeometry(
        surpriseAmount(p)
      );

    mouthCache.set(
      key,
      points
    );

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
      + 0.032 * Math.sin(
        2 * p - 0.2
      )
      + 0.020 * shiverWave(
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
      - 0.020 * Math.sin(
        2 * p - 0.2
      )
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
      23
      + 1.6 * surpriseAmount(p),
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
    "scaleX",
    (p) =>
      lerp(
        1,
        0.74,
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

        [124 + delay, 15, EASE.smooth],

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

        [198 + delay, 15, EASE.hold],

        [288, 15]
      ]
    );

    tr(
      target,
      "scaleY",
      [
        [0, 1, EASE.hold],

        [124 + delay, 1, EASE.smooth],

        [
          144 + delay,
          0.92,
          EASE.decelerate
        ],

        [
          164 + delay,
          0.96,
          EASE.settle
        ],

        [198 + delay, 1, EASE.hold],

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

        [126, 0.75, EASE.smooth],
        [148, 0.91, EASE.decelerate],
        [178, 0.84, EASE.settle],
        [212, 0.75, EASE.hold],

        [288, 0.75]
      ]
    );
  }

  // ==========================================================
  // SHADOW ANIMATION
  //
  // Ground position stays fixed vertically.
  //
  // As the ghost rises, the shadow broadens and fades.
  // As the ghost approaches the ground, the shadow becomes
  // slightly narrower and more concentrated.
  //
  // A radial falloff avoids the hard ellipse rings of r5.
  // ==========================================================

  const altitude = (
    p: number
  ): number =>
    clamp(
      (-floatY(p) + 2) / 15,
      0,
      1
    );

  cyclic(
    shadow,
    "x",
    (p) =>
      floatX(p) * 0.86
  );

  cyclic(
    shadow,
    "scaleX",
    (p) =>
      0.93
      + 0.14 * altitude(p)
  );

  cyclic(
    shadow,
    "scaleY",
    (p) =>
      0.94
      + 0.10 * altitude(p)
  );

  cyclic(
    shadow,
    "opacity",
    (p) =>
      1
      - 0.18 * altitude(p)
  );

  cyclic(
    shadowSoft,
    "opacity",
    (p) =>
      0.96
      - 0.12 * altitude(p)
  );

  cyclic(
    shadowCore,
    "opacity",
    (p) =>
      1
      - 0.38 * altitude(p)
  );

  // ==========================================================
  // INTERNAL LIGHT RESPONSE
  //
  // Light changes remain restrained.
  // They reinforce volume instead of drawing attention away
  // from the silhouette and expression.
  // ==========================================================

  cyclic(
    crownHighlight,
    "opacity",
    (p) =>
      0.89
      + 0.028 * Math.sin(
        2 * p - 0.38
      )
  );

  cyclic(
    bounceId,
    "opacity",
    (p) =>
      0.76
      + 0.040 * Math.sin(
        2 * p - 1.22
      )
  );

  cyclic(
    sideShadeId,
    "opacity",
    (p) =>
      0.84
      + 0.022 * Math.sin(
        2 * p - 0.90
      )
  );

  // ==========================================================
  // PARTICLE ANIMATION
  //
  // Particle resets occur only while fully invisible.
  // All tracks begin and end at identical values.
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
    const span =
      end - start;

    const fadeIn =
      Math.round(
        start + span * 0.25
      );

    const fadeOut =
      Math.round(
        start + span * 0.68
      );

    const reset =
      end + 3;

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
        [
          0,
          baseRotation,
          EASE.hold
        ],

        [
          start,
          baseRotation,
          EASE.smooth
        ],

        [
          end,
          baseRotation + 24,
          EASE.hold
        ],

        [
          reset,
          baseRotation,
          EASE.hold
        ],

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
    108,
    -82,
    181,
    265,
    15,
    1,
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
    0.62
  );

  particle(
    moteRight,
    118,
    29,
    105,
    194,
    13,
    1,
    0.52
  );

  // ==========================================================
  // FRAME-ZERO SYNCHRONIZATION
  //
  // Synchronize all initial transforms and vertex values.
  //
  // The static scene and the first animation frame must
  // represent the same pose.
  // ==========================================================

  for (const track of tracks) {
    const first =
      track.keyframes[0];

    if (
      !first ||
      first.frame !== 0 ||
      typeof first.value !== "number"
    ) {
      throw new Error(
        `Ghost: invalid initial key ${track.target}.${track.property}`
      );
    }

    const value =
      first.value;

    if (track.target.includes("#p")) {
      const point =
        resolveVertex(track.target);

      if (!point || !point.cubic) {
        throw new Error(
          `Ghost: missing initial vertex ${track.target}`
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
            `Ghost: unsupported vertex property ${track.property}`
          );
      }

      continue;
    }

    const node =
      nodes.get(track.target);

    if (!node) {
      throw new Error(
        `Ghost: missing initial node ${track.target}`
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
        const shape =
          shapeNodes.get(track.target);

        if (!shape) {
          throw new Error(
            "Ghost: invalid width target"
          );
        }

        shape.width = value;
        break;
      }

      case "height": {
        const shape =
          shapeNodes.get(track.target);

        if (!shape) {
          throw new Error(
            "Ghost: invalid height target"
          );
        }

        shape.height = value;
        break;
      }

      default:
        throw new Error(
          `Ghost: unsupported transform property ${track.property}`
        );
    }
  }

  // ==========================================================
  // CHARACTER HEIGHT DIAGNOSTIC
  //
  // Requirement:
  //   Character bounding-box height / canvas height >= 0.55.
  //
  // The calculation uses the actual cubic silhouette.
  // Neither shadow nor particles contribute.
  //
  // Evaluate every source frame of the loop using the
  // analytical deformation and transform functions.
  //
  // This is a nominal geometry diagnostic. It does not
  // replace measurement of the actual runtime raster.
  // ==========================================================

  const nominalCanvasHeight = 256;
  const requiredHeightRatio = 0.55;

  let minimumHeightRatio = Infinity;
  let maximumHeightRatio = -Infinity;

  let globalMinX = Infinity;
  let globalMaxX = -Infinity;

  let globalMinY = Infinity;
  let globalMaxY = -Infinity;

  for (
    let f = 0;
    f <= BASE_DURATION;
    f++
  ) {
    const p =
      phaseAt(f);

    const animatedPoints =
      bodyPoints.map((point) =>
        pointFromPose(
          deformVertex(
            point,
            p,
            bodyField
          )
        )
      );

    const samples =
      sampleContour(
        animatedPoints,
        16
      );

    const sy =
      stretch(p) *
      shiverScale(p);

    const sx =
      1 / sy;

    const shiverRotation =
      0.78 * shiverWave(
        f,
        1.1
      );

    const rotation = (
      swayAngle(p)
      + shiverRotation
    ) * DEG;

    const c =
      Math.cos(rotation);

    const s =
      Math.sin(rotation);

    const swayRadians =
      swayAngle(p) * DEG;

    const localShakeX =
      1.75 * shiverWave(f);

    const localShakeY =
      0.65 * shiverWave(f, 1.7)
      - 0.80 * startled(f);

    const tx =
      floatX(p)
      + localShakeX * Math.cos(swayRadians)
      - localShakeY * Math.sin(swayRadians);

    const ty =
      floatY(p)
      + localShakeX * Math.sin(swayRadians)
      + localShakeY * Math.cos(swayRadians);

    let minX = Infinity;
    let maxX = -Infinity;

    let minY = Infinity;
    let maxY = -Infinity;

    for (const point of samples) {
      const x =
        point.x * sx * c
        - point.y * sy * s
        + tx;

      const y =
        point.x * sx * s
        + point.y * sy * c
        + ty;

      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);

      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }

    const heightRatio =
      (maxY - minY) /
      nominalCanvasHeight;

    minimumHeightRatio =
      Math.min(
        minimumHeightRatio,
        heightRatio
      );

    maximumHeightRatio =
      Math.max(
        maximumHeightRatio,
        heightRatio
      );

    globalMinX =
      Math.min(
        globalMinX,
        minX
      );

    globalMaxX =
      Math.max(
        globalMaxX,
        maxX
      );

    globalMinY =
      Math.min(
        globalMinY,
        minY
      );

    globalMaxY =
      Math.max(
        globalMaxY,
        maxY
      );
  }

  if (
    !Number.isFinite(
      minimumHeightRatio
    ) ||
    !Number.isFinite(
      maximumHeightRatio
    ) ||
    minimumHeightRatio <
      requiredHeightRatio
  ) {
    throw new Error(
      "Ghost: silhouette height below required 55%"
    );
  }

  // Keep the main silhouette inside the nominal artboard.
  //
  // The tolerance accounts for sampled cubic extrema and
  // the small exterior outline width.
  //
  // A caller applying additional root scaling must perform
  // its own final artboard-boundary measurement.

  const nominalHalfSize = 128;
  const geometryTolerance = 2.5;

  const geometryLimit =
    nominalHalfSize +
    geometryTolerance;

  if (
    globalMinX < -geometryLimit ||
    globalMaxX > geometryLimit ||
    globalMinY < -geometryLimit ||
    globalMaxY > geometryLimit
  ) {
    throw new Error(
      "Ghost: animated silhouette exceeds nominal canvas"
    );
  }

  // ==========================================================
  // ARM GEOMETRY DIAGNOSTICS
  //
  // Prevent a later revision from accidentally reverting
  // the arms into short ear-like protrusions.
  //
  // The span is measured from the tip to the lower root.
  // The extension is measured relative to the shoulder.
  //
  // This checks the actual authored arm geometry, rather
  // than the size of a hidden or overlapping arm shape.
  // ==========================================================

  const rightShoulder =
    bodyPoints[3];

  const rightUpperRoot =
    bodyPoints[4];

  const rightTip =
    bodyPoints[6];

  const rightOuterTip =
    bodyPoints[7];

  const rightLowerRoot =
    bodyPoints[10];

  const leftLowerRoot =
    bodyPoints[20];

  const leftOuterTip =
    bodyPoints[23];

  const leftTip =
    bodyPoints[24];

  const leftUpperRoot =
    bodyPoints[26];

  const leftShoulder =
    bodyPoints[27];

  const rightSpan =
    length(
      sub(
        rightTip,
        rightLowerRoot
      )
    );

  const leftSpan =
    length(
      sub(
        leftTip,
        leftLowerRoot
      )
    );

  const rightExtension =
    rightOuterTip.x -
    rightShoulder.x;

  const leftExtension =
    leftShoulder.x -
    leftOuterTip.x;

  const rightRootExtension =
    rightOuterTip.x -
    rightUpperRoot.x;

  const leftRootExtension =
    leftUpperRoot.x -
    leftOuterTip.x;

  if (
    rightSpan < 50 ||
    leftSpan < 50 ||
    rightExtension < 28 ||
    leftExtension < 28 ||
    rightRootExtension < 22 ||
    leftRootExtension < 22
  ) {
    throw new Error(
      "Ghost: long raised arm geometry was lost"
    );
  }

  // ==========================================================
  // TANGENT CONTINUITY DIAGNOSTIC
  //
  // Every main contour anchor must have collinear incoming
  // and outgoing handles pointing in opposite directions.
  //
  // This checks G1 continuity of the authored silhouette.
  // It does not claim mathematically uniform curvature.
  // ==========================================================

  for (let i = 0; i < bodyPoints.length; i++) {
    const point =
      bodyPoints[i];

    const cubic =
      point.cubic;

    if (!cubic) {
      throw new Error(
        `Ghost: missing main cubic vertex ${i}`
      );
    }

    const incoming =
      cubic.inRotation ??
      cubic.rotation + 180;

    const expected =
      cubic.rotation + 180;

    const difference =
      Math.abs(
        unwrapAngle(
          incoming,
          expected
        ) - expected
      );

    if (difference > 0.0001) {
      throw new Error(
        `Ghost: discontinuous silhouette tangent ${i}`
      );
    }

    if (
      (cubic.inDistance ?? 0) <= 0 ||
      (cubic.outDistance ?? 0) <= 0
    ) {
      throw new Error(
        `Ghost: degenerate silhouette handle ${i}`
      );
    }
  }

  // ==========================================================
  // FILL / OUTLINE CONSISTENCY
  //
  // The external fill and outline must share identical
  // geometry and animation schedules.
  // ==========================================================

  const actualBody =
    shapeNodes.get(bodyId)?.points;

  const actualOutline =
    shapeNodes.get(outlineId)?.points;

  if (
    !actualBody ||
    !actualOutline ||
    actualBody.length !==
      actualOutline.length
  ) {
    throw new Error(
      "Ghost: fill/outline topology mismatch"
    );
  }

  for (
    let i = 0;
    i < actualBody.length;
    i++
  ) {
    const a =
      actualBody[i];

    const b =
      actualOutline[i];

    if (
      Math.abs(a.x - b.x) > 1e-5 ||
      Math.abs(a.y - b.y) > 1e-5
    ) {
      throw new Error(
        "Ghost: fill/outline anchor mismatch"
      );
    }

    if (!a.cubic || !b.cubic) {
      throw new Error(
        "Ghost: missing fill/outline handles"
      );
    }

    const ac = a.cubic;
    const bc = b.cubic;

    if (
      Math.abs(
        ac.rotation -
        bc.rotation
      ) > 1e-5 ||

      Math.abs(
        (ac.inRotation ?? 0) -
        (bc.inRotation ?? 0)
      ) > 1e-5 ||

      Math.abs(
        (ac.inDistance ?? 0) -
        (bc.inDistance ?? 0)
      ) > 1e-5 ||

      Math.abs(
        (ac.outDistance ?? 0) -
        (bc.outDistance ?? 0)
      ) > 1e-5
    ) {
      throw new Error(
        "Ghost: fill/outline handle mismatch"
      );
    }
  }

  // Verify that both animated paths contain the same
  // property tracks and keyframe values.

  const trackMap = new Map<string, TrackSpec>(
    tracks.map((track) => [
      `${track.target}.${track.property}`,
      track
    ])
  );

  for (
    let i = 0;
    i < bodyPoints.length;
    i++
  ) {
    for (const property of vertexProperties) {
      const fillTrack =
        trackMap.get(
          `${bodyId}#p0_${i}.${property}`
        );

      const outlineTrack =
        trackMap.get(
          `${outlineId}#p0_${i}.${property}`
        );

      if (
        Boolean(fillTrack) !==
        Boolean(outlineTrack)
      ) {
        throw new Error(
          "Ghost: fill/outline animation mismatch"
        );
      }

      if (!fillTrack || !outlineTrack) {
        continue;
      }

      if (
        fillTrack.keyframes.length !==
        outlineTrack.keyframes.length
      ) {
        throw new Error(
          "Ghost: fill/outline key count mismatch"
        );
      }

      for (
        let k = 0;
        k < fillTrack.keyframes.length;
        k++
      ) {
        const a =
          fillTrack.keyframes[k];

        const b =
          outlineTrack.keyframes[k];

        if (
          a.frame !== b.frame ||
          a.value !== b.value ||
          JSON.stringify(a.easing) !==
            JSON.stringify(b.easing)
        ) {
          throw new Error(
            "Ghost: fill/outline keyframe mismatch"
          );
        }
      }
    }
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  // ==========================================================

  if (
    duration < 240 ||
    duration > 300
  ) {
    throw new Error(
      "Ghost: animation duration outside 240–300 frames"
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

    const paths =
      shape.subpaths
        ? shape.subpaths.map(
            (subpath) => subpath.points
          )
        : shape.points
          ? [shape.points]
          : [];

    for (const points of paths) {
      if (points.length < 2) {
        throw new Error(
          `Ghost: insufficient path vertices ${shape.id}`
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

        const cubic =
          point.cubic;

        if (!cubic) {
          throw new Error(
            `Ghost: non-cubic path ${shape.id}`
          );
        }

        if (
          !Number.isFinite(
            cubic.rotation
          ) ||
          (
            cubic.inRotation !== undefined &&
            !Number.isFinite(
              cubic.inRotation
            )
          )
        ) {
          throw new Error(
            `Ghost: invalid cubic angle ${shape.id}`
          );
        }

        for (const distance of [
          cubic.distance,
          cubic.inDistance,
          cubic.outDistance
        ]) {
          if (
            distance !== undefined &&
            (
              !Number.isFinite(distance) ||
              distance < 0
            )
          ) {
            throw new Error(
              `Ghost: invalid cubic handle ${shape.id}`
            );
          }
        }
      }
    }

    if (shape.fill?.gradient) {
      let previous =
        -Infinity;

      for (
        const stop of shape.fill.gradient.stops
      ) {
        const position =
          stop.position ?? 0;

        if (
          !Number.isFinite(position) ||
          position < 0 ||
          position > 1 ||
          position < previous
        ) {
          throw new Error(
            `Ghost: invalid gradient stop ${shape.id}`
          );
        }

        previous = position;
      }
    }
  }

  // ==========================================================
  // ANIMATION VALIDATION
  //
  // - Valid animation targets.
  // - Ordered integer frame indices.
  // - Finite numeric values.
  // - Valid opacity and scale ranges.
  // - Nonnegative cubic handle lengths.
  // - Matching first and last values.
  // - Valid custom cubic easing definitions.
  // ==========================================================

  for (const track of tracks) {
    const keys =
      track.keyframes;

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

    const first =
      keys[0];

    const last =
      keys[keys.length - 1];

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
      Math.abs(
        first.value - last.value
      ) > 1e-6
    ) {
      throw new Error(
        `Ghost: discontinuous loop ${label}`
      );
    }

    for (
      let i = 0;
      i < keys.length;
      i++
    ) {
      const key =
        keys[i];

      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration
      ) {
        throw new Error(
          `Ghost: invalid keyframe index ${label}`
        );
      }

      if (
        i > 0 &&
        key.frame <= keys[i - 1].frame
      ) {
        throw new Error(
          `Ghost: unordered keyframes ${label}`
        );
      }

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Ghost: invalid keyframe value ${label}`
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
          `Ghost: invalid animated cubic handle ${label}`
        );
      }

      if (Array.isArray(key.easing)) {
        if (
          key.easing.length !== 4 ||
          !key.easing.every(
            (value) =>
              Number.isFinite(value)
          ) ||
          key.easing[0] < 0 ||
          key.easing[0] > 1 ||
          key.easing[2] < 0 ||
          key.easing[2] > 1
        ) {
          throw new Error(
            `Ghost: invalid cubic easing ${label}`
          );
        }
      }
    }
  }

  // ==========================================================
  // FINAL ANIMATION
  //
  // A single looping idle animation contains hovering,
  // secondary cloth motion, gaze, irregular blinks,
  // a startled reaction, damped shiver and recovery.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
