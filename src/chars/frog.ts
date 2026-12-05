// rive-mcp by ODU33104. Original vector frog.
// See LICENSE and AGENTS.md.
//
// Frog r1 — Moss Hopper
//
// References:
//   chars-wip/src/chars/ghost.ts
//   chars-wip/src/chars/slime.ts
//   chars-wip/src/chars/octopus.ts
//   chars-wip/src/rivWriter.ts
//   chars-wip/src/designTokens.ts
//   chars-wip/src/charTemplates.ts
//
// Verified external palette keys:
//   bg
//   bgDeep
//   surface
//   primary
//   primaryStrong
//   primarySoft
//   accent
//   accentSoft
//   text
//   textMuted
//   outline
//
// External palette keys consumed: none.
//
// As in ghost, slime and octopus, character-specific colors
// are intentionally authored independently of the caller's
// seed palette to preserve the identity of the animal.
//
// Visual design:
//   - Broad, low, rounded tree-frog silhouette.
//   - Two prominent eye turrets integrated into the body.
//   - Golden irises and horizontal amphibian pupils.
//   - Celadon skin, moss-green shadows and a cream throat.
//   - Large folded hind legs and softly webbed feet.
//   - Soft cheek coloration and restrained skin markings.
//   - Continuous cubic contours without rounded polygons.
//
// Animation:
//   - Independent throat inflation and deflation.
//   - Weight-bearing anticipation before jumping.
//   - Ballistic ascent and descent.
//   - Delayed leg extension and airborne foot tuck.
//   - Landing compression and damped elastic recovery.
//   - Three irregular blinks.
//   - Small asynchronous eye movements.
//   - Brief tongue flick with synchronized mouth opening.
//   - Altitude-dependent soft ground shadow.
//   - Matching loop endpoints.
//
// Contract:
//   - Self-contained TypeScript module.
//   - Canonical 256 x 256 coordinate space.
//   - Existing root group supplied by the caller.
//   - 240–300 frames at 60 fps.
//   - Animation name: idle.
//
// Repository sources and writer property contracts were inspected.
// TypeScript compilation, generated .riv validation and actual Rive
// runtime rendering of this implementation remain unverified.
//
// No repository files or character registry entries have been modified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];

type Keyframe = TrackSpec["keyframes"][number];
type Easing = NonNullable<Keyframe["easing"]>;
type Property = TrackSpec["property"];

type Anchor = [
  x: number,
  y: number,
  rotation: number,
  distance: number
];

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing
];

type Side = -1 | 1;

type BlinkEvent = {
  start: number;
  narrow: number;
  closed: number;
  release: number;
  halfOpen: number;
  end: number;
};

type LegRig = {
  side: Side;
  suffix: string;
  haunch: string;
  hindFoot: string;
  forearm: string;
  foreFoot: string;
};

type EyeRig = {
  side: Side;
  suffix: string;
  socket: string;
  aperture: string;
  gaze: string;
  lid: string;
};

const FPS = 60;
const BASE = 288;
const KAPPA = 0.5523;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const EASE = {
  smooth: [0.42, 0, 0.58, 1],

  breatheIn: [0.32, 0.04, 0.24, 1],
  breatheOut: [0.38, 0, 0.64, 1],

  anticipation: [0.38, 0, 0.74, 1],
  release: [0.36, 0.02, 0.75, 0.72],

  // Exact quadratic displacement when x(t) is linear.
  ascent: [1 / 3, 2 / 3, 2 / 3, 1],
  descent: [1 / 3, 0, 2 / 3, 1 / 3],

  impact: [0.10, 0.48, 0.28, 1],
  rebound: [0.20, 0.68, 0.36, 1],
  settle: [0.34, 0, 0.48, 1],

  blinkClose: [0.48, 0.02, 0.82, 0.54],
  blinkOpen: [0.16, 0.66, 0.30, 1],

  flick: [0.16, 0.72, 0.28, 1],
  retract: [0.48, 0.02, 0.76, 0.82],

  hold: "hold",
  linear: "linear"
} satisfies Record<string, Easing>;

// ============================================================
// NUMERIC UTILITIES
// ============================================================

function clamp(
  value: number,
  lo: number,
  hi: number
): number {
  return Math.max(lo, Math.min(hi, value));
}

function round(value: number): number {
  return Math.round(value * 100000) / 100000;
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function smootherstep(value: number): number {
  const t = clamp(value, 0, 1);

  return t * t * t * (
    t * (t * 6 - 15) + 10
  );
}

function bump(
  frame: number,
  start: number,
  peak: number,
  end: number
): number {
  if (frame <= start || frame >= end) {
    return 0;
  }

  if (frame <= peak) {
    return smootherstep(
      (frame - start) / (peak - start)
    );
  }

  return 1 - smootherstep(
    (frame - peak) / (end - peak)
  );
}

function normalizeAngle(angle: number): number {
  return ((angle % 360) + 360) % 360;
}

// ============================================================
// CUBIC GEOMETRY
// ============================================================

// Equal handles deliberately produce CubicMirroredVertex.
//
// Animated vertices in this module use x and y only.
// No incoming-handle animation is applied to mirrored vertices.

function smooth(
  x: number,
  y: number,
  rotation: number,
  distance: number
): Point {
  return {
    x: round(x),
    y: round(y),
    cubic: {
      rotation: round(normalizeAngle(rotation)),
      distance: round(Math.max(0, distance))
    }
  };
}

function anchors(data: Anchor[]): Point[] {
  return data.map((a) => smooth(...a));
}

function copyPoints(points: Point[]): Point[] {
  return points.map((point) => ({
    ...point,
    ...(point.cubic
      ? { cubic: { ...point.cubic } }
      : {})
  }));
}

// Exact four-vertex cubic approximation of an ellipse.
// Handle lengths are based on the corresponding radius.

function ellipsePoints(
  rx: number,
  ry: number,
  cx = 0,
  cy = 0
): Point[] {
  return [
    smooth(
      cx,
      cy - ry,
      0,
      rx * KAPPA
    ),

    smooth(
      cx + rx,
      cy,
      90,
      ry * KAPPA
    ),

    smooth(
      cx,
      cy + ry,
      180,
      rx * KAPPA
    ),

    smooth(
      cx - rx,
      cy,
      270,
      ry * KAPPA
    )
  ];
}

// Construct a vertically symmetric closed contour.
//
// Input runs clockwise from the upper center vertex,
// around the right half, to the lower center vertex.
//
// Reflection reverses the traversal direction as well as
// the x coordinate, preserving the tangent orientation.
//
// No duplicated center vertices.

function symmetricContour(
  rightHalf: Anchor[]
): Point[] {
  if (rightHalf.length < 5) {
    throw new Error(
      "Frog: symmetric contour requires at least eight vertices"
    );
  }

  const first = rightHalf[0];
  const last = rightHalf[rightHalf.length - 1];

  if (
    Math.abs(first[0]) > 1e-7 ||
    Math.abs(last[0]) > 1e-7
  ) {
    throw new Error(
      "Frog: symmetric contour must begin and end on its axis"
    );
  }

  const right = anchors(rightHalf);

  const left = rightHalf
    .slice(1, -1)
    .reverse()
    .map(([x, y, rotation, distance]) =>
      smooth(
        -x,
        y,
        -rotation,
        distance
      )
    );

  return [...right, ...left];
}

function mirror(
  points: Point[]
): Point[] {
  return points.map((point): Point => ({
    ...point,

    x: -point.x,

    ...(point.cubic
      ? {
          cubic: {
            ...point.cubic,

            rotation: normalizeAngle(
              180 - point.cubic.rotation
            ),

            ...(point.cubic.inRotation !== undefined
              ? {
                  inRotation: normalizeAngle(
                    180 - point.cubic.inRotation
                  )
                }
              : {})
          }
        }
      : {})
  }));
}

function vertexTarget(
  shape: string,
  index: number
): string {
  return `${shape}#p0_${index}`;
}

// ============================================================
// PAINT UTILITIES
// ============================================================

// rivWriter.parseColor accepts #AARRGGBB, not #RRGGBBAA.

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

function paint(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[number, string]>,
  type: "linear" | "radial" = "linear"
): Fill {
  return {
    gradient: gradient(
      x1,
      y1,
      x2,
      y2,
      stops,
      type
    )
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
  // Verified palette keys are documented at the top.
  // No caller palette keys are dereferenced.
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  const dark = theme === "dark";

  const occupiedIds = new Set<string>([
    ...groups.map((group) => group.id),
    ...shapes.map((shape) => shape.id)
  ]);

  const groupIds = new Set<string>(
    groups.map((group) => group.id)
  );

  const shapeMap = new Map<string, ShapeSpec>();

  const trackIds = new Set<string>();

  if (!groupIds.has("root")) {
    throw new Error(
      "Frog: the caller must supply the root group"
    );
  }

  // ==========================================================
  // CHARACTER PALETTE
  //
  // Light yellow-green crown, celadon middle body,
  // cool moss-green lower planes and golden amber eyes.
  //
  // Saturation is concentrated in the eyes and cheek accents.
  // The body remains soft and comparatively restrained.
  // ==========================================================

  const C = {
    ink: dark ? "#304D46" : "#324E45",

    inkSoft: "#54796A",
    crease: "#639780",

    crown: "#D8F1A9",
    crownLight: "#F0F8C5",

    leafLight: "#B9E294",
    leaf: "#8BCB8C",

    jade: "#72BA85",
    jadeMid: "#63AE80",
    jadeDeep: "#4E9675",

    moss: "#4D9474",
    mossDeep: "#397A65",
    mossShadow: "#35685C",

    reflected: "#BCECD0",
    reflectedWarm: "#DBF5B9",

    throatLight: "#FFF6D2",
    throatCream: "#F3EDBC",
    throatMid: "#DCE6A9",
    throatDeep: "#B8D28E",
    throatRim: "#8FB77C",

    white: "#FFFDF3",
    sclera: "#F9FAE8",
    scleraShade: "#DDE8CC",

    irisLight: "#F8E7A0",
    irisGold: "#E7C36A",
    irisAmber: "#C68D45",
    irisDeep: "#97633F",

    pupilDark: "#283A35",
    pupilMid: "#394B3D",
    pupilLight: "#53684D",

    eyeReflection: "#DCEFC1",

    blush: "#EDA88B",
    blushLight: "#FFD9B6",
    blushDeep: "#D78E79",

    mouth: "#354B41",
    mouthDeep: "#3C3437",

    tongue: "#ED9D9D",
    tongueDeep: "#C97988",
    tongueLight: "#FFD1BA",

    shadow: dark ? "#0A211D" : "#567A64"
  };

  const W = {
    outline: 2.75,
    face: 2.10,
    eyelid: 2.65,
    detail: 1.55,
    fine: 1.05,
    highlight: 2.30
  };

  function stroke(
    color = C.ink,
    thickness = W.outline
  ): Stroke {
    return {
      color,
      thickness,
      cap: "round",
      join: "round"
    };
  }

  // ==========================================================
  // SCENE HELPERS
  // ==========================================================

  const id = (name: string): string =>
    `frog-${name}`;

  function register(nodeId: string): void {
    if (occupiedIds.has(nodeId)) {
      throw new Error(
        `Frog: duplicate node ${nodeId}`
      );
    }

    occupiedIds.add(nodeId);
  }

  function group(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): string {
    if (!groupIds.has(parent)) {
      throw new Error(
        `Frog: unknown group parent ${parent}`
      );
    }

    const node: Group = {
      id: id(name),
      parent,
      x,
      y,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      opacity: 1,
      ...extra
    };

    register(node.id);

    groups.push(node);
    groupIds.add(node.id);

    return node.id;
  }

  function addShape(shape: ShapeSpec): string {
    if (
      shape.parent &&
      !groupIds.has(shape.parent)
    ) {
      throw new Error(
        `Frog: unknown shape parent ${shape.parent}`
      );
    }

    register(shape.id);

    shapes.push(shape);
    shapeMap.set(shape.id, shape);

    return shape.id;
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
    return path(
      name,
      parent,

      ellipsePoints(
        width / 2,
        height / 2
      ),

      fill,

      {
        x,
        y,
        ...extra
      }
    );
  }

  function line(
    name: string,
    parent: string,
    points: Point[],
    color = C.ink,
    thickness = W.face,
    opacity = 1,
    extra: Partial<ShapeSpec> = {}
  ): string {
    return addShape({
      id: id(name),

      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: false,

      points: copyPoints(points),

      stroke: stroke(
        color,
        thickness
      ),

      opacity,

      ...extra
    });
  }

  // ==========================================================
  // TIMING HELPERS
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

  function frame(f: number): number {
    return clamp(
      Math.round(f * duration / BASE),
      0,
      duration
    );
  }

  function sourceFrame(f: number): number {
    return f * BASE / duration;
  }

  function addTrack(
    target: string,
    property: Property,
    keyframes: Keyframe[]
  ): void {
    const label = `${target}.${property}`;

    if (trackIds.has(label)) {
      throw new Error(
        `Frog: duplicate animation track ${label}`
      );
    }

    if (keyframes.length < 2) {
      throw new Error(
        `Frog: insufficient animation keys ${label}`
      );
    }

    delete keyframes[keyframes.length - 1].easing;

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

    let previousSourceFrame = -1;

    for (const [f, value, easing] of keys) {
      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value) ||
        f < previousSourceFrame ||
        f < 0 ||
        f > BASE
      ) {
        throw new Error(
          `Frog: invalid motion key ${target}.${property}`
        );
      }

      previousSourceFrame = f;

      const key: Keyframe = {
        frame: frame(f),
        value: round(value),
        easing: easing ?? EASE.smooth
      };

      const previous =
        result[result.length - 1];

      // Speed remapping can collapse adjacent source frames.
      // Keep the later pose instead of writing duplicate keys.

      if (
        previous &&
        previous.frame === key.frame
      ) {
        result[result.length - 1] = key;
      } else {
        result.push(key);
      }
    }

    addTrack(
      target,
      property,
      result
    );
  }

  function sampledTrack(
    target: string,
    property: Property,
    evaluate: (f: number) => number,
    step = 3
  ): void {
    const result: Keyframe[] = [];

    const first = round(evaluate(0));

    for (let f = 0; f < duration; f += step) {
      result.push({
        frame: f,

        value: round(
          evaluate(sourceFrame(f))
        ),

        easing: EASE.linear
      });
    }

    result.push({
      frame: duration,
      value: first
    });

    addTrack(
      target,
      property,
      result
    );
  }

  // ==========================================================
  // SHARED MOTION ENVELOPES
  // ==========================================================

  // Canonical jump:
  //
  //   f100–122: anticipation
  //   f124:     release from the ground
  //   f145:     apex
  //   f166:     touchdown
  //   f174:     maximum landing compression
  //   f188:     first elastic rebound
  //   f208:     recovery
  //
  // The apex is deliberately modest. This allows the frog
  // to retain large eye turrets without leaving the canvas.

  const TAKEOFF = 124;
  const LANDING = 166;
  const JUMP_HEIGHT = 32;

  function altitude(f: number): number {
    if (f <= TAKEOFF || f >= LANDING) {
      return 0;
    }

    const t =
      (f - TAKEOFF) /
      (LANDING - TAKEOFF);

    return JUMP_HEIGHT * 4 * t * (1 - t);
  }

  function anticipation(f: number): number {
    return bump(
      f,
      94,
      119,
      127
    );
  }

  function landingPressure(f: number): number {
    return bump(
      f,
      166,
      174,
      190
    );
  }

  function croak(f: number): number {
    // Long inflation followed by a smaller secondary pulse.
    // The second pulse is deliberately not an identical repeat.

    return clamp(
      0.96 * bump(f, 8, 38, 67) +
      0.43 * bump(f, 68, 82, 97),

      0,
      1
    );
  }

  function quietBreath(f: number): number {
    const p = f / BASE * TAU;

    return (
      0.5 -
      0.5 * Math.cos(p * 3)
    );
  }

  // ==========================================================
  // HIERARCHY
  //
  // root
  //   shadow
  //   motion
  //     hind legs / hind feet
  //     body-pivot
  //       body-space
  //         body skin
  //         throat
  //         forearms / forefeet
  //         eye sockets
  //         facial details
  //         tongue
  //
  // body-pivot is near the ground, not the visual center.
  // Squashing the frog therefore lowers the crown while
  // keeping its weight near the feet.
  // ==========================================================

  const shadow = group(
    "shadow",
    "root",
    0,
    91,

    {
      scaleX: 1,
      scaleY: 0.145
    }
  );

  const motion = group(
    "motion",
    "root",
    0,
    0
  );

  const legs: LegRig[] = [];

  // Rear appendages are created before the body so their
  // inner attachment regions are covered by the torso.

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0 ? "L" : "R";

    const haunch = group(
      `haunch-${suffix}`,
      motion,
      side * 73,
      43,

      {
        rotation: side * 17
      }
    );

    const hindFoot = group(
      `hind-foot-${suffix}`,
      motion,
      side * 81,
      72,

      {
        rotation: side * -7,
        scaleX: 1.12,
        scaleY: 0.88
      }
    );

    legs.push({
      side,
      suffix,
      haunch,
      hindFoot,
      forearm: "",
      foreFoot: ""
    });
  }

  const BODY_PIVOT = 73;

  const bodyPivot = group(
    "body-pivot",
    motion,
    0,
    BODY_PIVOT
  );

  const body = group(
    "body-space",
    bodyPivot,
    0,
    -BODY_PIVOT
  );

  const throat = group(
    "throat",
    body,
    0,
    18
  );

  for (const leg of legs) {
    leg.forearm = group(
      `forearm-${leg.suffix}`,
      body,
      leg.side * 42,
      47,

      {
        rotation: leg.side * -12
      }
    );

    leg.foreFoot = group(
      `fore-foot-${leg.suffix}`,
      leg.forearm,
      0,
      24,

      {
        rotation: leg.side * 5,
        scaleX: 0.78,
        scaleY: 0.82
      }
    );
  }

  const eyes: EyeRig[] = [];

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0 ? "L" : "R";

    const socket = group(
      `eye-socket-${suffix}`,
      body,
      side * 47,
      -57
    );

    const aperture = group(
      `eye-aperture-${suffix}`,
      socket
    );

    const gaze = group(
      `eye-gaze-${suffix}`,
      aperture,
      0,
      0
    );

    eyes.push({
      side,
      suffix,
      socket,
      aperture,
      gaze,
      lid: ""
    });
  }

  const mouthOpen = group(
    "mouth-open",
    body,
    0,
    14,

    {
      scaleX: 0.82,
      scaleY: 0.10,
      opacity: 0
    }
  );

  const tongue = group(
    "tongue",
    body,
    0,
    15,

    {
      rotation: -18,
      scaleX: 0.76,
      scaleY: 0.06,
      opacity: 0
    }
  );

  // ==========================================================
  // 01 — GROUND SHADOW
  //
  // Circular radial gradients are flattened through the
  // shadow group. This avoids rectangular gradient bounds
  // or visible concentric solid ellipses.
  // ==========================================================

  oval(
    "shadow-ambient",
    shadow,
    0,
    0,
    216,
    216,

    paint(
      0,
      0,
      108,
      0,

      [
        [0.00, alpha(C.shadow, dark ? 0.30 : 0.22)],
        [0.32, alpha(C.shadow, dark ? 0.23 : 0.16)],
        [0.67, alpha(C.shadow, 0.07)],
        [1.00, alpha(C.shadow, 0)]
      ],

      "radial"
    )
  );

  oval(
    "shadow-contact",
    shadow,
    0,
    -1,
    151,
    78,

    paint(
      0,
      0,
      75.5,
      0,

      [
        [0.00, alpha(C.shadow, dark ? 0.34 : 0.26)],
        [0.55, alpha(C.shadow, 0.17)],
        [1.00, alpha(C.shadow, 0)]
      ],

      "radial"
    )
  );

  // ==========================================================
  // 02 — WEBBED FOOT GEOMETRY
  //
  // Three rounded toe lobes connected through a shallow web.
  // Every anchor is cubic; no straight or radius vertex.
  //
  // Upper center -> outer toe -> inner web -> middle toe.
  // ==========================================================

  const webbedFootPoints = symmetricContour([
    [0, -12, 0, 7.0],

    [11, -9, 35, 4.7],

    [19, -2, 43, 4.0],

    [23, 5, 90, 3.0],

    [19, 11, 180, 3.5],

    [11, 8, 180, 2.8],

    [6, 13, 145, 2.8],

    [0, 15, 180, 3.4]
  ]);

  function drawFoot(
    name: string,
    parent: string,
    rear: boolean
  ): void {
    path(
      `${name}-shell`,
      parent,
      webbedFootPoints,

      paint(
        -13,
        -11,
        10,
        15,

        [
          [0.00, rear ? C.leaf : C.leafLight],
          [0.30, rear ? C.jade : C.leaf],
          [0.72, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {
        stroke: stroke()
      }
    );

    // Rounded reflected light on the toe pads.

    for (const x of [-17, 0, 17]) {
      const center = x === 0;

      oval(
        `${name}-pad-${x}`,
        parent,
        x,
        center ? 8.7 : 5.9,
        center ? 9.0 : 6.8,
        center ? 5.6 : 4.8,

        solid(
          alpha(C.reflectedWarm, 0.35)
        ),

        {
          rotation:
            center
              ? 0
              : x < 0
                ? -16
                : 16
        }
      );
    }

    // The web folds begin at the palm rather than
    // cutting across the entire foot.

    for (const side of [-1, 1] as const) {
      line(
        `${name}-web-${side}`,
        parent,

        anchors([
          [side * 5.5, -1.2, side * 12 + 90, 2.0],
          [side * 9.7, 5.7, side * -6 + 90, 1.3]
        ]),

        C.mossDeep,
        W.fine,
        0.67
      );
    }

    line(
      `${name}-highlight`,
      parent,

      anchors([
        [-9.5, -6.2, -21, 3.0],
        [0, -8.4, 0, 3.3],
        [8.5, -6.8, 21, 2.4]
      ]),

      C.reflectedWarm,
      W.detail,
      0.62
    );
  }

  // ==========================================================
  // 03 — FOLDED HIND LEGS
  //
  // Large pear-like haunches distinguish the frog from
  // a generic round creature with attached eye stalks.
  // ==========================================================

  const haunchPoints = symmetricContour([
    [0, -37, 0, 13.5],
    [19, -30, 39, 10.0],
    [30, -12, 76, 11.0],
    [31, 10, 101, 10.0],
    [22, 28, 137, 9.0],
    [0, 35, 180, 13.0]
  ]);

  for (const leg of legs) {
    const {
      side,
      suffix,
      haunch,
      hindFoot
    } = leg;

    path(
      `haunch-shell-${suffix}`,
      haunch,
      haunchPoints,

      paint(
        side * -15,
        -31,
        side * 17,
        34,

        [
          [0.00, C.leafLight],
          [0.25, C.leaf],
          [0.62, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {
        stroke: stroke()
      }
    );

    // Restrained lower-plane shading.

    oval(
      `haunch-lower-plane-${suffix}`,
      haunch,
      side * 4,
      12,
      44,
      38,

      paint(
        0,
        -19,
        0,
        19,

        [
          [0.00, alpha(C.mossDeep, 0)],
          [0.52, alpha(C.mossDeep, 0.18)],
          [1.00, alpha(C.mossDeep, 0.42)]
        ]
      )
    );

    // Broad specular patch on the outer knee.

    oval(
      `haunch-glow-${suffix}`,
      haunch,
      side * 10,
      -19,
      25,
      12,

      paint(
        -4,
        -3,
        11,
        5,

        [
          [0.00, alpha(C.crownLight, 0.58)],
          [0.52, alpha(C.crownLight, 0.26)],
          [1.00, alpha(C.crownLight, 0)]
        ]
      ),

      {
        rotation: side * 22
      }
    );

    const kneeCrease = anchors([
      [15, -2, 57, 4.5],
      [21, 8, 92, 4.0],
      [17, 18, 128, 3.5]
    ]);

    line(
      `haunch-crease-${suffix}`,
      haunch,

      side > 0
        ? kneeCrease
        : mirror(kneeCrease),

      C.mossDeep,
      W.detail,
      0.76
    );

    const reflectedRim = anchors([
      [27, 7, 100, 4.0],
      [24, 18, 124, 4.1],
      [17, 25, 145, 2.8]
    ]);

    line(
      `haunch-reflection-${suffix}`,
      haunch,

      side > 0
        ? reflectedRim
        : mirror(reflectedRim),

      C.reflected,
      W.highlight,
      0.37
    );

    drawFoot(
      `hind-foot-${suffix}`,
      hindFoot,
      true
    );
  }

  // ==========================================================
  // 04 — PRIMARY BODY SILHOUETTE
  //
  // Single continuous 20-vertex cubic contour.
  //
  // The two eye turrets emerge directly from the crown.
  // They are not independent circular attachments.
  //
  // Neutral envelope:
  //   body width: approximately 174 px
  //   body top:   -86 px
  //   body base:   72 px
  //
  // Hind legs and feet extend the overall silhouette.
  // ==========================================================

  const bodyPoints = symmetricContour([
    [0, -48, 0, 9.5],

    [19, -54, -35, 6.2],

    [27, -70, -57, 7.2],

    [47, -86, 0, 12.0],

    [68, -76, 43, 10.0],

    [74, -49, 80, 9.5],

    [84, -25, 58, 10.8],

    [87, 4, 90, 12.5],

    [78, 38, 120, 13.0],

    [51, 63, 151, 14.0],

    [0, 72, 180, 20.5]
  ]);

  const bodyShell = path(
    "body-shell",
    body,
    bodyPoints,

    paint(
      -39,
      -79,
      32,
      72,

      [
        [0.00, C.crown],
        [0.22, C.leafLight],
        [0.45, C.leaf],
        [0.70, C.jade],
        [1.00, C.jadeDeep]
      ]
    )
  );

  // Lower plane.
  //
  // A second soft gradient uses the exact same contour,
  // so its edge cannot protrude beyond the shell.

  path(
    "body-lower-shading",
    body,
    bodyPoints,

    paint(
      0,
      -10,
      10,
      74,

      [
        [0.00, alpha(C.mossDeep, 0)],
        [0.45, alpha(C.mossDeep, 0.03)],
        [0.75, alpha(C.mossDeep, 0.18)],
        [1.00, alpha(C.mossShadow, 0.31)]
      ]
    )
  );

  // Warm crown illumination follows both eye domes.

  path(
    "body-crown-light",
    body,
    bodyPoints,

    paint(
      -42,
      -83,
      9,
      -4,

      [
        [0.00, alpha(C.crownLight, 0.51)],
        [0.35, alpha(C.crownLight, 0.23)],
        [0.78, alpha(C.crownLight, 0.04)],
        [1.00, alpha(C.crownLight, 0)]
      ]
    )
  );

  // Soft forehead reflection between the eye turrets.

  oval(
    "forehead-glow",
    body,
    -6,
    -34,
    62,
    23,

    paint(
      -12,
      -5,
      25,
      11,

      [
        [0.00, alpha(C.crownLight, 0.47)],
        [0.40, alpha(C.crownLight, 0.19)],
        [1.00, alpha(C.crownLight, 0)]
      ]
    ),

    {
      rotation: -7
    }
  );

  // Outer shoulder reflection.

  const shoulderReflection = anchors([
    [76, -20, 76, 5.5],
    [81, 0, 91, 7.0],
    [76, 19, 114, 5.5]
  ]);

  line(
    "shoulder-light-L",
    body,

    mirror(shoulderReflection),

    C.reflectedWarm,
    W.highlight,
    0.48
  );

  line(
    "shoulder-reflected-R",
    body,

    shoulderReflection,

    C.reflected,
    W.highlight,
    0.48
  );

  // Subtle irregular skin markings.
  //
  // Small clusters are kept away from the eyes,
  // cheeks and mouth to avoid visual noise.

  const markings: Array<[
    x: number,
    y: number,
    width: number,
    height: number,
    rotation: number,
    opacity: number
  ]> = [
    [-72, -10, 7.2, 5.2, -32, 0.26],
    [-77,   0, 4.8, 3.6, -20, 0.23],
    [-70,  13, 5.5, 4.0,  15, 0.18],

    [71,  -8, 6.6, 4.8,  24, 0.23],
    [77,   3, 5.0, 3.7,  31, 0.21],
    [69,  15, 4.2, 3.3, -13, 0.15]
  ];

  for (let i = 0; i < markings.length; i++) {
    const [
      x,
      y,
      width,
      height,
      rotation,
      opacity
    ] = markings[i];

    oval(
      `skin-mark-${i}`,
      body,
      x,
      y,
      width,
      height,

      solid(C.mossDeep),

      {
        rotation,
        opacity
      }
    );
  }

  // Stroke is emitted after all body paint layers.
  //
  // It remains a single contour rather than accumulating
  // strokes on every gradient overlay.

  addShape({
    id: id("body-outline"),

    parent: body,

    type: "polygon",
    x: 0,
    y: 0,
    closed: true,

    points: copyPoints(bodyPoints),

    stroke: stroke()
  });

  // ==========================================================
  // 05 — INFLATABLE THROAT
  //
  // Top-anchored vocal pouch.
  //
  // Its attachment sits just below the mouth. During a croak
  // the lower membrane expands while the upper attachment
  // remains approximately fixed.
  //
  // All material layers share the same throat transform.
  // ==========================================================

  const throatPoints = symmetricContour([
    [0, 0, 0, 12.0],

    [23, 3, 19, 8.5],

    [38, 14, 55, 7.6],

    [40, 25, 99, 6.8],

    [29, 37, 150, 9.0],

    [0, 43, 180, 13.5]
  ]);

  path(
    "throat-shell",
    throat,
    throatPoints,

    paint(
      -15,
      0,
      14,
      43,

      [
        [0.00, C.throatLight],
        [0.28, C.throatCream],
        [0.65, C.throatMid],
        [1.00, C.throatDeep]
      ]
    ),

    {
      stroke: stroke(
        C.throatRim,
        W.detail
      )
    }
  );

  path(
    "throat-translucency",
    throat,
    throatPoints,

    paint(
      -7,
      13,
      25,
      41,

      [
        [0.00, alpha(C.white, 0.10)],
        [0.50, alpha(C.throatLight, 0.07)],
        [1.00, alpha(C.throatRim, 0.22)]
      ]
    )
  );

  const throatGlow = oval(
    "throat-glow",
    throat,
    -9,
    15,
    43,
    15,

    paint(
      -13,
      -7,
      16,
      7,

      [
        [0.00, alpha(C.white, 0.66)],
        [0.45, alpha(C.white, 0.24)],
        [1.00, alpha(C.white, 0)]
      ]
    ),

    {
      rotation: -8,
      opacity: 0.72
    }
  );

  const throatHighlight = line(
    "throat-highlight",
    throat,

    anchors([
      [-23, 13, -37, 4.0],
      [-14, 8.7, -9, 4.5],
      [-3, 8.0, 9, 3.6]
    ]),

    C.white,
    W.highlight,
    0.37
  );

  // Gentle tension arcs at the lower edge of the pouch.
  // These become slightly more visible during inflation.

  const throatFold = line(
    "throat-lower-fold",
    throat,

    anchors([
      [-20, 30, 36, 5.0],
      [0, 36, 0, 8.0],
      [20, 30, -36, 5.0]
    ]),

    C.throatRim,
    W.fine,
    0.22
  );

  // ==========================================================
  // 06 — FOREARMS AND FRONT FEET
  //
  // Small weight-bearing forearms sit in front of the
  // throat rather than merging into the rear haunches.
  // ==========================================================

  const forearmPoints = symmetricContour([
    [0, -25, 0, 6.6],
    [10, -18, 55, 5.5],
    [13, -3, 90, 6.6],
    [11, 14, 107, 6.4],
    [7, 24, 141, 4.0],
    [0, 27, 180, 4.5]
  ]);

  for (const leg of legs) {
    const {
      side,
      suffix,
      forearm,
      foreFoot
    } = leg;

    // Soft contact shadow where the arm overlaps the belly.

    oval(
      `forearm-contact-${suffix}`,
      body,
      side * 41,
      49,
      31,
      48,

      paint(
        0,
        -24,
        0,
        24,

        [
          [0.00, alpha(C.mossDeep, 0)],
          [0.42, alpha(C.mossDeep, 0.13)],
          [1.00, alpha(C.mossDeep, 0.23)]
        ]
      ),

      {
        rotation: side * -11
      }
    );

    path(
      `forearm-shell-${suffix}`,
      forearm,
      forearmPoints,

      paint(
        -8,
        -24,
        8,
        27,

        [
          [0.00, C.leafLight],
          [0.26, C.leaf],
          [0.68, C.jadeMid],
          [1.00, C.mossDeep]
        ]
      ),

      {
        stroke: stroke()
      }
    );

    const armLight = anchors([
      [-7, -16, 72, 4.2],
      [-8, -5, 90, 4.5],
      [-6, 6, 74, 3.4]
    ]);

    line(
      `forearm-light-${suffix}`,
      forearm,

      side < 0
        ? armLight
        : mirror(armLight),

      C.reflectedWarm,
      W.highlight,
      0.54
    );

    drawFoot(
      `fore-foot-${suffix}`,
      foreFoot,
      false
    );
  }

  // ==========================================================
  // 07 — CHEEKS
  //
  // Peach tones are localized radial gradients, not hard
  // pink circles. Their warm hue contrasts with green skin.
  // ==========================================================

  const cheeks: string[] = [];

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0 ? "L" : "R";

    const cheek = oval(
      `cheek-${suffix}`,
      body,
      side * 59,
      2,
      24,
      15,

      paint(
        -2,
        -1,
        12,
        0,

        [
          [0.00, alpha(C.blush, 0.84)],
          [0.43, alpha(C.blush, 0.69)],
          [0.72, alpha(C.blushDeep, 0.25)],
          [1.00, alpha(C.blushDeep, 0)]
        ],

        "radial"
      ),

      {
        rotation: side * -13,
        opacity: 0.91
      }
    );

    cheeks.push(cheek);

    oval(
      `cheek-light-${suffix}`,
      body,
      side * 59 - 2,
      -0.5,
      9.5,
      3.5,

      solid(
        alpha(C.blushLight, 0.59)
      ),

      {
        rotation: side * -11
      }
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `cheek-freckle-${suffix}-${i}`,
        body,
        side * (54 + i * 4.5),
        2.9 + (i === 1 ? 1.1 : 0),

        i === 1 ? 1.9 : 1.5,
        i === 1 ? 1.9 : 1.5,

        solid(
          alpha(C.blushDeep, 0.48)
        )
      );
    }
  }

  // ==========================================================
  // 08 — EYES
  //
  // Large domed sclerae, golden irises and horizontal
  // amphibian pupils.
  //
  // The pupil shape is intentionally different from the
  // vertical oval eyes of most other character templates.
  //
  // The entire visible eye compresses during a blink.
  // At near closure it hands off to a curved eyelid line.
  // ==========================================================

  for (const eye of eyes) {
    const {
      side,
      suffix,
      socket,
      aperture,
      gaze
    } = eye;

    // Skin rim behind the eye.
    //
    // When the sclera disappears, this remains visible
    // as the natural green upper eyelid.

    oval(
      `eye-skin-rim-${suffix}`,
      socket,
      0,
      0,
      43,
      48,

      paint(
        -7,
        -21,
        8,
        22,

        [
          [0.00, C.crown],
          [0.40, C.leafLight],
          [1.00, C.leaf]
        ]
      )
    );

    oval(
      `eye-sclera-${suffix}`,
      aperture,
      0,
      0,
      39,
      43,

      paint(
        -11,
        -18,
        12,
        21,

        [
          [0.00, C.white],
          [0.43, C.sclera],
          [0.82, "#EEF2D9"],
          [1.00, C.scleraShade]
        ]
      ),

      {
        stroke: stroke(
          C.ink,
          W.face
        )
      }
    );

    // Warm outer iris ring.

    oval(
      `iris-rim-${suffix}`,
      gaze,
      0,
      0.7,
      29.2,
      33.2,

      paint(
        -5,
        -15,
        7,
        16,

        [
          [0.00, C.irisGold],
          [0.46, C.irisAmber],
          [1.00, C.irisDeep]
        ]
      )
    );

    // Luminous upper-left iris.

    oval(
      `iris-core-${suffix}`,
      gaze,
      0,
      0.4,
      26.6,
      30.4,

      paint(
        -7,
        -14,
        8,
        15,

        [
          [0.00, C.irisLight],
          [0.36, C.irisGold],
          [0.76, C.irisAmber],
          [1.00, C.irisDeep]
        ]
      )
    );

    // Fine radial iris marks.
    //
    // Marks are intentionally sparse and very low contrast.

    for (let i = 0; i < 12; i++) {
      const a =
        -Math.PI / 2 +
        i * TAU / 12;

      const x1 =
        Math.cos(a) * 11.4;

      const y1 =
        0.5 + Math.sin(a) * 13.4;

      const x2 =
        Math.cos(a) * 9.3;

      const y2 =
        0.5 + Math.sin(a) * 10.7;

      const direction =
        Math.atan2(
          y2 - y1,
          x2 - x1
        ) / DEG;

      line(
        `iris-ray-${suffix}-${i}`,
        gaze,

        [
          smooth(
            x1,
            y1,
            direction,
            0.6
          ),

          smooth(
            x2,
            y2,
            direction,
            0.6
          )
        ],

        i % 3 === 0
          ? C.irisLight
          : C.irisDeep,

        0.70,
        i % 3 === 0
          ? 0.43
          : 0.24
      );
    }

    // Horizontal frog pupil.

    oval(
      `pupil-${suffix}`,
      gaze,
      0,
      0.1,
      24.0,
      14.8,

      paint(
        0,
        -7.4,
        0,
        7.4,

        [
          [0.00, C.pupilDark],
          [0.62, C.pupilDark],
          [1.00, C.pupilMid]
        ]
      ),

      {
        stroke: stroke(
          C.pupilDark,
          0.85
        )
      }
    );

    // Lower reflected environment light.

    oval(
      `pupil-reflect-${suffix}`,
      gaze,
      2.8,
      5.0,
      10.2,
      2.7,

      solid(
        alpha(C.eyeReflection, 0.23)
      ),

      {
        rotation: -7
      }
    );

    // Main specular reflection.
    //
    // Both eyes share the same world-space light direction.

    oval(
      `eye-shine-main-${suffix}`,
      gaze,
      -5.7,
      -4.1,
      7.1,
      5.2,

      solid(C.white),

      {
        rotation: -18
      }
    );

    oval(
      `eye-shine-secondary-${suffix}`,
      gaze,
      5.0,
      3.8,
      3.0,
      2.8,

      solid(
        alpha(C.white, 0.81)
      )
    );

    oval(
      `eye-shine-iris-${suffix}`,
      gaze,
      -7.7,
      -10.7,
      3.3,
      2.2,

      solid(
        alpha(C.white, 0.65)
      ),

      {
        rotation: -24
      }
    );

    // Natural skin highlight above the eye dome.

    const upperEyeLight = anchors([
      [-15.0, -19.0, -39, 3.8],
      [-8.1, -24.0, -12, 3.5],
      [0.5, -25.0, 6, 2.6]
    ]);

    line(
      `eye-dome-light-${suffix}`,
      socket,
      upperEyeLight,

      C.crownLight,
      W.highlight,
      0.71
    );

    // Curved closed eyelid.
    //
    // Unlike a flattened ellipse, this retains a natural
    // eye expression when the eye is fully shut.

    eye.lid = line(
      `closed-eyelid-${suffix}`,
      socket,

      anchors([
        [-16, -1, 21, 4.1],
        [-8, 2.4, 15, 3.5],
        [0, 3.4, 0, 4.1],
        [8, 2.4, -15, 3.5],
        [16, -1, -21, 4.1]
      ]),

      C.ink,
      W.eyelid,
      0
    );

    // Small nostrils face inward toward the snout.

    oval(
      `nostril-${suffix}`,
      body,
      side * 10.0,
      -18.0,
      4.5,
      2.7,

      solid(C.mossDeep),

      {
        rotation: side * -21,
        opacity: 0.82
      }
    );

    oval(
      `nostril-light-${suffix}`,
      body,
      side * 10.0 - 0.4,
      -19.8,
      3.2,
      1.1,

      solid(
        alpha(C.crownLight, 0.73)
      ),

      {
        rotation: side * -21
      }
    );
  }

  // ==========================================================
  // 09 — MOUTH
  //
  // A long, shallow smile emphasizes the broad frog face.
  // The center vertices respond subtly to throat inflation.
  // ==========================================================

  const smilePoints = anchors([
    [-47, 4.0, 25, 6.8],

    [-30, 10.6, 14, 8.5],

    [0, 14.0, 0, 12.0],

    [30, 10.6, -14, 8.5],

    [47, 4.0, -25, 6.8]
  ]);

  // Lower lip reflection.

  line(
    "lower-lip-reflection",
    body,

    anchors([
      [-24, 16.8, 12, 6.8],
      [0, 19.1, 0, 9.2],
      [24, 16.8, -12, 6.8]
    ]),

    C.throatLight,
    W.highlight,
    0.43
  );

  // Small opening for the tongue flick.

  oval(
    "mouth-cavity",
    mouthOpen,
    0,
    0,
    36,
    17,

    paint(
      0,
      -8.5,
      0,
      8.5,

      [
        [0.00, C.mouth],
        [1.00, C.mouthDeep]
      ]
    ),

    {
      stroke: stroke(
        C.ink,
        W.face
      )
    }
  );

  const smile = line(
    "smile",
    body,
    smilePoints,

    C.ink,
    W.face,
    1
  );

  // Smile corners are softly rounded rather than sharply
  // terminating as straight mouth strokes.

  for (const side of [-1, 1] as const) {
    const suffix =
      side < 0 ? "L" : "R";

    const corner = anchors([
      [45.0, 5.4, -36, 1.7],
      [47.3, 3.3, -64, 1.4],
      [47.8, 0.3, -90, 1.0]
    ]);

    line(
      `smile-corner-${suffix}`,
      body,

      side > 0
        ? corner
        : mirror(corner),

      C.ink,
      W.detail,
      0.92
    );
  }

  // ==========================================================
  // 10 — TONGUE
  //
  // A short rounded tongue, not a long detached projectile.
  //
  // The tongue grows from its upper attachment, reaches
  // briefly toward the right cheek, then retracts.
  // ==========================================================

  const tonguePoints = symmetricContour([
    [0, -4, 0, 4.0],

    [6.3, -2, 46, 3.0],

    [8.1, 6.5, 88, 4.2],

    [8.9, 17.5, 85, 4.8],

    [7.3, 25.3, 121, 3.9],

    [0, 29.0, 180, 4.7]
  ]);

  path(
    "tongue-shell",
    tongue,
    tonguePoints,

    paint(
      -4,
      0,
      6,
      29,

      [
        [0.00, C.tongueDeep],
        [0.25, C.tongue],
        [0.64, "#F4AEAA"],
        [1.00, C.tongue]
      ]
    ),

    {
      stroke: stroke(
        C.ink,
        W.face
      )
    }
  );

  line(
    "tongue-center-fold",
    tongue,

    anchors([
      [0, 3, 90, 2.1],
      [-0.4, 10, 92, 2.8],
      [0, 17, 88, 2.4]
    ]),

    C.tongueDeep,
    W.fine,
    0.63
  );

  oval(
    "tongue-tip-light",
    tongue,
    -2.1,
    22.6,
    7.2,
    6.0,

    solid(
      alpha(C.tongueLight, 0.76)
    ),

    {
      rotation: -18
    }
  );

  // ==========================================================
  // 11 — JUMP TRANSLATION
  //
  // Separate translation from body deformation.
  //
  // Ascent and descent are two quadratic displacement
  // segments with matched zero velocity at the apex.
  //
  // There is no slow ease-in at the instant of takeoff.
  // ==========================================================

  tr(
    motion,
    "y",

    [
      [0, 0, EASE.hold],

      [TAKEOFF, 0, EASE.ascent],

      [145, -JUMP_HEIGHT, EASE.descent],

      [LANDING, 0, EASE.hold],

      [BASE, 0]
    ]
  );

  // Small lateral transfer of weight, centered again
  // before the next cycle begins.

  tr(
    motion,
    "x",

    [
      [0, 0],

      [40, -0.7],

      [84, 0.4],

      [104, -0.5],

      [122, 0],

      [145, 0.9],

      [166, 0],

      [177, -0.8],

      [188, 0.5],

      [204, 0],

      [BASE, 0]
    ]
  );

  // ==========================================================
  // 12 — BODY SQUASH AND STRETCH
  //
  // Compression is referenced to the lower body pivot.
  //
  // Anticipation:
  //   lowered crown, broader cheeks, compressed torso.
  //
  // Release:
  //   rapid vertical extension and narrower torso.
  //
  // Landing:
  //   compression peaks AFTER ground contact.
  //
  // Recovery:
  //   two progressively smaller elastic oscillations.
  // ==========================================================

  tr(
    bodyPivot,
    "scaleY",

    [
      [0, 1.000],

      [34, 1.012, EASE.breatheOut],

      [67, 1.000],

      [83, 1.009],

      [97, 1.000, EASE.anticipation],

      [110, 0.925, EASE.anticipation],

      [119, 0.850, EASE.hold],

      [122, 0.850, EASE.release],

      [127, 1.075, EASE.settle],

      [135, 1.040],

      [145, 0.991],

      [156, 1.025, EASE.release],

      [166, 1.048, EASE.impact],

      [174, 0.854, EASE.rebound],

      [187, 1.041, EASE.settle],

      [196, 0.983, EASE.rebound],

      [204, 1.008, EASE.settle],

      [213, 1.000],

      [241, 1.008],

      [260, 1.000],

      [BASE, 1.000]
    ]
  );

  tr(
    bodyPivot,
    "scaleX",

    [
      [0, 1.000],

      [34, 1.006],

      [67, 1.000],

      [83, 1.004],

      [97, 1.000, EASE.anticipation],

      [110, 1.048, EASE.anticipation],

      [119, 1.090, EASE.hold],

      [122, 1.090, EASE.release],

      [127, 0.956, EASE.settle],

      [135, 0.978],

      [145, 1.009],

      [156, 0.987],

      [166, 0.975, EASE.impact],

      [174, 1.096, EASE.rebound],

      [187, 0.978, EASE.settle],

      [196, 1.012, EASE.rebound],

      [204, 0.996, EASE.settle],

      [213, 1.000],

      [241, 1.004],

      [260, 1.000],

      [BASE, 1.000]
    ]
  );

  // Very small rotational recovery.
  //
  // The primary jumping motion remains vertical.
  // Large whole-body tilts would obscure the broad silhouette.

  tr(
    bodyPivot,
    "rotation",

    [
      [0, 0],

      [43, -0.40],

      [86, 0.30],

      [119, -0.45],

      [128, 0.30],

      [145, 0.65],

      [166, -0.35],

      [175, -0.55],

      [188, 0.30],

      [201, -0.12],

      [214, 0],

      [BASE, 0]
    ]
  );

  // ==========================================================
  // 13 — THROAT INFLATION
  //
  // Independent of the body breathing track.
  //
  // Vertical expansion is stronger than horizontal expansion,
  // producing the characteristic vocal-pouch inflation.
  //
  // The throat's highest attachment remains fixed near
  // the mouth, while its lower membrane expands downward.
  // ==========================================================

  sampledTrack(
    throat,
    "scaleX",

    (f) => {
      const voice = croak(f);

      const breath =
        quietBreath(f) *
        (1 - anticipation(f));

      const flight =
        altitude(f) / JUMP_HEIGHT;

      const impact =
        landingPressure(f);

      return (
        1 +
        voice * 0.090 +
        breath * 0.009 -
        flight * 0.025 +
        impact * 0.035
      );
    },

    2
  );

  sampledTrack(
    throat,
    "scaleY",

    (f) => {
      const voice = croak(f);

      const breath =
        quietBreath(f) *
        (1 - anticipation(f));

      const flight =
        altitude(f) / JUMP_HEIGHT;

      const impact =
        landingPressure(f);

      return (
        1 +
        voice * 0.145 +
        breath * 0.012 -
        flight * 0.065 -
        impact * 0.038
      );
    },

    2
  );

  sampledTrack(
    throat,
    "y",

    (f) =>
      18 -
      croak(f) * 0.9 +
      landingPressure(f) * 0.7,

    3
  );

  // A slight delayed optical response creates a feeling
  // of tension in the expanding membrane.

  sampledTrack(
    throatGlow,
    "opacity",

    (f) =>
      clamp(
        0.72 +
        croak(f - 2) * 0.22,

        0,
        1
      ),

    3
  );

  sampledTrack(
    throatHighlight,
    "opacity",

    (f) =>
      0.37 +
      croak(f - 3) * 0.32,

    3
  );

  sampledTrack(
    throatFold,
    "opacity",

    (f) =>
      0.22 +
      croak(f - 2) * 0.28 +
      landingPressure(f) * 0.13,

    3
  );

  // Smile geometry follows the upper throat attachment.
  //
  // Only x/y vertex properties are used. These are valid
  // for CubicMirroredVertex and do not require independent
  // incoming-handle distances.

  for (const index of [1, 2, 3]) {
    const point = smilePoints[index];

    const amount =
      index === 2
        ? 2.0
        : 0.75;

    sampledTrack(
      vertexTarget(smile, index),
      "y",

      (f) =>
        point.y +
        croak(f - 1) * amount -
        anticipation(f) * amount * 0.35 +
        landingPressure(f) * amount * 0.42,

      2
    );
  }

  // ==========================================================
  // 14 — HIND LEG MOTION
  //
  // Rear legs store energy during anticipation.
  //
  // Their extension begins after the body release, and the
  // toes tuck slightly later than the knees during flight.
  //
  // Landing contact occurs at frame 166, followed by
  // compression and elastic recoil.
  // ==========================================================

  for (const leg of legs) {
    const {
      side,
      haunch,
      hindFoot
    } = leg;

    const lateralDelay =
      side < 0 ? 0 : 2;

    tr(
      haunch,
      "x",

      [
        [0, side * 73],

        [48, side * 73.5],

        [93, side * 73],

        [108, side * 76.5],

        [119, side * 79.0],

        [124 + lateralDelay, side * 79.0, EASE.release],

        [132 + lateralDelay, side * 71.0, EASE.settle],

        [145 + lateralDelay, side * 69.0],

        [157, side * 73.0],

        [166, side * 74.0, EASE.impact],

        [175 + lateralDelay, side * 80.0, EASE.rebound],

        [188, side * 72.0],

        [199, side * 74.0],

        [212, side * 73.0],

        [BASE, side * 73.0]
      ]
    );

    tr(
      haunch,
      "y",

      [
        [0, 43],

        [48, 43.6],

        [93, 43],

        [111, 47.5],

        [120, 51.0],

        [124 + lateralDelay, 51.0, EASE.release],

        [131 + lateralDelay, 42.0],

        [142 + lateralDelay, 36.0],

        [154, 39.5],

        [166, 43.0, EASE.impact],

        [175 + lateralDelay, 51.5, EASE.rebound],

        [188, 41.0],

        [199, 44.0],

        [212, 43.0],

        [BASE, 43]
      ]
    );

    tr(
      haunch,
      "rotation",

      [
        [0, side * 17],

        [92, side * 17],

        [112, side * 27],

        [120, side * 32],

        [125 + lateralDelay, side * 32, EASE.release],

        [134 + lateralDelay, side * 4],

        [145 + lateralDelay, side * -7],

        [157, side * 8],

        [166, side * 15, EASE.impact],

        [176 + lateralDelay, side * 30, EASE.rebound],

        [188, side * 13],

        [199, side * 19],

        [213, side * 17],

        [BASE, side * 17]
      ]
    );

    tr(
      haunch,
      "scaleX",

      [
        [0, 1],

        [94, 1],

        [119, 1.070],

        [124 + lateralDelay, 1.070, EASE.release],

        [134, 0.940],

        [145, 0.970],

        [166, 1.000, EASE.impact],

        [175, 1.080, EASE.rebound],

        [188, 0.985],

        [205, 1.000],

        [BASE, 1]
      ]
    );

    tr(
      haunch,
      "scaleY",

      [
        [0, 1],

        [94, 1],

        [119, 0.865],

        [124 + lateralDelay, 0.865, EASE.release],

        [133, 1.075],

        [145, 0.960],

        [158, 1.025],

        [166, 1.000, EASE.impact],

        [175, 0.870, EASE.rebound],

        [188, 1.025],

        [205, 1.000],

        [BASE, 1]
      ]
    );

    // The toes stay planted while the knees spread.
    // Only the flight interval moves them vertically.

    tr(
      hindFoot,
      "x",

      [
        [0, side * 81],

        [120, side * 81],

        [127 + lateralDelay, side * 81],

        [139 + lateralDelay, side * 73],

        [149 + lateralDelay, side * 72],

        [160, side * 79],

        [166, side * 81],

        [176, side * 81],

        [BASE, side * 81]
      ]
    );

    tr(
      hindFoot,
      "y",

      [
        [0, 72, EASE.hold],

        [127 + lateralDelay, 72, EASE.release],

        [137 + lateralDelay, 64],

        [148 + lateralDelay, 58],

        [159, 65, EASE.release],

        [166, 72, EASE.hold],

        [BASE, 72]
      ]
    );

    tr(
      hindFoot,
      "rotation",

      [
        [0, side * -7],

        [95, side * -7],

        [119, side * -10],

        [128 + lateralDelay, side * -14],

        [140 + lateralDelay, side * 19],

        [151 + lateralDelay, side * 26],

        [160, side * 4],

        [166, side * -7],

        [175, side * -10],

        [191, side * -5],

        [207, side * -7],

        [BASE, side * -7]
      ]
    );

    tr(
      hindFoot,
      "scaleY",

      [
        [0, 0.88],

        [96, 0.88],

        [120, 0.82],

        [130 + lateralDelay, 0.91],

        [145 + lateralDelay, 0.79],

        [166, 0.88, EASE.impact],

        [173, 0.79, EASE.rebound],

        [187, 0.91],

        [205, 0.88],

        [BASE, 0.88]
      ]
    );
  }

  // ==========================================================
  // 15 — FRONT LEG FOLLOW-THROUGH
  //
  // Forearms and hands lag the rear-leg action.
  // Their smaller range makes the jump feel coordinated,
  // rather than like four identical flapping limbs.
  // ==========================================================

  for (const leg of legs) {
    const {
      side,
      forearm,
      foreFoot
    } = leg;

    const delay =
      side < 0 ? 0 : 2;

    tr(
      forearm,
      "rotation",

      [
        [0, side * -12],

        [55, side * -11],

        [94, side * -12],

        [111, side * -17],

        [121, side * -23],

        [128 + delay, side * -25],

        [138 + delay, side * 8],

        [149 + delay, side * 14],

        [159, side * -4],

        [166, side * -15, EASE.impact],

        [177 + delay, side * -25, EASE.rebound],

        [189, side * -8],

        [199, side * -14],

        [212, side * -12],

        [BASE, side * -12]
      ]
    );

    tr(
      forearm,
      "y",

      [
        [0, 47],

        [94, 47],

        [120, 49.5],

        [129 + delay, 49],

        [142 + delay, 42.5],

        [151 + delay, 42],

        [160, 45],

        [166, 47, EASE.impact],

        [176, 49.5, EASE.rebound],

        [189, 46],

        [207, 47],

        [BASE, 47]
      ]
    );

    tr(
      foreFoot,
      "rotation",

      [
        [0, side * 5],

        [95, side * 5],

        [121, side * 10],

        [132 + delay, side * -16],

        [143 + delay, side * -23],

        [152 + delay, side * -16],

        [166, side * 5],

        [177, side * 12],

        [190, side * 2],

        [205, side * 5],

        [BASE, side * 5]
      ]
    );

    tr(
      foreFoot,
      "scaleY",

      [
        [0, 0.82],

        [95, 0.82],

        [121, 0.76],

        [133 + delay, 0.89],

        [149 + delay, 0.80],

        [166, 0.82],

        [176, 0.76],

        [188, 0.85],

        [205, 0.82],

        [BASE, 0.82]
      ]
    );
  }

  // ==========================================================
  // 16 — EYE SECONDARY MOTION
  //
  // Eye centers remain inside the integrated crown.
  //
  // The small displacement range is deliberate: a large
  // independent eye bounce would detach the eye from the
  // silhouette or cause the sclera to cross the outline.
  // ==========================================================

  for (const eye of eyes) {
    const {
      side,
      socket,
      gaze
    } = eye;

    const delay =
      side < 0 ? 0 : 2;

    tr(
      socket,
      "y",

      [
        [0, -57],

        [92, -57],

        [118, -56.3],

        [128 + delay, -55.8],

        [138 + delay, -57.8],

        [148 + delay, -57.1],

        [166, -57.0],

        [177 + delay, -55.6],

        [190, -57.6],

        [205, -57.0],

        [BASE, -57]
      ]
    );

    // Both pupils move in the same direction.
    // Maximum travel is limited to approximately 2 px
    // so the iris cannot cross the sclera boundary.

    tr(
      gaze,
      "x",

      [
        [0, 0],

        [22, 0, EASE.hold],

        [30, -1.8, EASE.settle],

        [43, -1.8, EASE.hold],

        [54, 0],

        [94, 0, EASE.hold],

        [105, 0.6],

        [122, 0.8],

        [135, 0.3],

        [166, 0],

        [209, 0, EASE.hold],

        [218, 1.8],

        [233, 1.9],

        [246, 0],

        [BASE, 0]
      ]
    );

    tr(
      gaze,
      "y",

      [
        [0, 0],

        [25, -0.7],

        [48, -0.5],

        [67, 0],

        [101, 0],

        [119, -1.0],

        [127, -1.5],

        [141, -0.9],

        [153, 1.2],

        [166, 0.8],

        [178, 0.4],

        [193, 0],

        [220, 0.7],

        [239, 0.3],

        [250, 0],

        [BASE, 0]
      ]
    );
  }

  // ==========================================================
  // 17 — BLINKS
  //
  // Uneven intervals and asymmetrical timing.
  //
  // Each blink has:
  //   1. subtle pre-narrowing
  //   2. rapid closure
  //   3. short closed hold
  //   4. faster initial opening
  //   5. slower final recovery
  //
  // Eye compression and eyelid visibility are synchronized.
  // ==========================================================

  const blinkEvents: BlinkEvent[] = [
    {
      start: 54,
      narrow: 57,
      closed: 60,
      release: 62,
      halfOpen: 65,
      end: 70
    },

    {
      start: 108,
      narrow: 112,
      closed: 116,
      release: 120,
      halfOpen: 123,
      end: 128
    },

    {
      start: 253,
      narrow: 256,
      closed: 259,
      release: 261,
      halfOpen: 264,
      end: 270
    }
  ];

  for (const eye of eyes) {
    const {
      side,
      aperture,
      lid
    } = eye;

    const scaleKeys: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const widthKeys: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const opacityKeys: MotionKey[] = [
      [0, 1, EASE.hold]
    ];

    const lidKeys: MotionKey[] = [
      [0, 0, EASE.hold]
    ];

    for (let i = 0; i < blinkEvents.length; i++) {
      const event = blinkEvents[i];

      // One-frame binocular offset on the first and last
      // blink. The jump-related blink remains synchronized.

      const delay =
        side > 0 && i !== 1
          ? 1
          : 0;

      const start = event.start + delay;
      const narrow = event.narrow + delay;
      const closed = event.closed + delay;
      const release = event.release + delay;
      const halfOpen = event.halfOpen + delay;
      const end = event.end + delay;

      scaleKeys.push(
        [start, 1.000, EASE.blinkClose],

        [narrow, 0.790, EASE.blinkClose],

        [closed, 0.045, EASE.hold],

        [release, 0.045, EASE.blinkOpen],

        [halfOpen, 0.680, EASE.blinkOpen],

        [end, 1.000, EASE.hold]
      );

      widthKeys.push(
        [start, 1.000],

        [narrow, 1.012],

        [closed, 1.035, EASE.hold],

        [release, 1.035],

        [halfOpen, 1.012],

        [end, 1.000, EASE.hold]
      );

      opacityKeys.push(
        [start, 1, EASE.hold],

        [narrow, 1, EASE.blinkClose],

        [closed, 0, EASE.hold],

        [release, 0, EASE.blinkOpen],

        [halfOpen, 1, EASE.hold],

        [end, 1, EASE.hold]
      );

      lidKeys.push(
        [start, 0, EASE.hold],

        [narrow, 0, EASE.blinkClose],

        [closed, 1, EASE.hold],

        [release, 1, EASE.blinkOpen],

        [halfOpen, 0, EASE.hold],

        [end, 0, EASE.hold]
      );
    }

    scaleKeys.push([BASE, 1]);
    widthKeys.push([BASE, 1]);
    opacityKeys.push([BASE, 1]);
    lidKeys.push([BASE, 0]);

    tr(
      aperture,
      "scaleY",
      scaleKeys
    );

    tr(
      aperture,
      "scaleX",
      widthKeys
    );

    tr(
      aperture,
      "opacity",
      opacityKeys
    );

    tr(
      lid,
      "opacity",
      lidKeys
    );
  }

  // ==========================================================
  // 18 — TONGUE FLICK
  //
  // Performed after landing recovery.
  //
  // Mouth opening precedes the tongue by several frames.
  // The tongue tip changes direction slightly after extension.
  // Retraction finishes before the mouth closes.
  // ==========================================================

  tr(
    mouthOpen,
    "scaleY",

    [
      [0, 0.10, EASE.hold],

      [216, 0.10, EASE.blinkOpen],

      [221, 0.78],

      [225, 1.00],

      [232, 0.86],

      [237, 0.59, EASE.retract],

      [243, 0.10, EASE.hold],

      [BASE, 0.10]
    ]
  );

  tr(
    mouthOpen,
    "scaleX",

    [
      [0, 0.82, EASE.hold],

      [216, 0.82],

      [222, 1.00],

      [231, 0.95],

      [238, 0.88],

      [243, 0.82, EASE.hold],

      [BASE, 0.82]
    ]
  );

  tr(
    mouthOpen,
    "opacity",

    [
      [0, 0, EASE.hold],

      [216, 0],

      [219, 1, EASE.hold],

      [239, 1],

      [243, 0, EASE.hold],

      [BASE, 0]
    ]
  );

  tr(
    tongue,
    "scaleY",

    [
      [0, 0.06, EASE.hold],

      [220, 0.06, EASE.flick],

      [224, 0.89, EASE.flick],

      [227, 1.00],

      [230, 0.87, EASE.retract],

      [235, 0.31, EASE.retract],

      [239, 0.06, EASE.hold],

      [BASE, 0.06]
    ]
  );

  tr(
    tongue,
    "scaleX",

    [
      [0, 0.76, EASE.hold],

      [220, 0.76],

      [224, 0.91],

      [227, 1.00],

      [231, 0.94],

      [235, 0.83],

      [239, 0.76, EASE.hold],

      [BASE, 0.76]
    ]
  );

  tr(
    tongue,
    "rotation",

    [
      [0, -18, EASE.hold],

      [220, -18, EASE.flick],

      [224, -29],

      [227, -36],

      [230, -29, EASE.retract],

      [235, -17],

      [239, -18, EASE.hold],

      [BASE, -18]
    ]
  );

  tr(
    tongue,
    "x",

    [
      [0, 0, EASE.hold],

      [220, 0],

      [224, 1.2],

      [227, 2.0],

      [231, 1.1],

      [239, 0, EASE.hold],

      [BASE, 0]
    ]
  );

  tr(
    tongue,
    "opacity",

    [
      [0, 0, EASE.hold],

      [220, 0],

      [222, 1, EASE.hold],

      [235, 1],

      [239, 0, EASE.hold],

      [BASE, 0]
    ]
  );

  // Small cheek response follows the tongue motion.

  for (let i = 0; i < cheeks.length; i++) {
    const amount =
      i === 1 ? 0.09 : 0.04;

    sampledTrack(
      cheeks[i],
      "opacity",

      (f) =>
        clamp(
          0.91 +
          bump(f, 218, 230, 247) * amount,

          0,
          1
        ),

      3
    );
  }

  // ==========================================================
  // 19 — ALTITUDE-DEPENDENT SHADOW
  //
  // As the frog rises, its shadow becomes slightly wider,
  // softer and less opaque.
  //
  // A separate pressure term broadens the shadow during
  // landing without moving the shadow off the ground.
  // ==========================================================

  sampledTrack(
    shadow,
    "scaleX",

    (f) => {
      const height =
        altitude(f) / JUMP_HEIGHT;

      return (
        1 +
        height * 0.105 +
        anticipation(f) * 0.035 +
        landingPressure(f) * 0.045
      );
    },

    2
  );

  sampledTrack(
    shadow,
    "scaleY",

    (f) => {
      const height =
        altitude(f) / JUMP_HEIGHT;

      return (
        0.145 +
        height * 0.038 -
        landingPressure(f) * 0.012
      );
    },

    2
  );

  sampledTrack(
    shadow,
    "opacity",

    (f) => {
      const height =
        altitude(f) / JUMP_HEIGHT;

      return clamp(
        lerp(1, 0.47, height) +
        landingPressure(f) * 0.04,

        0,
        1
      );
    },

    2
  );

  // ==========================================================
  // 20 — CONTRACT VALIDATION
  //
  // Validate node identifiers, target compatibility,
  // cubic geometry and animation keyframe invariants.
  //
  // These checks do not replace actual Rive rendering
  // or transformed-contour bounds tests.
  // ==========================================================

  for (const shape of shapeMap.values()) {
    if (shape.type !== "polygon") {
      throw new Error(
        `Frog: unexpected non-cubic shape ${shape.id}`
      );
    }

    const points = shape.points;

    if (!points || points.length < 2) {
      throw new Error(
        `Frog: insufficient path vertices ${shape.id}`
      );
    }

    if (
      shape.closed !== false &&
      points.length !== 4 &&
      points.length < 8
    ) {
      throw new Error(
        `Frog: closed contour requires four or at least eight vertices: ${shape.id}`
      );
    }

    for (const point of points) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.radius !== undefined ||
        !point.cubic
      ) {
        throw new Error(
          `Frog: invalid cubic vertex ${shape.id}`
        );
      }

      const cubic = point.cubic;

      if (
        !Number.isFinite(cubic.rotation) ||
        cubic.distance === undefined ||
        !Number.isFinite(cubic.distance) ||
        cubic.distance < 0
      ) {
        throw new Error(
          `Frog: invalid cubic handle ${shape.id}`
        );
      }
    }
  }

  for (const track of tracks) {
    const label =
      `${track.target}.${track.property}`;

    if (track.target.includes("#p")) {
      const match =
        /^(.*)#p0_(\d+)$/.exec(
          track.target
        );

      if (!match) {
        throw new Error(
          `Frog: invalid vertex target ${label}`
        );
      }

      const shape = shapeMap.get(match[1]);

      const point =
        shape?.points?.[Number(match[2])];

      if (!point?.cubic) {
        throw new Error(
          `Frog: missing cubic vertex ${label}`
        );
      }

      const allowedVertexProperties =
        new Set<Property>([
          "x",
          "y",
          "rotation",
          "inDistance",
          "outDistance"
        ]);

      if (
        !allowedVertexProperties.has(
          track.property
        )
      ) {
        throw new Error(
          `Frog: unsupported vertex property ${label}`
        );
      }

      const cubic = point.cubic;

      const incoming =
        cubic.inDistance ??
        cubic.distance ??
        0;

      const outgoing =
        cubic.outDistance ??
        cubic.distance ??
        0;

      const detached =
        cubic.inRotation !== undefined;

      const mirrored =
        !detached &&
        incoming === outgoing;

      if (
        mirrored &&
        (
          track.property === "inDistance" ||
          track.property === "outDistance"
        )
      ) {
        throw new Error(
          `Frog: mirrored handle animation ${label}`
        );
      }

      if (
        detached &&
        track.property === "rotation"
      ) {
        throw new Error(
          `Frog: detached rotation animation ${label}`
        );
      }
    } else {
      if (
        !groupIds.has(track.target) &&
        !shapeMap.has(track.target)
      ) {
        throw new Error(
          `Frog: missing animation target ${label}`
        );
      }
    }

    const keys = track.keyframes;

    const first = keys[0];

    const last =
      keys[keys.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Frog: incomplete animation loop ${label}`
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||
      Math.abs(first.value - last.value) > 1e-6
    ) {
      throw new Error(
        `Frog: discontinuous loop ${label}`
      );
    }

    let previousFrame = -1;

    for (const key of keys) {
      if (
        !Number.isInteger(key.frame) ||
        key.frame <= previousFrame ||
        key.frame < 0 ||
        key.frame > duration ||
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Frog: invalid animation key ${label}`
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
          `Frog: opacity outside 0–1 ${label}`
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
          `Frog: invalid non-positive scale ${label}`
        );
      }

      previousFrame = key.frame;
    }
  }

  // Neutral silhouette check.
  //
  // Eye turrets and rear feet establish the vertical extent.
  // All silhouette vertices are measured in canonical
  // character coordinates before caller scaling.
  //
  // Neutral height: approximately 175 px.
  // Deep anticipation and landing are designed to retain
  // at least 55% of the canonical 256 px canvas.
  //
  // Continuous transformed bounds are not asserted here:
  // those require a full animation evaluator or Rive runtime.

  const shell = shapeMap.get(bodyShell);

  if (!shell?.points) {
    throw new Error(
      "Frog: missing primary body contour"
    );
  }

  const crownTop = Math.min(
    ...shell.points.map((point) => point.y)
  );

  const neutralFootBottom =
    72 + 15 * 0.88;

  const neutralHeight =
    neutralFootBottom -
    crownTop +
    W.outline;

  if (neutralHeight < 256 * 0.55) {
    throw new Error(
      "Frog: neutral silhouette is below minimum height"
    );
  }

  // Conservative nominal compression estimate.
  // Does not claim exact transformed cubic bounds.

  const compressedTop =
    BODY_PIVOT +
    (crownTop - BODY_PIVOT) * 0.85;

  const compressedHeight =
    neutralFootBottom -
    compressedTop;

  if (compressedHeight < 256 * 0.55) {
    throw new Error(
      "Frog: nominal compressed silhouette is too small"
    );
  }

  if (
    duration < 240 ||
    duration > 300
  ) {
    throw new Error(
      "Frog: duration outside required range"
    );
  }

  // ==========================================================
  // FINAL ANIMATION
  //
  // Suggested review frames at speed = 1:
  //
  //   f000 / 0.000 s:
  //     Neutral pose. Broad silhouette, folded legs,
  //     golden eyes and cream throat.
  //
  //   f038 / 0.633 s:
  //     Maximum primary throat inflation.
  //
  //   f060 / 1.000 s:
  //     First natural blink.
  //
  //   f082 / 1.367 s:
  //     Smaller secondary throat pulse.
  //
  //   f119 / 1.983 s:
  //     Maximum anticipation. Knees spread, body compressed,
  //     eyes closed briefly.
  //
  //   f127 / 2.117 s:
  //     Rapid release and vertical body extension.
  //
  //   f145 / 2.417 s:
  //     Jump apex. Hind feet tucked, forearms following.
  //
  //   f166 / 2.767 s:
  //     Touchdown.
  //
  //   f174 / 2.900 s:
  //     Maximum delayed landing compression.
  //
  //   f187 / 3.117 s:
  //     Elastic recovery.
  //
  //   f227 / 3.783 s:
  //     Maximum tongue extension.
  //
  //   f259 / 4.317 s:
  //     Final relaxed blink.
  //
  //   f288 / 4.800 s:
  //     Exact neutral loop endpoint.
  //
  // Visual quality and continuous bounds must still be
  // evaluated in the actual Rive runtime, including the
  // minimum-duration and maximum-duration speed cases.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks
  });
}
