// rive-mcp by ODU33104. Original vector ghost.
// See LICENSE and AGENTS.md.
//
// Ghost r4 — Soft Spirit
//
// Changes from r3:
// - Restored the long, expressive raised arms from r2.
// - Raised arm attachment points to expose more of each arm.
// - Increased opaque body area without adding an external halo.
// - Preserved the smooth crown and three-lobed flowing hem.
// - Moved the ground shadow closer to the body.
// - Increased shadow visibility without a hard elliptical edge.
// - Preserved the independent surprised mouth and closed eyelids.
// - Retained continuous cubic vertex deformation.
// - Synchronized arm highlights, hem folds and silhouette motion.
// - Improved frame-zero synchronization and cyclic interpolation.
//
// Integration notes:
// - Character-specific colors intentionally override pal.
// - Speed is constrained to preserve 240–300 frames at 60 fps.
// - Vertex targets use <shapeId>#p0_<pointIndex>.
// - Occupancy target: 58–60%, excluding decorative particles.
// - Actual r4 pixel occupancy and runtime playback remain unverified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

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

type Deformation = (
  x: number,
  y: number,
  phase: number
) => Vec;

type FlexiblePath = {
  target: string;
  points: Point[];
  field: Deformation;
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
  let result = value;

  while (result - reference > 180) {
    result -= 360;
  }

  while (result - reference < -180) {
    result += 360;
  }

  return result;
}

function smootherstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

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

// Convert explicitly authored cubic Bézier segments into
// detached cubic vertices. No polygon corner-radius
// approximation is used anywhere in the character.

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
    const end = anchors[anchors.length - 1];

    if (
      Math.abs(end.x - start.x) > 1e-6 ||
      Math.abs(end.y - start.y) > 1e-6
    ) {
      throw new Error(
        "Ghost: closed path must return to its start"
      );
    }

    anchors.pop();
  }

  return anchors.map((anchor, i): Point => {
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

    const inHandle = incoming
      ? sub(incoming[1], anchor)
      : v(0, 0);

    const outHandle = outgoing
      ? sub(outgoing[0], anchor)
      : v(0, 0);

    const inDistance = length(inHandle);
    const outDistance = length(outHandle);

    const outRotation =
      outDistance > 1e-8
        ? angle(outHandle)
        : inDistance > 1e-8
          ? angle(inHandle) + 180
          : 0;

    return {
      x: anchor.x,
      y: anchor.y,
      cubic: {
        rotation: outRotation,
        inRotation:
          inDistance > 1e-8
            ? angle(inHandle)
            : outRotation + 180,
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
      color,
      position
    }))
  };
}

function solid(color: string): Fill {
  return { color };
}

function painted(value: Gradient): Fill {
  return { gradient: value };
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
  const nodes = new Map<string, TransformNode>();
  const shapeNodes = new Map<string, ShapeSpec>();
  const flexiblePaths: FlexiblePath[] = [];
  const trackIds = new Set<string>();

  const isDark = theme === "dark";

  // ==========================================================
  // ART DIRECTION
  //
  // Preserve the established porcelain/mint/lavender identity.
  // All exterior outlines use the same color and thickness.
  // ==========================================================

  const C = {
    ink: isDark ? "#363D59" : "#404A63",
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

    shadow: isDark ? "#151B35" : "#68778E",

    sparkle: isDark ? "#D0FFF4" : "#91C9C8",
    sparkleWarm: isDark ? "#FFF0CD" : "#D9B788"
  };

  const W = {
    outline: 2.85,
    face: 2.10,
    eyelid: 2.65,
    fold: 1.60,
    fine: 1.15,
    highlight: 3.00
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
    ...groups.map((group) => group.id),
    ...shapes.map((shape) => shape.id)
  ]);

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
    opacity,
    stroke: stroke(color, thickness),
    ...extra
  });

  const flexible = (
    target: string,
    points: Point[],
    field: Deformation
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

  const phaseAtFrame = (
    sourceFrame: number
  ): number =>
    sourceFrame / BASE_DURATION * TAU;

  const tr = (
    target: string,
    property: Property,
    keys: MotionKey[]
  ): void => {
    const trackId = `${target}.${property}`;

    if (trackIds.has(trackId)) {
      throw new Error(
        `Ghost: duplicate track ${trackId}`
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
          `Ghost: invalid key ${trackId}`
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
        `Ghost: insufficient keys ${trackId}`
      );
    }

    delete keyframes[keyframes.length - 1].easing;

    trackIds.add(trackId);

    tracks.push({
      target,
      property,
      keyframes
    });
  };

  // ==========================================================
  // CYCLIC INTERPOLATION
  //
  // Nonuniform periodic monotone cubic interpolation.
  // Adjacent segments share endpoint slopes, including
  // the first and last segments of the loop.
  // ==========================================================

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
    denseStart: number,
    denseEnd: number,
    denseStep: number
  ): number[] => {
    const result = new Set<number>(
      uniformSamples(baseStep)
    );

    for (
      let f = denseStart;
      f <= denseEnd;
      f += denseStep
    ) {
      result.add(f);
    }

    return [...result].sort((a, b) => a - b);
  };

  const cyclic = (
    target: string,
    property: Property,
    fn: (phase: number) => number,
    sourceSamples: number[] = uniformSamples(12)
  ): void => {
    const sampleMap = new Map<number, number>();

    for (const sourceFrame of sourceSamples) {
      sampleMap.set(
        frame(sourceFrame),
        sourceFrame
      );
    }

    sampleMap.set(0, 0);
    sampleMap.set(duration, BASE_DURATION);

    const times =
      [...sampleMap.keys()].sort((a, b) => a - b);

    const initial = fn(0);

    const values = times.map((time) => {
      if (time === duration) {
        return initial;
      }

      return fn(
        phaseAtFrame(sampleMap.get(time)!)
      );
    });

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

      const hLeft = intervals[previous];
      const hRight = intervals[i];

      const w1 = 2 * hRight + hLeft;
      const w2 = hRight + 2 * hLeft;

      slopes.push(
        (w1 + w2) /
        (w1 / left + w2 / right)
      );
    }

    // Shared slope limiter. Each knot has one slope
    // used by both adjacent intervals.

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
          const a = clamp(
            slopes[i] / d,
            0,
            3
          );

          const b = clamp(
            slopes[i + 1] / d,
            0,
            3
          );

          easing = [
            1 / 3,
            a / 3,
            2 / 3,
            1 - b / 3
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
  // The vertical center is lower than r3.
  // This makes room for a taller crown while keeping the
  // ground shadow close to the hanging hem.
  //
  // Reduced horizontal drift preserves lateral clearance
  // for the restored arms.
  // ==========================================================

  const floatX = (p: number): number =>
    1.65 * Math.sin(p)
    + 0.55 * Math.sin(p * 2 + 0.45);

  const floatY = (p: number): number =>
    -5
    - 5.2 * Math.sin(p * 2)
    - 1.25 * Math.sin(p - 0.48);

  const swayAngle = (p: number): number =>
    1.35 * Math.sin(p * 2 - 0.76)
    + 0.35 * Math.sin(p - 0.30);

  const stretch = (p: number): number =>
    1
    + 0.021 * Math.sin(p * 2 - 0.90)
    + 0.005 * Math.sin(p * 4 - 0.35);

  const startled = (
    sourceFrame: number
  ): number => {
    const attack = smootherstep(
      (sourceFrame - 125) / 17
    );

    const release =
      1 - smootherstep(
        (sourceFrame - 156) / 45
      );

    return attack * release;
  };

  const shiverEnvelope = (
    sourceFrame: number
  ): number => {
    if (
      sourceFrame <= 132 ||
      sourceFrame >= 184
    ) {
      return 0;
    }

    const attack = smootherstep(
      (sourceFrame - 132) / 11
    );

    const release =
      1 - smootherstep(
        (sourceFrame - 148) / 36
      );

    const decay = Math.exp(
      -Math.max(0, sourceFrame - 145) / 24
    );

    return attack * release * decay;
  };

  const shiverWave = (
    sourceFrame: number,
    delay = 0
  ): number => {
    const f = sourceFrame - delay;

    return (
      shiverEnvelope(f) *
      Math.sin(TAU * (f - 140) / 9.2)
    );
  };

  const shiverScale = (
    p: number
  ): number => {
    const f = p * BASE_DURATION / TAU;

    return (
      1
      - 0.023 * startled(f)
      + 0.009 * shiverWave(f, 1.7)
    );
  };

  const denseMotionSamples = mixedSamples(
    12,
    120,
    208,
    2
  );

  const hemMotionSamples = mixedSamples(
    12,
    132,
    208,
    2
  );

  // ==========================================================
  // DEFORMATION FIELDS
  //
  // Lower hem receives a traveling wave.
  // The restored arms bend along their entire exposed length.
  //
  // Arm roots remain unaffected by the local deformation.
  // ==========================================================

  const hemField: Deformation = (
    x,
    y,
    p
  ) => {
    const weight = smootherstep(
      (y - 15) / 82
    );

    const horizontal = clamp(
      (x + 112) / 224,
      0,
      1
    );

    const lag =
      1.02 + horizontal * 1.20;

    const f =
      p * BASE_DURATION / TAU;

    const ripple = Math.sin(
      p * 4 - lag * 1.35 + 0.3
    );

    const delayedShiver = shiverWave(
      f,
      4 + horizontal * 6
    );

    return v(
      weight * (
        2.25 * Math.sin(p * 2 - lag)
        + 0.42 * ripple
        + 0.70 * delayedShiver
      ),

      weight * (
        2.65 * Math.sin(p * 2 - lag - 0.62)
        + 0.50 * ripple
        + 0.68 * delayedShiver
      )
    );
  };

  const armField = (
    side: -1 | 1
  ): Deformation => (
    x,
    y,
    p
  ) => {
    const outward = side * x;

    const weight = smootherstep(
      (outward + 9) / 53
    );

    const lag =
      side === -1 ? 1.17 : 1.57;

    const f =
      p * BASE_DURATION / TAU;

    const reaction = startled(
      f - (side === -1 ? 2 : 5)
    );

    const tremor = shiverWave(
      f,
      side === -1 ? 3 : 6
    );

    const wave = Math.sin(
      p * 2 - lag
    );

    return v(
      side * weight * (
        0.65 * Math.sin(
          p * 2 - lag - 0.55
        )
        - 1.9 * reaction
        + 0.55 * tremor
      ),

      weight * (
        3.2 * wave
        + 2.1 * reaction
        + 1.1 * tremor
      )
      + weight * y * 0.028 * wave
    );
  };

  const leftArmField = armField(-1);
  const rightArmField = armField(1);

  // ==========================================================
  // GROUP HIERARCHY
  //
  // root
  //   shadow
  //   float
  //     sway
  //       shiver
  //         deform
  //           arm-left
  //           arm-right
  //           cloth
  //           face
  //   particles
  //
  // The arm roots are moved inward and upward relative to r3.
  // Longer arm contours emerge beside the narrower shoulder,
  // rather than being buried behind the broad lower torso.
  // ==========================================================

  const shadow = g(
    "shadow",
    "root",
    0,
    103
  );

  const floating = g(
    "float",
    "root",
    floatX(0),
    floatY(0)
  );

  const sway = g(
    "sway",
    floating
  );

  const shiver = g(
    "shiver",
    sway
  );

  const deform = g(
    "deform",
    shiver
  );

  const armLeft = g(
    "arm-left",
    deform,
    -76,
    -25
  );

  const armRight = g(
    "arm-right",
    deform,
    76,
    -25
  );

  const cloth = g(
    "cloth",
    deform
  );

  const face = g(
    "face",
    deform,
    0,
    -15
  );

  const browLeft = g(
    "brow-left",
    face,
    -30,
    -34
  );

  const browRight = g(
    "brow-right",
    face,
    30,
    -34
  );

  const eyePositionLeft = g(
    "eye-position-left",
    face,
    -30,
    -5
  );

  const eyePositionRight = g(
    "eye-position-right",
    face,
    30,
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
    -51,
    15
  );

  const cheekRight = g(
    "cheek-right",
    face,
    51,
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
  // r3's extremely faint shadow is replaced with a visible,
  // soft elliptical shadow.
  //
  // Center: y = 103 instead of 112.
  // Width: 164.
  // Height: 21.
  //
  // Layered low-opacity ellipses avoid depending on radial
  // gradient rendering for the external shadow.
  // ==========================================================

  const shadowLayers = 24;

  for (let i = 0; i < shadowLayers; i++) {
    const t = i / (shadowLayers - 1);

    const scale = 1 - t * 0.86;

    oval(
      `shadow-layer-${i}`,
      shadow,
      0,
      -0.65 * t,
      164 * scale,
      21 * scale,
      solid(C.shadow),
      {
        opacity:
          (isDark ? 0.052 : 0.039)
          * (0.38 + t * 0.62)
      }
    );
  }

  // Slightly denser interior, without a hard contact disc.

  oval(
    "shadow-inner",
    shadow,
    0,
    -0.6,
    80,
    6.8,
    solid(C.shadow),
    {
      opacity: isDark ? 0.075 : 0.055
    }
  );

  // ==========================================================
  // RESTORED ARMS
  //
  // Recover the r2 raised-arm gesture.
  //
  // The exposed tips extend approximately to x = ±118.
  // The arm roots extend well into the body.
  //
  // Most of each raised gesture is visible because the tips
  // sit beside the upper dome, where the body is narrower.
  //
  // Unlike r3, the shorter visible portion is not created by
  // widening the torso over the arm.
  // ==========================================================

  const leftArmPoints = bezier(
    v(17, -10),
    [
      // Upper root to raised forearm.
      [
        v(3, -10),
        v(-7, -15),
        v(-18, -26)
      ],

      // Rising toward the rounded tip.
      [
        v(-29, -37),
        v(-36, -43),
        v(-41, -38)
      ],

      // Rounded outside tip.
      [
        v(-46, -33),
        v(-44, -23),
        v(-40, -15)
      ],

      // Exposed lower forearm.
      [
        v(-36, -7),
        v(-28, 2),
        v(-18, 8)
      ],

      // Broad root, hidden beneath the body.
      [
        v(-8, 14),
        v(4, 21),
        v(17, 18)
      ],

      // Hidden root closure.
      [
        v(30, 15),
        v(31, -10),
        v(17, -10)
      ]
    ]
  );

  const rightArmPoints = mirror(
    leftArmPoints
  );

  const leftArmId = path(
    "arm-left-shape",
    armLeft,
    leftArmPoints,
    painted(
      gradient(
        -37, -36,
        19, 23,
        [
          [0.00, C.porcelain],
          [0.25, C.ivory],
          [0.58, C.mintLight],
          [0.84, C.mint],
          [1.00, C.lavender]
        ]
      )
    ),
    {
      stroke: stroke()
    }
  );

  const rightArmId = path(
    "arm-right-shape",
    armRight,
    rightArmPoints,
    painted(
      gradient(
        -19, -36,
        37, 23,
        [
          [0.00, C.ivory],
          [0.30, C.mintLight],
          [0.70, C.mint],
          [1.00, C.lavender]
        ]
      )
    ),
    {
      stroke: stroke()
    }
  );

  flexible(
    leftArmId,
    leftArmPoints,
    leftArmField
  );

  flexible(
    rightArmId,
    rightArmPoints,
    rightArmField
  );

  // Extended arm highlights restore the readable volume
  // that was lost when r3 reduced the arms to small bumps.

  const leftArmHighlight = bezier(
    v(-39, -31),
    [
      [
        v(-42, -24),
        v(-34, -10),
        v(-26, -3)
      ],
      [
        v(-18, 4),
        v(-15, 6),
        v(-11, 7)
      ]
    ],
    false
  );

  const rightArmHighlight = mirror(
    leftArmHighlight
  );

  const leftArmHighlightId = line(
    "arm-left-highlight",
    armLeft,
    leftArmHighlight,
    C.white,
    W.highlight * 0.85,
    0.80
  );

  const rightArmHighlightId = line(
    "arm-right-highlight",
    armRight,
    rightArmHighlight,
    C.white,
    W.highlight * 0.85,
    0.68
  );

  flexible(
    leftArmHighlightId,
    leftArmHighlight,
    leftArmField
  );

  flexible(
    rightArmHighlightId,
    rightArmHighlight,
    rightArmField
  );

  // Subtle shaded underside on each arm.

  const leftArmShadePoints = bezier(
    v(-35, -13),
    [
      [
        v(-28, 0),
        v(-10, 12),
        v(8, 15)
      ],
      [
        v(13, 16),
        v(16, 14),
        v(16, 11)
      ],
      [
        v(4, 8),
        v(-15, 1),
        v(-26, -11)
      ],
      [
        v(-30, -15),
        v(-33, -16),
        v(-35, -13)
      ]
    ]
  );

  const rightArmShadePoints = mirror(
    leftArmShadePoints
  );

  const leftArmShadeId = path(
    "arm-left-shade",
    armLeft,
    leftArmShadePoints,
    painted(
      gradient(
        -30, -13,
        12, 16,
        [
          [0.00, alpha(C.lavenderDeep, 0)],
          [0.55, alpha(C.lavenderDeep, 0.13)],
          [1.00, alpha(C.lavenderDeep, 0.30)]
        ]
      )
    ),
    {
      clipBy: leftArmId
    }
  );

  const rightArmShadeId = path(
    "arm-right-shade",
    armRight,
    rightArmShadePoints,
    painted(
      gradient(
        30, -13,
        -12, 16,
        [
          [0.00, alpha(C.lavenderDeep, 0)],
          [0.55, alpha(C.lavenderDeep, 0.13)],
          [1.00, alpha(C.lavenderDeep, 0.30)]
        ]
      )
    ),
    {
      clipBy: rightArmId
    }
  );

  flexible(
    leftArmShadeId,
    leftArmShadePoints,
    leftArmField
  );

  flexible(
    rightArmShadeId,
    rightArmShadePoints,
    rightArmField
  );

  // ==========================================================
  // MAIN BODY
  //
  // Increase genuine filled area instead of restoring the
  // external glow.
  //
  // r3 crown: approximately -101.
  // r4 crown: approximately -108.
  //
  // Fuller upper dome, broader lower cheeks, and shallower
  // hem valleys increase the opaque silhouette area.
  //
  // The upper shoulder is deliberately narrower than the
  // lower torso so the arms remain clearly exposed.
  //
  // All main outline joins have aligned tangent directions.
  // ==========================================================

  const bodyPoints = bezier(
    v(-3, -108),
    [
      // Full rounded crown.
      [
        v(35, -108),
        v(71, -91),
        v(88, -68)
      ],

      // Upper-right dome.
      [
        v(105, -45),
        v(109, -21),
        v(109, 6)
      ],

      // Broad right torso.
      [
        v(109, 33),
        v(105, 53),
        v(110, 66)
      ],

      // Soft trailing hem tip.
      [
        v(115, 79),
        v(112, 88),
        v(100, 90)
      ],

      // Right valley.
      [
        v(88, 92),
        v(80, 76),
        v(64, 76)
      ],

      // Central hanging lobe.
      [
        v(48, 76),
        v(43, 101),
        v(20, 101)
      ],

      // Left valley.
      [
        v(-3, 101),
        v(-8, 80),
        v(-26, 80)
      ],

      // Left hanging lobe.
      [
        v(-44, 80),
        v(-48, 99),
        v(-69, 92)
      ],

      // Broad lower-left torso.
      [
        v(-90, 85),
        v(-108, 62),
        v(-111, 33)
      ],

      // Full left shoulder.
      [
        v(-114, 4),
        v(-109, -35),
        v(-92, -63)
      ],

      // Upper-left dome and crown closure.
      [
        v(-75, -91),
        v(-41, -108),
        v(-3, -108)
      ]
    ]
  );

  const bodyId = path(
    "body",
    cloth,
    bodyPoints,
    painted(
      gradient(
        -68, -98,
        84, 108,
        [
          [0.00, C.white],
          [0.16, C.porcelain],
          [0.37, C.ivory],
          [0.58, C.mintLight],
          [0.77, C.mint],
          [0.90, C.lavenderLight],
          [1.00, C.lavender]
        ]
      )
    ),
    {
      stroke: stroke()
    }
  );

  flexible(
    bodyId,
    bodyPoints,
    hemField
  );

  // ==========================================================
  // BODY VOLUME
  //
  // Broad, softly transitioning side shade.
  // No external glow or halo is used.
  // ==========================================================

  const sideShadePoints = bezier(
    v(28, -101),
    [
      [
        v(65, -92),
        v(95, -61),
        v(102, -20)
      ],
      [
        v(107, 9),
        v(100, 43),
        v(108, 69)
      ],
      [
        v(112, 80),
        v(109, 86),
        v(99, 86)
      ],
      [
        v(86, 86),
        v(80, 72),
        v(64, 70)
      ],
      [
        v(48, 68),
        v(60, 35),
        v(66, 9)
      ],
      [
        v(75, -30),
        v(60, -74),
        v(28, -101)
      ]
    ]
  );

  const sideShadeId = path(
    "body-side-shade",
    cloth,
    sideShadePoints,
    painted(
      gradient(
        20, -92,
        106, 99,
        [
          [0.00, alpha(C.lavenderDeep, 0)],
          [0.26, alpha(C.lavenderDeep, 0.035)],
          [0.53, alpha(C.lavenderDeep, 0.13)],
          [0.77, alpha(C.lavenderDeep, 0.31)],
          [1.00, alpha(C.lavenderDeep, 0.49)]
        ]
      )
    ),
    {
      opacity: 0.82,
      clipBy: bodyId
    }
  );

  flexible(
    sideShadeId,
    sideShadePoints,
    hemField
  );

  oval(
    "body-diffuse-light",
    cloth,
    -22,
    -25,
    174,
    158,
    painted(
      gradient(
        -18, -14,
        87, 0,
        [
          [0.00, alpha(C.white, 0.79)],
          [0.35, alpha(C.white, 0.47)],
          [0.68, alpha(C.white, 0.16)],
          [1.00, alpha(C.white, 0)]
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
    v(-103, -8),
    [
      [
        v(-113, 23),
        v(-103, 56),
        v(-83, 75)
      ],
      [
        v(-68, 89),
        v(-56, 91),
        v(-49, 82)
      ],
      [
        v(-58, 72),
        v(-70, 58),
        v(-80, 37)
      ],
      [
        v(-90, 14),
        v(-85, -4),
        v(-93, -14)
      ],
      [
        v(-97, -19),
        v(-100, -16),
        v(-103, -8)
      ]
    ]
  );

  const bounceId = path(
    "body-bounce",
    cloth,
    bouncePoints,
    painted(
      gradient(
        -101, -8,
        -52, 94,
        [
          [0.00, alpha(C.reflected, 0)],
          [0.36, alpha(C.reflected, 0.20)],
          [0.73, alpha(C.reflected, 0.52)],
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
    hemField
  );

  // ==========================================================
  // LOWER FOLDS
  //
  // Repositioned to match the larger opaque body.
  // Interior shading and outer hem share the deformation field.
  // ==========================================================

  const leftFoldPoints = bezier(
    v(-48, 34),
    [
      [
        v(-41, 52),
        v(-47, 69),
        v(-63, 83)
      ],
      [
        v(-69, 88),
        v(-61, 92),
        v(-52, 86)
      ],
      [
        v(-32, 71),
        v(-31, 50),
        v(-41, 36)
      ],
      [
        v(-44, 32),
        v(-46, 30),
        v(-48, 34)
      ]
    ]
  );

  const centerFoldPoints = bezier(
    v(7, 39),
    [
      [
        v(20, 55),
        v(24, 75),
        v(12, 91)
      ],
      [
        v(6, 99),
        v(21, 98),
        v(30, 93)
      ],
      [
        v(49, 82),
        v(41, 60),
        v(23, 43)
      ],
      [
        v(17, 37),
        v(10, 36),
        v(7, 39)
      ]
    ]
  );

  const rightFoldPoints = bezier(
    v(71, 31),
    [
      [
        v(75, 50),
        v(86, 68),
        v(102, 81)
      ],
      [
        v(108, 86),
        v(101, 88),
        v(94, 84)
      ],
      [
        v(73, 73),
        v(60, 52),
        v(64, 37)
      ],
      [
        v(65, 33),
        v(68, 30),
        v(71, 31)
      ]
    ]
  );

  const foldSpecs = [
    {
      name: "left",
      points: leftFoldPoints,
      x1: -47,
      y1: 32,
      x2: -59,
      y2: 95,
      opacity: 0.68
    },
    {
      name: "center",
      points: centerFoldPoints,
      x1: 9,
      y1: 38,
      x2: 28,
      y2: 103,
      opacity: 0.70
    },
    {
      name: "right",
      points: rightFoldPoints,
      x1: 67,
      y1: 30,
      x2: 102,
      y2: 92,
      opacity: 0.52
    }
  ];

  for (const fold of foldSpecs) {
    const target = path(
      `fold-${fold.name}-shade`,
      cloth,
      fold.points,
      painted(
        gradient(
          fold.x1,
          fold.y1,
          fold.x2,
          fold.y2,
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
      hemField
    );
  }

  const leftCrease = bezier(
    v(-48, 45),
    [
      [
        v(-44, 59),
        v(-51, 73),
        v(-60, 82)
      ]
    ],
    false
  );

  const centerCrease = bezier(
    v(12, 48),
    [
      [
        v(23, 64),
        v(24, 79),
        v(16, 89)
      ]
    ],
    false
  );

  const rightCrease = bezier(
    v(72, 44),
    [
      [
        v(77, 59),
        v(86, 72),
        v(97, 79)
      ]
    ],
    false
  );

  for (const [name, points] of [
    ["left", leftCrease],
    ["center", centerCrease],
    ["right", rightCrease]
  ] as const) {
    const target = line(
      `fold-${name}-crease`,
      cloth,
      points,
      C.fold,
      W.fold,
      0.43,
      {
        clipBy: bodyId
      }
    );

    flexible(
      target,
      points,
      hemField
    );
  }

  // ==========================================================
  // LOWER REFLECTED LIGHT
  // ==========================================================

  const lowerLights = [
    {
      name: "left",
      opacity: 0.76,
      points: bezier(
        v(-99, 52),
        [
          [
            v(-92, 69),
            v(-80, 82),
            v(-68, 87)
          ]
        ],
        false
      )
    },
    {
      name: "center",
      opacity: 0.70,
      points: bezier(
        v(3, 89),
        [
          [
            v(9, 96),
            v(18, 97),
            v(26, 94)
          ]
        ],
        false
      )
    },
    {
      name: "right",
      opacity: 0.43,
      points: bezier(
        v(93, 80),
        [
          [
            v(99, 85),
            v(104, 86),
            v(108, 82)
          ]
        ],
        false
      )
    }
  ];

  for (const light of lowerLights) {
    const target = line(
      `hem-light-${light.name}`,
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
      hemField
    );
  }

  // ==========================================================
  // CROWN HIGHLIGHTS
  //
  // Maintain the smooth dome developed in r2 and r3.
  // Highlights are internal and do not inflate occupancy.
  // ==========================================================

  const crownHighlightId = path(
    "crown-highlight",
    cloth,
    bezier(
      v(-76, -64),
      [
        [
          v(-66, -83),
          v(-39, -98),
          v(-12, -98)
        ],
        [
          v(0, -98),
          v(7, -92),
          v(-5, -88)
        ],
        [
          v(-27, -85),
          v(-51, -74),
          v(-63, -59)
        ],
        [
          v(-72, -48),
          v(-81, -54),
          v(-76, -64)
        ]
      ]
    ),
    painted(
      gradient(
        -54, -98,
        -40, -53,
        [
          [0.00, alpha(C.white, 1)],
          [0.45, alpha(C.white, 0.90)],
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
      v(-63, -78),
      [
        [
          v(-49, -91),
          v(-32, -95),
          v(-18, -96)
        ]
      ],
      false
    ),
    C.white,
    W.highlight,
    0.78
  );

  oval(
    "crown-glint-dot",
    cloth,
    -7,
    -95.5,
    5.5,
    3.9,
    solid(C.white),
    {
      opacity: 0.90,
      rotation: -8
    }
  );

  oval(
    "shoulder-glint",
    cloth,
    -94,
    -29,
    5.2,
    17,
    solid(C.white),
    {
      rotation: 15,
      opacity: 0.59
    }
  );

  oval(
    "shoulder-glint-small",
    cloth,
    -98,
    -14,
    3.4,
    4.8,
    solid(C.white),
    {
      rotation: 15,
      opacity: 0.41
    }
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
      35,
      23,
      painted(
        gradient(
          0, 0,
          17.5, 0,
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

    const coreId = oval(
      `cheek-${suffix}-core`,
      parent,
      0,
      0,
      18.5,
      8.5,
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

    cheekCoreIds.push(coreId);

    for (let i = 0; i < 2; i++) {
      const x = -3 + i * 5.5;

      line(
        `cheek-${suffix}-mark-${i}`,
        parent,
        [
          smooth(x + 1, -2.2, 110, 0.7),
          smooth(x - 0.8, 2.8, 110, 0.7)
        ],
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
    0.87
  );

  line(
    "brow-right-shape",
    browRight,
    mirror(leftBrowPoints),
    C.inkSoft,
    W.face,
    0.87
  );

  // ==========================================================
  // EYES
  //
  // Preserve the r3 glossy eye treatment.
  // Bright reflections remain on the upper-left light axis.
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
    const socketId = oval(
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
      target: socketId,
      opacity: 0.17,
      delay: eye.delay
    });

    const eyeBaseId = oval(
      `eye-${eye.name}-base`,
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
        clipBy: eyeBaseId
      }
    );

    const lowerReflectionId = path(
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
            [0.00, alpha(C.eyeReflection, 0.16)],
            [1.00, alpha(C.eyeReflection, 0.56)]
          ]
        )
      ),
      {
        opacity: 0.65,
        clipBy: eyeBaseId
      }
    );

    const mainCatchlightId = oval(
      `eye-${eye.name}-main-catchlight`,
      eye.parent,
      -4.7,
      -7.2,
      8.1,
      9.8,
      solid(C.white),
      {
        rotation: -16,
        clipBy: eyeBaseId
      }
    );

    const smallCatchlightId = oval(
      `eye-${eye.name}-small-catchlight`,
      eye.parent,
      4.6,
      5.8,
      3.8,
      4.4,
      solid(C.mintLight),
      {
        opacity: 0.94,
        clipBy: eyeBaseId
      }
    );

    const microGlintId = oval(
      `eye-${eye.name}-micro-glint`,
      eye.parent,
      -0.7,
      -12.2,
      1.8,
      1.6,
      solid(C.white),
      {
        opacity: 0.72,
        clipBy: eyeBaseId
      }
    );

    reflectionShapes.push(
      {
        target: lowerReflectionId,
        opacity: 0.65,
        delay: eye.delay
      },
      {
        target: mainCatchlightId,
        opacity: 1,
        delay: eye.delay
      },
      {
        target: smallCatchlightId,
        opacity: 0.94,
        delay: eye.delay
      },
      {
        target: microGlintId,
        opacity: 0.72,
        delay: eye.delay
      }
    );
  }

  // ==========================================================
  // CLOSED EYELIDS
  //
  // Both eye states share a position group.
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
  // MOUTH
  //
  // Preserve r3's separate smile and rounded surprise pose.
  // ==========================================================

  const smile = g(
    "smile",
    mouth
  );

  const surprisedMouth = g(
    "surprised-mouth",
    mouth,
    0,
    0,
    0,
    1,
    1,
    0
  );

  const smilePoints = bezier(
    v(-11, -3.5),
    [
      [
        v(-7.5, -6.1),
        v(7.5, -6.1),
        v(11, -3.5)
      ],
      [
        v(14.5, -0.9),
        v(7, 9.2),
        v(0, 9.2)
      ],
      [
        v(-7, 9.2),
        v(-14.5, -0.9),
        v(-11, -3.5)
      ]
    ]
  );

  const smileId = path(
    "smile-cavity",
    smile,
    smilePoints,
    solid(C.mouth)
  );

  path(
    "smile-tongue",
    smile,
    bezier(
      v(-5.8, 4.8),
      [
        [
          v(-3.6, 2.5),
          v(3.6, 2.5),
          v(5.8, 4.8)
        ],
        [
          v(8, 7.1),
          v(2.5, 8.1),
          v(0, 8.1)
        ],
        [
          v(-2.5, 8.1),
          v(-8, 7.1),
          v(-5.8, 4.8)
        ]
      ]
    ),
    solid(C.tongue),
    {
      clipBy: smileId
    }
  );

  oval(
    "smile-tongue-light",
    smile,
    -1.2,
    5.2,
    4,
    1.35,
    solid(C.tongueLight),
    {
      opacity: 0.67,
      clipBy: smileId
    }
  );

  const surprisedPoints = bezier(
    v(0, -8.5),
    [
      [
        v(6, -8.5),
        v(8, -3.4),
        v(7, 2.2)
      ],
      [
        v(6, 7.8),
        v(3.5, 12),
        v(0, 12)
      ],
      [
        v(-3.5, 12),
        v(-6, 7.8),
        v(-7, 2.2)
      ],
      [
        v(-8, -3.4),
        v(-6, -8.5),
        v(0, -8.5)
      ]
    ]
  );

  const surprisedMouthId = path(
    "surprised-mouth-cavity",
    surprisedMouth,
    surprisedPoints,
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

  oval(
    "surprised-mouth-tongue",
    surprisedMouth,
    0,
    7.6,
    8.3,
    6,
    solid(C.tongue),
    {
      opacity: 0.85,
      clipBy: surprisedMouthId
    }
  );

  // ==========================================================
  // SPIRIT PARTICLES
  //
  // Minimal accents only. No external aura, circular halo,
  // or background field is added to increase occupancy.
  //
  // Particle positions avoid the restored raised arms.
  // ==========================================================

  const sparkLeft = g(
    "spark-left",
    "root",
    -111,
    -85,
    0,
    1,
    1,
    0
  );

  const sparkRight = g(
    "spark-right",
    "root",
    111,
    -77,
    0,
    1,
    1,
    0
  );

  const moteLeft = g(
    "mote-left",
    "root",
    -119,
    59,
    0,
    1,
    1,
    0
  );

  const moteRight = g(
    "mote-right",
    "root",
    111,
    -99,
    0,
    1,
    1,
    0
  );

  const sparkle = (
    name: string,
    parent: string,
    size: number,
    color: string
  ): void => {
    const s = size;

    path(
      name,
      parent,
      [
        smooth(0, -s, 0, s * 0.055),

        smooth(
          s * 0.25,
          -s * 0.25,
          45,
          s * 0.19
        ),

        smooth(s, 0, 90, s * 0.055),

        smooth(
          s * 0.25,
          s * 0.25,
          135,
          s * 0.19
        ),

        smooth(0, s, 180, s * 0.055),

        smooth(
          -s * 0.25,
          s * 0.25,
          225,
          s * 0.19
        ),

        smooth(-s, 0, 270, s * 0.055),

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
    4.8,
    C.sparkle
  );

  sparkle(
    "spark-right-shape",
    sparkRight,
    4.4,
    C.sparkleWarm
  );

  oval(
    "mote-left-shape",
    moteLeft,
    0,
    0,
    3.9,
    3.9,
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

  // Reciprocal scaling preserves approximate projected area.
  // The larger body does not lose occupancy during breathing.

  cyclic(
    deform,
    "scaleY",
    stretch
  );

  cyclic(
    deform,
    "scaleX",
    (p) => 1 / stretch(p)
  );

  // ==========================================================
  // SHIVER
  //
  // Separate transform layer.
  // Slight anticipation, a short damped oscillation,
  // and a longer recovery.
  // ==========================================================

  cyclic(
    shiver,
    "x",
    (p) => {
      const f = p * BASE_DURATION / TAU;

      return 1.85 * shiverWave(f);
    },
    denseMotionSamples
  );

  cyclic(
    shiver,
    "y",
    (p) => {
      const f = p * BASE_DURATION / TAU;

      return (
        0.65 * shiverWave(f, 1.7)
        - 0.75 * startled(f)
      );
    },
    denseMotionSamples
  );

  cyclic(
    shiver,
    "rotation",
    (p) => {
      const f = p * BASE_DURATION / TAU;

      return 0.85 * shiverWave(f, 1.1);
    },
    denseMotionSamples
  );

  cyclic(
    shiver,
    "scaleY",
    shiverScale,
    denseMotionSamples
  );

  cyclic(
    shiver,
    "scaleX",
    (p) => 1 / shiverScale(p),
    denseMotionSamples
  );

  // ==========================================================
  // ARM OVERLAP
  //
  // The restored arms have visible length, so their delayed
  // movement is easier to perceive than in r3.
  //
  // Small root rotations are combined with independent
  // cubic deformation of the exposed tips.
  //
  // Arms react at different times during the shiver.
  // ==========================================================

  cyclic(
    armLeft,
    "rotation",
    (p) => {
      const f = p * BASE_DURATION / TAU;

      return (
        -2.7 * Math.sin(p * 2 - 1.18)
        - 0.45 * Math.sin(p - 0.32)
        + 2.7 * startled(f - 2)
      );
    },
    denseMotionSamples
  );

  cyclic(
    armRight,
    "rotation",
    (p) => {
      const f = p * BASE_DURATION / TAU;

      return (
        2.4 * Math.sin(p * 2 - 1.55)
        + 0.40 * Math.sin(p + 0.2)
        - 2.5 * startled(f - 5)
      );
    },
    denseMotionSamples
  );

  // ==========================================================
  // CUBIC VERTEX DEFORMATION
  //
  // Anchors use the deformation field directly.
  // Control handles use its local Jacobian.
  //
  // This preserves tangent collinearity at smooth joins
  // and avoids introducing new corners during movement.
  // ==========================================================

  const deformPoint = (
    point: Vec,
    phase: number,
    field: Deformation
  ): Vec =>
    add(
      point,
      field(point.x, point.y, phase)
    );

  const transformHandles = (
    anchor: Vec,
    inHandle: Vec,
    outHandle: Vec,
    phase: number,
    field: Deformation
  ): [Vec, Vec] => {
    const epsilon = 0.05;

    const x0 = deformPoint(
      v(anchor.x - epsilon, anchor.y),
      phase,
      field
    );

    const x1 = deformPoint(
      v(anchor.x + epsilon, anchor.y),
      phase,
      field
    );

    const y0 = deformPoint(
      v(anchor.x, anchor.y - epsilon),
      phase,
      field
    );

    const y1 = deformPoint(
      v(anchor.x, anchor.y + epsilon),
      phase,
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

    const apply = (handle: Vec): Vec => v(
      jxx * handle.x + jxy * handle.y,
      jyx * handle.x + jyy * handle.y
    );

    return [
      apply(inHandle),
      apply(outHandle)
    ];
  };

  const vertexPose = (
    point: Point,
    phase: number,
    field: Deformation
  ): VertexPose => {
    const cubic = point.cubic;

    if (!cubic) {
      throw new Error(
        "Ghost: flexible vertex must be cubic"
      );
    }

    const baseInRotation =
      cubic.inRotation ??
      cubic.rotation + 180;

    const baseOutRotation =
      cubic.rotation;

    const baseInDistance =
      cubic.inDistance ??
      cubic.distance ??
      0;

    const baseOutDistance =
      cubic.outDistance ??
      cubic.distance ??
      0;

    const inHandle = handleVector(
      baseInRotation,
      baseInDistance
    );

    const outHandle = handleVector(
      baseOutRotation,
      baseOutDistance
    );

    const anchor = deformPoint(
      point,
      phase,
      field
    );

    const [actualIn, actualOut] =
      transformHandles(
        point,
        inHandle,
        outHandle,
        phase,
        field
      );

    const inDistance = length(actualIn);
    const outDistance = length(actualOut);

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
  };

  const vertexProperties = [
    "x",
    "y",
    "inRotation",
    "outRotation",
    "inDistance",
    "outDistance"
  ] as const;

  for (const item of flexiblePaths) {
    const sampleFrames =
      item.field === hemField
        ? hemMotionSamples
        : denseMotionSamples;

    for (
      let index = 0;
      index < item.points.length;
      index++
    ) {
      const point = item.points[index];

      if (!point.cubic) {
        continue;
      }

      const target =
        `${item.target}#p0_${index}`;

      const cache =
        new Map<number, VertexPose>();

      const poseAt = (
        phase: number
      ): VertexPose => {
        const key = Math.round(
          phase * 100000000
        );

        const cached = cache.get(key);

        if (cached) {
          return cached;
        }

        const pose = vertexPose(
          point,
          phase,
          item.field
        );

        cache.set(key, pose);

        return pose;
      };

      for (const property of vertexProperties) {
        let min = Infinity;
        let max = -Infinity;

        for (const sourceFrame of sampleFrames) {
          const value = poseAt(
            phaseAtFrame(sourceFrame)
          )[property];

          min = Math.min(min, value);
          max = Math.max(max, value);
        }

        const threshold =
          property === "inRotation" ||
          property === "outRotation"
            ? 0.025
            : 0.008;

        if (max - min < threshold) {
          continue;
        }

        cyclic(
          target,
          property,
          (phase) => poseAt(phase)[property],
          sampleFrames
        );
      }
    }
  }

  // ==========================================================
  // FACE OVERLAP
  //
  // Small enough to read as surface elasticity rather than
  // independent sliding facial components.
  // ==========================================================

  cyclic(
    face,
    "x",
    (p) =>
      0.52 * Math.sin(p - 0.87),
    uniformSamples(18)
  );

  cyclic(
    face,
    "y",
    (p) =>
      -15
      + 0.76 * Math.sin(p * 2 - 1.06),
    uniformSamples(18)
  );

  cyclic(
    face,
    "rotation",
    (p) =>
      -0.32 * Math.sin(p * 2 - 0.54),
    uniformSamples(18)
  );

  // ==========================================================
  // GAZE
  //
  // Small irregular attention shifts.
  // Both eyes share the same directional intent.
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
    [eyePositionLeft, -30],
    [eyePositionRight, 30]
  ] as const) {
    tr(
      target,
      "x",
      gazeX.map(
        ([f, value, easing]): MotionKey => [
          f,
          baseX + value * 0.74,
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
  // Three irregular blinks:
  // - Natural blink.
  // - Reflex blink before the shiver.
  // - Relaxed recovery blink.
  //
  // Fast closure, short closed pose, slower reopening.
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

    const opacityKeys =
      openEyeOpacity(delay);

    tr(
      eye,
      "opacity",
      opacityKeys
    );

    tr(
      lid,
      "opacity",
      opacityKeys.map(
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
  // ==========================================================

  tr(
    browLeft,
    "rotation",
    [
      [0, 0, EASE.hold],

      [25, 0, EASE.smooth],
      [37, -4.2, EASE.settle],
      [51, -2.4, EASE.smooth],
      [73, 0, EASE.hold],

      [121, 0, EASE.smooth],
      [136, -10.5, EASE.decelerate],
      [148, -7.2, EASE.smooth],
      [165, -4, EASE.settle],
      [194, 0, EASE.hold],

      [211, 0, EASE.smooth],
      [222, -2.8, EASE.settle],
      [245, 0, EASE.hold],

      [288, 0]
    ]
  );

  tr(
    browRight,
    "rotation",
    [
      [0, 0, EASE.hold],

      [29, 0, EASE.smooth],
      [41, 2.9, EASE.settle],
      [54, 1.5, EASE.smooth],
      [77, 0, EASE.hold],

      [124, 0, EASE.smooth],
      [139, 9.1, EASE.decelerate],
      [151, 6.6, EASE.smooth],
      [168, 3.1, EASE.settle],
      [198, 0, EASE.hold],

      [214, 0, EASE.smooth],
      [225, 2, EASE.settle],
      [248, 0, EASE.hold],

      [288, 0]
    ]
  );

  tr(
    browLeft,
    "y",
    [
      [0, -34, EASE.hold],

      [25, -34, EASE.smooth],
      [37, -36.1, EASE.settle],
      [73, -34, EASE.hold],

      [121, -34, EASE.smooth],
      [137, -38.8, EASE.decelerate],
      [150, -37.4, EASE.smooth],
      [173, -35, EASE.settle],
      [194, -34, EASE.hold],

      [288, -34]
    ]
  );

  tr(
    browRight,
    "y",
    [
      [0, -34, EASE.hold],

      [29, -34, EASE.smooth],
      [41, -35.2, EASE.settle],
      [77, -34, EASE.hold],

      [124, -34, EASE.smooth],
      [140, -38.2, EASE.decelerate],
      [153, -37, EASE.smooth],
      [176, -34.8, EASE.settle],
      [198, -34, EASE.hold],

      [288, -34]
    ]
  );

  // ==========================================================
  // MOUTH EXPRESSIONS
  // ==========================================================

  const surpriseOpacity: MotionKey[] = [
    [0, 0, EASE.hold],

    [126, 0, EASE.smooth],
    [132, 0.25, EASE.decelerate],
    [138, 1, EASE.hold],
    [155, 1, EASE.smooth],
    [169, 0.68, EASE.settle],
    [184, 0, EASE.hold],

    [288, 0]
  ];

  tr(
    surprisedMouth,
    "opacity",
    surpriseOpacity
  );

  tr(
    smile,
    "opacity",
    surpriseOpacity.map(
      ([f, value, easing]): MotionKey => [
        f,
        1 - value,
        easing
      ]
    )
  );

  tr(
    smile,
    "scaleX",
    [
      [0, 1, EASE.smooth],

      [35, 0.97, EASE.smooth],
      [78, 1.07, EASE.settle],
      [120, 1, EASE.smooth],
      [133, 0.70, EASE.settle],
      [170, 0.76, EASE.smooth],
      [190, 1.12, EASE.settle],
      [210, 1, EASE.hold],

      [288, 1]
    ]
  );

  tr(
    smile,
    "scaleY",
    [
      [0, 1, EASE.smooth],

      [35, 1.025, EASE.smooth],
      [78, 0.95, EASE.settle],
      [120, 1, EASE.smooth],
      [133, 1.15, EASE.settle],
      [170, 1.14, EASE.smooth],
      [190, 0.94, EASE.settle],
      [210, 1, EASE.hold],

      [288, 1]
    ]
  );

  tr(
    surprisedMouth,
    "scaleX",
    [
      [0, 1, EASE.hold],

      [126, 1, EASE.smooth],
      [138, 1.07, EASE.settle],
      [150, 0.91, EASE.smooth],
      [168, 0.94, EASE.settle],
      [184, 1, EASE.hold],

      [288, 1]
    ]
  );

  tr(
    surprisedMouth,
    "scaleY",
    [
      [0, 1, EASE.hold],

      [126, 0.80, EASE.smooth],
      [138, 1.12, EASE.settle],
      [150, 1.20, EASE.smooth],
      [168, 0.92, EASE.settle],
      [184, 1, EASE.hold],

      [288, 1]
    ]
  );

  tr(
    mouth,
    "y",
    [
      [0, 23, EASE.hold],

      [125, 23, EASE.smooth],
      [139, 24, EASE.decelerate],
      [151, 24.9, EASE.smooth],
      [172, 23.9, EASE.settle],
      [194, 23, EASE.hold],

      [288, 23]
    ]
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
        [144 + delay, 13.6, EASE.decelerate],
        [163 + delay, 14.1, EASE.settle],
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
        [144 + delay, 0.91, EASE.decelerate],
        [164 + delay, 0.96, EASE.settle],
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
  // SHADOW RESPONSE
  //
  // The shadow remains on a fixed ground plane.
  //
  // Its upper portion may overlap the lower silhouette in
  // the lowest pose. Because the shadow is drawn behind the
  // opaque body, this does not introduce a visible seam.
  //
  // This deliberately avoids the detached shadow of r3.
  // ==========================================================

  const altitude = (
    p: number
  ): number => clamp(
    (-floatY(p) + 1) / 13,
    0,
    1
  );

  cyclic(
    shadow,
    "scaleX",
    (p) =>
      0.94 + 0.13 * altitude(p)
  );

  cyclic(
    shadow,
    "scaleY",
    (p) =>
      0.94 + 0.09 * altitude(p)
  );

  cyclic(
    shadow,
    "opacity",
    (p) =>
      0.98 - 0.22 * altitude(p)
  );

  cyclic(
    shadow,
    "x",
    (p) =>
      floatX(p) * 0.85
  );

  // ==========================================================
  // INTERNAL LIGHT RESPONSE
  // ==========================================================

  cyclic(
    crownHighlightId,
    "opacity",
    (p) =>
      0.88
      + 0.035 * Math.sin(
        p * 2 - 0.38
      ),
    uniformSamples(18)
  );

  cyclic(
    bounceId,
    "opacity",
    (p) =>
      0.76
      + 0.045 * Math.sin(
        p * 2 - 1.22
      ),
    uniformSamples(18)
  );

  cyclic(
    sideShadeId,
    "opacity",
    (p) =>
      0.82
      + 0.025 * Math.sin(
        p * 2 - 0.90
      ),
    uniformSamples(18)
  );

  // ==========================================================
  // PARTICLE ANIMATION
  //
  // Short independent appearances.
  // Position resets occur only at zero opacity.
  // ==========================================================

  const particle = (
    target: string,
    baseX: number,
    baseY: number,
    start: number,
    end: number,
    rise: number,
    drift: number,
    peakOpacity: number,
    baseRotation = 0
  ): void => {
    const span = end - start;

    const fadeIn = Math.round(
      start + span * 0.25
    );

    const fadeOut = Math.round(
      start + span * 0.68
    );

    const reset = end + 3;

    tr(
      target,
      "opacity",
      [
        [0, 0, EASE.hold],
        [start, 0, EASE.decelerate],
        [fadeIn, peakOpacity, EASE.smooth],
        [
          fadeOut,
          peakOpacity * 0.62,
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
        [0, baseX, EASE.hold],
        [start, baseX, EASE.smooth],
        [end, baseX + drift, EASE.hold],
        [reset, baseX, EASE.hold],
        [288, baseX]
      ]
    );

    tr(
      target,
      "y",
      [
        [0, baseY, EASE.hold],
        [start, baseY, EASE.smooth],
        [end, baseY - rise, EASE.hold],
        [reset, baseY, EASE.hold],
        [288, baseY]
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
    -111,
    -85,
    15,
    98,
    15,
    -1,
    0.79,
    -12
  );

  particle(
    sparkRight,
    111,
    -77,
    181,
    265,
    16,
    1,
    0.81,
    9
  );

  particle(
    moteLeft,
    -119,
    59,
    34,
    153,
    23,
    1,
    0.63,
    0
  );

  particle(
    moteRight,
    111,
    -99,
    104,
    194,
    15,
    2,
    0.55,
    0
  );

  // ==========================================================
  // FRAME-ZERO SYNCHRONIZATION
  //
  // Resolve the static vertex corresponding to a track.
  // Synchronize the entire cubic pose, including properties
  // that did not vary enough to justify a separate track.
  // ==========================================================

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

  for (const item of flexiblePaths) {
    for (
      let index = 0;
      index < item.points.length;
      index++
    ) {
      const target =
        `${item.target}#p0_${index}`;

      const actual = resolveVertex(target);

      if (!actual || !actual.cubic) {
        throw new Error(
          `Ghost: missing flexible vertex ${target}`
        );
      }

      const pose = vertexPose(
        item.points[index],
        0,
        item.field
      );

      actual.x = round(pose.x);
      actual.y = round(pose.y);

      actual.cubic.rotation =
        round(pose.outRotation);

      actual.cubic.inRotation =
        round(pose.inRotation);

      actual.cubic.inDistance =
        round(pose.inDistance);

      actual.cubic.outDistance =
        round(pose.outDistance);

      delete actual.cubic.distance;
    }
  }

  for (const track of tracks) {
    const first = track.keyframes[0];

    if (
      !first ||
      first.frame !== 0 ||
      typeof first.value !== "number"
    ) {
      throw new Error(
        `Ghost: invalid first key ${track.target}.${track.property}`
      );
    }

    const value = first.value;

    if (track.target.includes("#p")) {
      const point = resolveVertex(
        track.target
      );

      if (!point || !point.cubic) {
        throw new Error(
          `Ghost: missing cubic vertex ${track.target}`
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

        default:
          throw new Error(
            `Ghost: unsupported vertex property ${track.property}`
          );
      }

      continue;
    }

    const node = nodes.get(track.target);

    if (!node) {
      throw new Error(
        `Ghost: missing animation target ${track.target}`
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

      default:
        throw new Error(
          `Ghost: unsupported object property ${track.property}`
        );
    }
  }

  // ==========================================================
  // GEOMETRIC AREA ESTIMATE
  //
  // Sample the actual cubic body contour, not its bounding box.
  //
  // This measures body geometry before runtime rasterization.
  // It excludes decorative particles and the ground shadow.
  //
  // The result is a design diagnostic, not a replacement for
  // the user's background-difference pixel measurement.
  // ==========================================================

  const cubicAt = (
    a: Vec,
    b: Vec,
    c: Vec,
    d: Vec,
    t: number
  ): Vec => {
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
  };

  const contourArea = (
    points: Point[]
  ): number => {
    const samples: Vec[] = [];

    for (let i = 0; i < points.length; i++) {
      const a = points[i];

      const d =
        points[(i + 1) % points.length];

      if (!a.cubic || !d.cubic) {
        throw new Error(
          "Ghost: area calculation requires cubic vertices"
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

      for (let j = 0; j < 32; j++) {
        samples.push(
          cubicAt(
            a,
            b,
            c,
            d,
            j / 32
          )
        );
      }
    }

    let twiceArea = 0;

    for (let i = 0; i < samples.length; i++) {
      const a = samples[i];

      const b =
        samples[(i + 1) % samples.length];

      twiceArea +=
        a.x * b.y - b.x * a.y;
    }

    return Math.abs(twiceArea) * 0.5;
  };

  const bodyShape = shapeNodes.get(bodyId);

  if (!bodyShape?.points) {
    throw new Error(
      "Ghost: missing body geometry"
    );
  }

  const estimatedBodyArea =
    contourArea(bodyShape.points);

  const nominalCanvasArea = 256 * 256;

  const estimatedBodyCoverage =
    estimatedBodyArea / nominalCanvasArea;

  // This lower-bound diagnostic excludes both exposed arms
  // and the outline. Do not enforce the final 55% raster
  // threshold against this partial geometric measurement.

  if (
    !Number.isFinite(estimatedBodyCoverage) ||
    estimatedBodyCoverage < 0.50
  ) {
    throw new Error(
      "Ghost: main body geometry unexpectedly undersized"
    );
  }

  // ==========================================================
  // STRUCTURAL VALIDATION
  //
  // Validate scene references, transforms, cubic geometry,
  // ordered keyframes, loop closure, and numeric ranges.
  //
  // Runtime rendering is still required to establish final
  // visual quality and pixel occupancy.
  // ==========================================================

  if (duration < 240 || duration > 300) {
    throw new Error(
      "Ghost: animation duration outside required range"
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

  for (const shape of shapeNodes.values()) {
    if (
      shape.parent &&
      shape.parent !== "root" &&
      !occupiedIds.has(shape.parent)
    ) {
      throw new Error(
        `Ghost: missing parent ${shape.parent}`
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

    const paths = shape.subpaths
      ? shape.subpaths.map(
          (subpath) => subpath.points
        )
      : shape.points
        ? [shape.points]
        : [];

    for (const points of paths) {
      for (const point of points) {
        if (
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y)
        ) {
          throw new Error(
            `Ghost: invalid point ${shape.id}`
          );
        }

        if (!point.cubic) {
          throw new Error(
            `Ghost: non-cubic vertex ${shape.id}`
          );
        }

        const cubic = point.cubic;

        if (
          !Number.isFinite(cubic.rotation) ||
          (
            cubic.inRotation !== undefined &&
            !Number.isFinite(cubic.inRotation)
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
      let lastPosition = -Infinity;

      for (const stop of shape.fill.gradient.stops) {
        const position = stop.position ?? 0;

        if (
          !Number.isFinite(position) ||
          position < 0 ||
          position > 1 ||
          position < lastPosition
        ) {
          throw new Error(
            `Ghost: invalid gradient stop ${shape.id}`
          );
        }

        lastPosition = position;
      }
    }

    if (
      shape.stroke &&
      (
        !Number.isFinite(shape.stroke.thickness) ||
        shape.stroke.thickness <= 0
      )
    ) {
      throw new Error(
        `Ghost: invalid stroke ${shape.id}`
      );
    }
  }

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
          `Ghost: missing vertex ${label}`
        );
      }
    } else if (!nodes.has(track.target)) {
      throw new Error(
        `Ghost: missing node ${label}`
      );
    }

    const first = keys[0];
    const last = keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Ghost: invalid loop endpoints ${label}`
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
          `Ghost: unordered frames ${label}`
        );
      }

      if (
        typeof key.value !== "number" ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Ghost: invalid key value ${label}`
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
          track.property === "scaleY"
        ) &&
        key.value <= 0
      ) {
        throw new Error(
          `Ghost: invalid animated scale ${label}`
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
            (value) => Number.isFinite(value)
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
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
