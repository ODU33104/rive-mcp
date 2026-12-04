// rive-mcp by ODU33104. Original vector penguin.
// See LICENSE and AGENTS.md.
//
// Character: penguin — Little Emperor
//
// Design:
// - Rounded emperor penguin chick with a compact pear-shaped silhouette.
// - Continuous cubic contours, charcoal-blue plumage, ivory belly,
//   warm golden beak and broad orange webbed feet.
// - Soft directional lighting, overlapping feather volumes,
//   restrained blush and glossy expressive eyes.
// - Character height: approximately 193 / 256 units (75%),
//   excluding ground shadow.
//
// Animation:
// - Nominal 288 frames at 60 fps.
// - Duration constrained to 240–300 frames.
// - Weight transfer between planted feet.
// - Asymmetric flipper gestures with root-to-tip deformation.
// - Delayed head motion, reciprocal squash and stretch.
// - Irregular blinks with fast closure and slower reopening.
// - Continuous periodic motion across the loop boundary.
//
// Integration:
// - Reference: ODU33104/rive-mcp, branch chars-wip.
// - Inspected mascotTemplate.ts, rivWriter.ts,
//   chars/ghost.ts and chars/fish.ts (helper definitions).
// - Character-specific palette intentionally overrides pal.
// - speed changes duration within the requested 240–300 frame range.
// - Repository compilation and actual Rive runtime rendering
//   have not been performed.
//
// Fix:
// - Source retrieved from GitHub at commit af14745.
// - Blob: 00a58b3e1192edca08b5866fa0ab1f04247c3ab2.
// - Verified rivWriter.ts vertex registration:
//   `${s.id}#p${subpathIndex}_${pointIndex}`
// - Changed the single vertex-target generator in morphWing:
//   `${id(shape)}#p${index}`
//   -> `${id(shape)}#p0_${index}`
// - All animated flipper paths use a single subpath (index 0).
// - The existing includes("#p") guard remains unchanged.
// - Palette, geometry, animation values and timing are unchanged.
// - Runtime rendering after this correction remains unverified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Property = TrackSpec["property"];
type Keyframe = TrackSpec["keyframes"][number];
type Easing = NonNullable<Keyframe["easing"]>;

type Key = [
  frame: number,
  value: number,
  easing?: Easing
];

type Vec = {
  x: number;
  y: number;
};

type WingPose = {
  sweep: number;
  bend: number;
  spread: number;
};

const END = 288;
const FPS = 60;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const EASE_SOFT: Easing = [0.42, 0, 0.58, 1];
const EASE_CLOSE: Easing = [0.45, 0, 0.80, 0.65];
const EASE_OPEN: Easing = [0.12, 0.65, 0.36, 1];
const EASE_SETTLE: Easing = [0.20, 0.70, 0.38, 1];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function smoother(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

function round(v: number): number {
  return Math.round(v * 100000) / 100000;
}

function wave(
  frame: number,
  cycles = 1,
  phase = 0,
): number {
  return Math.sin(TAU * cycles * frame / END + phase);
}

function pulse(
  frame: number,
  start: number,
  riseEnd: number,
  fallStart: number,
  end: number,
): number {
  if (frame <= start || frame >= end) return 0;

  if (frame < riseEnd) {
    return smoother((frame - start) / (riseEnd - start));
  }

  if (frame <= fallStart) return 1;

  return 1 - smoother((frame - fallStart) / (end - fallStart));
}

function mix(a: string, b: string, t: number): string {
  const parse = (color: string): number[] =>
    [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));

  const aa = parse(a);
  const bb = parse(b);
  const u = clamp(t, 0, 1);

  return "#" + aa.map((v, i) =>
    Math.round(lerp(v, bb[i], u))
      .toString(16)
      .padStart(2, "0"),
  ).join("");
}

/**
 * Smooth cubic vertex.
 * rotation is the outgoing tangent in degrees.
 * The incoming tangent points in the opposite direction.
 */
function c(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance = inDistance,
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      inDistance,
      outDistance,
    },
  };
}

/**
 * Detached handles for anatomical corners,
 * particularly the beak and webbing.
 */
function d(
  x: number,
  y: number,
  rotation: number,
  outDistance: number,
  inRotation: number,
  inDistance: number,
): Point {
  return {
    x,
    y,
    cubic: {
      rotation,
      outDistance,
      inRotation,
      inDistance,
    },
  };
}

/**
 * Reflection across the vertical axis.
 *
 * Both tangent directions are reflected, so the actual
 * cubic geometry remains mirrored instead of merely
 * mirroring its anchor positions.
 */
function mirror(points: Point[], side: number): Point[] {
  if (side === 1) {
    return points.map(p => ({
      ...p,
      ...(p.cubic ? { cubic: { ...p.cubic } } : {}),
    }));
  }

  return points.map(p => ({
    ...p,
    x: -p.x,
    ...(p.cubic ? {
      cubic: {
        ...p.cubic,
        rotation: 180 - p.cubic.rotation,
        ...(p.cubic.inRotation !== undefined ? {
          inRotation: 180 - p.cubic.inRotation,
        } : {}),
      },
    } : {}),
  }));
}

function linearGradient(
  stops: Array<[string, number]>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Gradient {
  return {
    type: "linear",
    start: { x: x0, y: y0 },
    end: { x: x1, y: y1 },
    stops: stops.map(([color, position]) => ({
      color,
      position,
    })),
  };
}

function radialGradient(
  stops: Array<[string, number]>,
  x: number,
  y: number,
  radius: number,
): Gradient {
  return {
    type: "radial",
    start: { x, y },
    end: { x: x + radius, y },
    stops: stops.map(([color, position]) => ({
      color,
      position,
    })),
  };
}

/**
 * Smooth nonlinear deformation in local shoulder coordinates.
 *
 * The shoulder remains fixed. The distal portion receives
 * increasingly more lateral displacement and curvature.
 */
function deformWingPoint(
  point: Vec,
  pose: WingPose,
  side: number,
): Vec {
  const u = clamp(point.y / 64, 0, 1);

  const bend =
    pose.bend *
    u * u *
    (0.65 + 0.35 * u);

  const spread =
    pose.spread *
    Math.sin(u * Math.PI * 0.85);

  return {
    x: point.x + side * (bend + spread),
    y: point.y - Math.abs(pose.bend) * 0.065 * u * u,
  };
}

/**
 * Deform an anchor and its actual control points.
 *
 * Reconstructing the handle directions from the transformed
 * controls avoids rigid-polygon deformation and preserves
 * smooth cubic curves during the flipper gesture.
 */
function deformWing(
  point: Point,
  pose: WingPose,
  side: number,
): Point {
  const anchor = deformWingPoint(point, pose, side);

  if (!point.cubic) {
    return {
      ...point,
      ...anchor,
    };
  }

  const source = point.cubic;
  const theta = source.rotation * DEG;

  const inLength =
    source.inDistance ?? source.distance ?? 0;

  const outLength =
    source.outDistance ?? source.distance ?? 0;

  const incomingAngle =
    source.inRotation !== undefined
      ? source.inRotation * DEG
      : theta + Math.PI;

  const incoming = deformWingPoint({
    x: point.x + Math.cos(incomingAngle) * inLength,
    y: point.y + Math.sin(incomingAngle) * inLength,
  }, pose, side);

  const outgoing = deformWingPoint({
    x: point.x + Math.cos(theta) * outLength,
    y: point.y + Math.sin(theta) * outLength,
  }, pose, side);

  const ix = incoming.x - anchor.x;
  const iy = incoming.y - anchor.y;
  const ox = outgoing.x - anchor.x;
  const oy = outgoing.y - anchor.y;

  const inDistance = Math.hypot(ix, iy);
  const outDistance = Math.hypot(ox, oy);

  // A shared tangent keeps the vertex a CubicAsymmetricVertex.
  // Average the incoming and outgoing directions rather than
  // introducing a detached tangent at a smooth anchor.
  let tx = Math.cos(theta);
  let ty = Math.sin(theta);

  if (inDistance > 0.00001 || outDistance > 0.00001) {
    tx =
      (outDistance > 0.00001 ? ox / outDistance : 0) -
      (inDistance > 0.00001 ? ix / inDistance : 0);

    ty =
      (outDistance > 0.00001 ? oy / outDistance : 0) -
      (inDistance > 0.00001 ? iy / inDistance : 0);
  }

  let rotation = Math.atan2(ty, tx) / DEG;

  // Prevent numerical angle wrapping from creating
  // full-turn interpolation artifacts.
  while (rotation - source.rotation > 180) rotation -= 360;
  while (rotation - source.rotation < -180) rotation += 360;

  return c(
    anchor.x,
    anchor.y,
    rotation,
    inDistance,
    outDistance,
  );
}

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  // A penguin needs recognizable species-specific colors.
  // Do not inherit arbitrary primary/accent hues.
  void pal;

  const shapes = scene.shapes ?? (scene.shapes = []);
  const groups = scene.groups ?? (scene.groups = []);
  const animations = scene.animations ?? (scene.animations = []);

  const tracks: TrackSpec[] = [];

  const isDark = theme === "dark";

  // ------------------------------------------------------------
  // 01. Character art direction / palette tokens
  // ------------------------------------------------------------

  const C = {
    ink: isDark ? "#171E30" : "#20283B",

    crownLight: isDark ? "#738BA4" : "#617B96",
    crownMid: "#435970",
    crownBase: "#34465D",
    crownDark: "#263347",
    crownDeep: "#202B3D",

    backLight: "#627B94",
    backMid: "#455D76",
    backBase: "#364C65",
    backDark: "#25364C",

    wingLight: "#637E99",
    wingMid: "#435F7C",
    wingBase: "#344D69",
    wingDark: "#25364E",
    wingTip: "#233044",

    featherLight: "#91AAC0",
    featherShadow: "#21334A",

    ivory: "#FFFDF7",
    ivoryWarm: "#FFF3DF",
    ivoryMid: "#F2EEE5",
    ivoryCool: "#DCE5EC",
    ivoryShadow: "#B8CAD8",

    faceWhite: "#FFFDF4",
    faceWarm: "#FFF2DC",
    faceCool: "#DFE8ED",

    cheek: "#F5A9AB",
    cheekDeep: "#E98797",
    cheekLight: "#FFD7CF",

    goldLight: "#FFF0B0",
    gold: "#FFD16E",
    goldMid: "#F8B14E",
    goldDark: "#D98436",

    beakLight: "#FFE09B",
    beakMid: "#FFBD57",
    beakBase: "#F39A3F",
    beakDark: "#BE622D",
    beakSeam: "#8C4D36",

    footLight: "#FFD082",
    footMid: "#F5A34F",
    footBase: "#E78B3B",
    footDark: "#AE572B",
    footCrease: "#A75E38",

    eyeDark: "#182333",
    eyeMid: "#293A50",
    eyeLight: "#536B82",
    eyeRim: "#B9C5CC",

    specular: "#FFFFFF",
    reflectedLight: "#C5E4F4",

    shadow: isDark ? "#030611" : "#506681",
  };

  const W = {
    outline: 3.8,
    secondary: 2.4,
    detail: 1.45,
    fine: 1.0,
  };

  const outline = (
    thickness = W.outline,
    color = C.ink,
  ): Stroke => ({
    color,
    thickness,
    cap: "round",
    join: "round",
  });

  const prefix = "penguin-";

  const id = (name: string): string => prefix + name;

  const parentId = (parent: string): string =>
    parent === "root" ? "root" : id(parent);

  // ------------------------------------------------------------
  // 02. Scene construction helpers
  // ------------------------------------------------------------

  function group(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {},
  ): void {
    groups.push({
      ...extra,
      id: id(name),
      parent: parentId(parent),
      x,
      y,
    });
  }

  function path(
    name: string,
    parent: string,
    points: Point[],
    fill: string | Gradient,
    extra: Partial<ShapeSpec> = {},
  ): void {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points,
      closed: true,
      fill: typeof fill === "string"
        ? { color: fill }
        : { gradient: fill },
      ...extra,
    });
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string | Gradient,
    extra: Partial<ShapeSpec> = {},
  ): void {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: typeof fill === "string"
        ? { color: fill }
        : { gradient: fill },
      ...extra,
    });
  }

  function line(
    name: string,
    parent: string,
    points: Point[],
    color: string,
    thickness = W.detail,
    opacity = 1,
  ): void {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points,
      closed: false,
      opacity,
      stroke: {
        color,
        thickness,
        cap: "round",
        join: "round",
      },
    });
  }

  // ------------------------------------------------------------
  // 03. Animation infrastructure
  // ------------------------------------------------------------

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(END / safeSpeed),
    240,
    300,
  );

  function frame(n: number): number {
    return clamp(
      Math.round(n * duration / END),
      0,
      duration,
    );
  }

  function trackTarget(
    target: string,
    property: Property,
    keys: Key[],
  ): void {
    const byFrame = new Map<number, Keyframe>();

    for (const [f, value, easing] of keys) {
      const k: Keyframe = {
        frame: frame(f),
        value: round(value),
        ...(easing !== undefined ? { easing } : {}),
      };

      byFrame.set(k.frame, k);
    }

    const keyframes = [...byFrame.values()]
      .sort((a, b) => a.frame - b.frame);

    if (keyframes.length < 2) return;

    tracks.push({
      target,
      property,
      keyframes,
    });
  }

  function tr(
    target: string,
    property: Property,
    keys: Key[],
  ): void {
    trackTarget(id(target), property, keys);
  }

  /**
   * Sample an already smooth continuous function.
   *
   * Linear interpolation between close samples preserves
   * velocity through intermediate keys. Applying ease-in-out
   * to every sample would create visible micro-pauses.
   */
  function sample(
    target: string,
    property: Property,
    fn: (f: number) => number,
    step = 4,
  ): void {
    const keys: Key[] = [];

    const first = fn(0);

    for (let f = 0; f < END; f += step) {
      keys.push([
        f,
        f === 0 ? first : fn(f),
        "linear",
      ]);
    }

    keys.push([END, first]);

    tr(target, property, keys);
  }

  /**
   * Morph cubic vertices in place using the writer's
   * polygon-vertex target syntax.
   */
  function morphWing(
    shape: string,
    points: Point[],
    side: number,
    poseAt: (f: number) => WingPose,
  ): void {
    const properties: Property[] = [
      "x",
      "y",
      "rotation",
      "inDistance",
      "outDistance",
    ];

    const samples: number[] = [];

    for (let f = 0; f < END; f += 6) {
      samples.push(f);
    }

    samples.push(END);

    for (let index = 0; index < points.length; index++) {
      const original = points[index];

      if (!original.cubic) continue;

      const poses = samples.map(f =>
        deformWing(
          original,
          poseAt(f === END ? 0 : f),
          side,
        ),
      );

      for (const property of properties) {
        const values = poses.map(p => {
          switch (property) {
            case "x":
              return p.x;
            case "y":
              return p.y;
            case "rotation":
              return p.cubic!.rotation;
            case "inDistance":
              return p.cubic!.inDistance ?? 0;
            case "outDistance":
              return p.cubic!.outDistance ?? 0;
            default:
              return 0;
          }
        });

        const min = Math.min(...values);
        const max = Math.max(...values);

        // Avoid producing redundant tracks on stationary
        // shoulder anchors or unchanged handle components.
        if (max - min < 0.0001) continue;

        trackTarget(
          `${id(shape)}#p0_${index}`,
          property,
          samples.map((f, i): Key => [
            f,
            values[i],
            "linear",
          ]),
        );
      }
    }
  }

  // ------------------------------------------------------------
  // 04. Continuous performance functions
  // ------------------------------------------------------------

  function sway(f: number): number {
    return (
      wave(f, 1) * 0.79 +
      wave(f, 2, -0.35) * 0.21
    );
  }

  function breath(f: number): number {
    return wave(f, 2, -Math.PI / 2);
  }

  function greeting(f: number): number {
    return (
      pulse(f, 34, 53, 61, 81) +
      pulse(f, 88, 106, 112, 137) * 0.78
    );
  }

  function secondaryGreeting(f: number): number {
    return (
      pulse(f, 163, 185, 192, 215) * 0.86 +
      pulse(f, 219, 235, 240, 263) * 0.60
    );
  }

  function effort(f: number): number {
    return (
      greeting(f) * 0.82 +
      secondaryGreeting(f) * 0.68
    );
  }

  function wrapFrame(f: number): number {
    return ((f % END) + END) % END;
  }

  function wingPose(
    f: number,
    side: number,
  ): WingPose {
    const delay = side === 1 ? 0 : 5;

    const t = wrapFrame(f - delay);
    const tipT = wrapFrame(t - 7);

    const main =
      side === 1
        ? greeting(t)
        : secondaryGreeting(t);

    const other =
      side === 1
        ? secondaryGreeting(t)
        : greeting(t);

    const tipMain =
      side === 1
        ? greeting(tipT)
        : secondaryGreeting(tipT);

    const tipOther =
      side === 1
        ? secondaryGreeting(tipT)
        : greeting(tipT);

    const resting =
      wave(t, 2, side === 1 ? 0.45 : -0.85);

    const distal =
      wave(tipT, 2, side === 1 ? 0.45 : -0.85);

    return {
      // Negative rotation lifts the right flipper outward.
      // Reflection reverses the left flipper's sign.
      sweep: side * (
        -3.5
        - 2.6 * resting
        - 42 * main
        - 15 * other
        + 2.2 * sway(t)
      ),

      // Tip displacement peaks after shoulder rotation.
      bend:
        2.0 * distal +
        8.5 * tipMain +
        3.5 * tipOther,

      spread:
        0.7 * distal +
        1.8 * tipMain,
    };
  }

  function bodyX(f: number): number {
    return (
      5.7 * sway(f) +
      1.1 * wave(f, 3, 0.4)
    );
  }

  function bodyY(f: number): number {
    return (
      1.3 * breath(f) -
      2.6 * effort(f) +
      0.85 * wave(f, 2, 0.65)
    );
  }

  function bodyRotation(f: number): number {
    return (
      3.9 * sway(f) -
      1.5 * greeting(f) +
      1.6 * secondaryGreeting(f)
    );
  }

  function bodyScaleY(f: number): number {
    return (
      1 +
      0.014 * breath(f) +
      0.026 * effort(f) -
      0.008 * Math.pow(sway(f), 2)
    );
  }

  function bodyScaleX(f: number): number {
    return 1 / Math.pow(bodyScaleY(f), 0.78);
  }

  // ------------------------------------------------------------
  // 05. Hierarchy
  //
  // Root
  // ├─ shadow
  // ├─ feet
  // └─ balance (pivot near planted feet)
  //    └─ body (squash/stretch)
  //       ├─ tail
  //       ├─ torso
  //       ├─ shoulder-L
  //       ├─ shoulder-R
  //       └─ head
  //          ├─ face
  //          ├─ eye-L / eye-R
  //          └─ beak
  // ------------------------------------------------------------

  const PIVOT_Y = 69;

  group("shadow", "root", 0, 91);

  group("feet", "root", 0, 0);

  group("foot-L", "feet", -30, 76);
  group("foot-R", "feet", 30, 76);

  group(
    "balance",
    "root",
    bodyX(0),
    PIVOT_Y + bodyY(0),
    {
      rotation: bodyRotation(0),
    },
  );

  group(
    "body",
    "balance",
    0,
    0,
    {
      scaleX: bodyScaleX(0),
      scaleY: bodyScaleY(0),
    },
  );

  // Restore the design coordinate system below the
  // deformation pivot.
  group("plumage", "body", 0, -PIVOT_Y);

  group("tail", "plumage", 2, 53);
  group("torso", "plumage", 0, 12);

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    group(
      `shoulder-${suffix}`,
      "plumage",
      side * 51,
      -5,
      {
        rotation: wingPose(0, side).sweep,
      },
    );
  }

  group("head", "plumage", 0, -35);
  group("face", "head", 0, 0);
  group("expression", "face", 0, 0);

  group("eye-L", "expression", -23, 3);
  group("eye-R", "expression", 23, 3);

  group("closed-eye-L", "expression", -23, 3, {
    opacity: 0,
  });

  group("closed-eye-R", "expression", 23, 3, {
    opacity: 0,
  });

  group("beak", "expression", 0, 19);

  // ------------------------------------------------------------
  // 06. Ground shadow
  // ------------------------------------------------------------

  oval(
    "shadow-outer",
    "shadow",
    0, 0,
    166, 25,
    C.shadow,
    { opacity: 0.065 },
  );

  oval(
    "shadow-middle",
    "shadow",
    0, -1,
    143, 19,
    C.shadow,
    { opacity: 0.095 },
  );

  oval(
    "shadow-inner",
    "shadow",
    0, -2,
    113, 13,
    C.shadow,
    { opacity: 0.13 },
  );

  oval(
    "shadow-contact-L",
    "shadow",
    -30, -4,
    45, 9,
    C.shadow,
    { opacity: 0.18 },
  );

  oval(
    "shadow-contact-R",
    "shadow",
    30, -4,
    45, 9,
    C.shadow,
    { opacity: 0.18 },
  );

  // ------------------------------------------------------------
  // 07. Webbed feet
  //
  // A flat-bottomed, three-lobed anatomical contour.
  // Feet remain separate from the rocking body hierarchy.
  // ------------------------------------------------------------

  const footContour: Point[] = [
    c(-12, -9, -32, 7, 8),
    c(8, -13, 7, 8, 7),
    c(20, -4, 49, 6, 6),

    c(27, 5, 95, 5, 5),
    c(21, 13, 171, 5, 5),

    c(11, 12, 172, 3, 3),
    c(5, 16, 180, 4, 4),

    c(-7, 13, 183, 4, 4),
    c(-16, 15, 194, 5, 5),

    c(-25, 8, -93, 6, 5),
    c(-21, -3, -44, 5, 5),
  ];

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `foot-${suffix}`;

    path(
      `foot-main-${suffix}`,
      parent,
      mirror(footContour, side),
      linearGradient([
        [C.footLight, 0],
        [C.footMid, 0.38],
        [C.footBase, 0.76],
        [C.footDark, 1],
      ], -12, -14, 14, 17),
      { stroke: outline() },
    );

    path(
      `foot-underside-${suffix}`,
      parent,
      mirror([
        c(-22, 6, 44, 4),
        c(-10, 10, 8, 5),
        c(2, 11, 0, 5),
        c(17, 8, -12, 6),
        c(24, 6, 84, 2),
        c(18, 11, 164, 4),
        c(5, 13, 180, 4),
        c(-11, 12, 187, 6),
        c(-22, 9, -132, 3),
      ], side),
      C.footDark,
      { opacity: 0.34 },
    );

    path(
      `foot-light-${suffix}`,
      parent,
      mirror([
        c(-16, -3, -25, 5),
        c(-3, -7, 0, 6),
        c(11, -4, 32, 5),
        c(14, 1, 128, 3),
        c(1, 0, 175, 5),
        c(-11, 1, 182, 5),
      ], side),
      C.goldLight,
      { opacity: 0.43 },
    );

    line(
      `toe-crease-outer-${suffix}`,
      parent,
      mirror([
        c(12, 3, 57, 0, 3),
        c(16, 9, 65, 3, 0),
      ], side),
      C.footCrease,
      W.detail,
      0.8,
    );

    line(
      `toe-crease-inner-${suffix}`,
      parent,
      mirror([
        c(-1, 4, 83, 0, 2),
        c(0, 11, 90, 3, 0),
      ], side),
      C.footCrease,
      W.detail,
      0.7,
    );

    oval(
      `foot-glint-${suffix}`,
      parent,
      side * -7,
      -5,
      9,
      2.8,
      C.ivory,
      {
        opacity: 0.40,
        rotation: side * -9,
      },
    );
  }

  // ------------------------------------------------------------
  // 08. Short tail
  // ------------------------------------------------------------

  path(
    "tail-main",
    "tail",
    [
      c(-29, -7, -36, 12),
      c(9, -18, 0, 13),
      c(35, -5, 61, 10),
      c(44, 14, 120, 7),
      c(23, 24, 178, 12),
      c(-9, 21, -153, 11),
      c(-30, 8, -95, 7),
    ],
    linearGradient([
      [C.backMid, 0],
      [C.backDark, 0.55],
      [C.crownDeep, 1],
    ], -15, -14, 25, 22),
    { stroke: outline() },
  );

  line(
    "tail-feather-crease",
    "tail",
    [
      c(20, 1, 52, 0, 4),
      c(27, 10, 77, 4, 0),
    ],
    C.featherLight,
    W.detail,
    0.23,
  );

  // ------------------------------------------------------------
  // 09. Flipper master contours
  //
  // Outward-pointing root, convex leading edge,
  // tapered rounded tip and concave trailing edge.
  // The shape is deliberately different from mammalian arms.
  // ------------------------------------------------------------

  const wingOuter: Point[] = [
    c(-8, -6, -40, 7, 9),
    c(12, -3, 42, 8, 12),
    c(28, 16, 63, 12, 15),
    c(35, 40, 85, 12, 12),
    c(31, 59, 132, 9, 7),
    c(19, 62, -145, 6, 8),
    c(7, 49, -112, 9, 12),
    c(-3, 23, -112, 11, 9),
    c(-10, 5, -92, 6, 5),
  ];

  const wingShade: Point[] = [
    c(8, 12, 42, 5),
    c(23, 33, 68, 10),
    c(29, 54, 102, 9),
    c(23, 57, -163, 4),
    c(10, 43, -110, 9),
    c(0, 17, -111, 9),
    c(-1, 9, -16, 3),
  ];

  const wingHighlight: Point[] = [
    c(5, 1, 13, 4),
    c(17, 12, 45, 7),
    c(26, 30, 68, 8),
    c(27, 37, 137, 4),
    c(22, 28, -113, 5),
    c(12, 13, -137, 6),
    c(4, 5, -100, 3),
  ];

  const wingTipPatch: Point[] = [
    c(20, 43, 42, 4),
    c(29, 51, 83, 5),
    c(27, 57, 150, 3),
    c(20, 56, -148, 4),
    c(14, 48, -112, 4),
    c(15, 43, -13, 3),
  ];

  type WingLayer = {
    name: string;
    points: Point[];
  };

  const deformableWings: Array<{
    suffix: string;
    side: number;
    layers: WingLayer[];
  }> = [];

  function buildWing(
    suffix: string,
    side: number,
  ): void {
    const parent = `shoulder-${suffix}`;
    const initial = wingPose(0, side);

    const layers: WingLayer[] = [];

    function layer(
      name: string,
      points: Point[],
      fill: string | Gradient,
      extra: Partial<ShapeSpec> = {},
    ): void {
      const shape = `flipper-${suffix}-${name}`;
      const reflected = mirror(points, side);

      path(
        shape,
        parent,
        reflected.map(p =>
          deformWing(p, initial, side),
        ),
        fill,
        extra,
      );

      layers.push({
        name: shape,
        points: reflected,
      });
    }

    layer(
      "main",
      wingOuter,
      linearGradient([
        [C.wingLight, 0],
        [C.wingMid, 0.29],
        [C.wingBase, 0.63],
        [C.wingDark, 1],
      ], -side * 11, -8, side * 31, 60),
      {
        stroke: outline(),
      },
    );

    layer(
      "trailing-shade",
      wingShade,
      linearGradient([
        [C.wingBase, 0],
        [C.wingDark, 0.55],
        [C.wingTip, 1],
      ], 0, 6, side * 28, 62),
      { opacity: 0.72 },
    );

    layer(
      "leading-light",
      wingHighlight,
      linearGradient([
        [C.featherLight, 0],
        [C.wingLight, 0.66],
        [C.wingMid, 1],
      ], side * 5, 0, side * 27, 38),
      { opacity: 0.53 },
    );

    layer(
      "tip-volume",
      wingTipPatch,
      mix(C.wingDark, C.wingTip, 0.5),
      { opacity: 0.36 },
    );

    // Subtle feather shafts, not finger-like divisions.
    const featherLines: Point[][] = [
      [
        c(13, 30, 63, 0, 5),
        c(20, 43, 72, 5, 0),
      ],
      [
        c(9, 37, 66, 0, 4),
        c(15, 48, 68, 4, 0),
      ],
    ];

    for (let i = 0; i < featherLines.length; i++) {
      const name = `flipper-${suffix}-feather-${i}`;
      const reflected = mirror(featherLines[i], side);

      line(
        name,
        parent,
        reflected.map(p =>
          deformWing(p, initial, side),
        ),
        C.featherShadow,
        W.fine,
        0.36,
      );

      layers.push({
        name,
        points: reflected,
      });
    }

    deformableWings.push({
      suffix,
      side,
      layers,
    });
  }

  // Draw flippers before the torso, concealing their roots
  // and retaining a single coherent silhouette.
  buildWing("L", -1);
  buildWing("R", 1);

  // ------------------------------------------------------------
  // 10. Torso silhouette
  //
  // Upper body tapers into a fuller lower abdomen.
  // This is a pear-shaped bird, not a circular ghost.
  // ------------------------------------------------------------

  const torsoContour: Point[] = [
    c(0, -60, 0, 24, 25),
    c(37, -48, 35, 18, 17),
    c(53, -17, 76, 17, 19),

    c(65, 20, 83, 17, 17),
    c(56, 46, 139, 12, 17),

    c(28, 62, 170, 15, 14),
    c(0, 65, 180, 12, 12),
    c(-28, 62, -170, 14, 15),

    c(-56, 46, -139, 17, 12),
    c(-65, 20, -83, 17, 17),

    c(-53, -17, -76, 19, 17),
    c(-37, -48, -35, 17, 18),
  ];

  path(
    "torso-main",
    "torso",
    torsoContour,
    linearGradient([
      [C.backLight, 0],
      [C.backMid, 0.25],
      [C.backBase, 0.52],
      [C.backDark, 0.85],
      [C.crownDeep, 1],
    ], -48, -65, 50, 67),
    {
      stroke: outline(),
    },
  );

  path(
    "torso-right-volume",
    "torso",
    [
      c(25, -43, 30, 10),
      c(47, -18, 76, 12),
      c(59, 18, 87, 14),
      c(52, 40, 136, 11),
      c(29, 55, 167, 13),
      c(10, 54, -111, 6),
      c(30, 26, -84, 14),
      c(31, -8, -101, 13),
    ],
    linearGradient([
      [C.backBase, 0],
      [C.backDark, 0.6],
      [C.crownDeep, 1],
    ], 16, -38, 58, 50),
    {
      opacity: 0.63,
    },
  );

  path(
    "torso-left-rim-light",
    "torso",
    [
      c(-43, -24, -111, 7),
      c(-29, -44, -37, 9),
      c(-20, -42, 91, 3),
      c(-35, -21, 110, 9),
      c(-43, 11, 96, 13),
      c(-47, 30, 134, 4),
      c(-54, 18, -95, 8),
      c(-52, -6, -72, 10),
    ],
    linearGradient([
      [C.featherLight, 0],
      [C.backLight, 0.52],
      [C.backMid, 1],
    ], -35, -42, -50, 33),
    {
      opacity: 0.46,
    },
  );

  // ------------------------------------------------------------
  // 11. Ivory belly bib
  // ------------------------------------------------------------

  const bibContour: Point[] = [
    c(0, -36, 0, 17, 17),
    c(30, -23, 47, 14, 14),
    c(43, 5, 79, 13, 15),
    c(45, 29, 108, 12, 11),
    c(29, 49, 157, 13, 13),

    c(0, 56, 180, 15, 15),

    c(-29, 49, -157, 13, 13),
    c(-45, 29, -108, 11, 12),
    c(-43, 5, -79, 15, 13),
    c(-30, -23, -47, 14, 14),
  ];

  path(
    "belly-edge",
    "torso",
    bibContour.map(p => ({
      ...p,
      y: p.y + 1.6,
    })),
    mix(C.backDark, C.ivoryShadow, 0.28),
    {
      opacity: 0.80,
    },
  );

  path(
    "belly-main",
    "torso",
    bibContour,
    linearGradient([
      [C.ivory, 0],
      [C.ivoryWarm, 0.32],
      [C.ivoryMid, 0.61],
      [C.ivoryCool, 0.87],
      [C.ivoryShadow, 1],
    ], -28, -40, 34, 58),
  );

  path(
    "belly-lower-ambient",
    "torso",
    [
      c(-38, 28, 65, 6),
      c(-17, 42, 12, 12),
      c(8, 43, -8, 12),
      c(32, 33, -37, 11),
      c(39, 30, 92, 4),
      c(24, 47, 154, 11),
      c(0, 52, 180, 13),
      c(-25, 45, -150, 11),
    ],
    linearGradient([
      [C.ivoryCool, 0],
      [C.ivoryShadow, 1],
    ], 0, 25, 5, 54),
    {
      opacity: 0.48,
    },
  );

  path(
    "belly-soft-highlight",
    "torso",
    [
      c(-25, -17, -40, 8),
      c(-7, -23, 0, 9),
      c(7, -16, 73, 7),
      c(3, 4, 117, 9),
      c(-12, 20, 148, 8),
      c(-25, 17, -114, 7),
      c(-30, 0, -81, 8),
    ],
    C.specular,
    {
      opacity: 0.25,
    },
  );

  oval(
    "belly-gloss",
    "torso",
    -19, -9,
    18, 33,
    C.specular,
    {
      opacity: 0.15,
      rotation: 22,
    },
  );

  // Minimal lower plumage markings.
  for (const [i, x, y, rotation] of [
    [0, -48, 37, -19],
    [1, -44, 43, -28],
    [2, 47, 39, 18],
  ] as const) {
    oval(
      `torso-feather-mark-${i}`,
      "torso",
      x, y,
      3.0, 7.1,
      C.featherLight,
      {
        opacity: 0.16,
        rotation,
      },
    );
  }

  // ------------------------------------------------------------
  // 12. Neck shadow
  // ------------------------------------------------------------

  path(
    "neck-contact",
    "plumage",
    [
      c(-47, -18, -11, 13),
      c(0, -25, 0, 17),
      c(47, -18, 21, 13),
      c(43, -5, 140, 9),
      c(0, 7, 180, 19),
      c(-43, -5, -140, 9),
    ],
    C.crownDeep,
    {
      opacity: 0.38,
    },
  );

  // ------------------------------------------------------------
  // 13. Head silhouette
  //
  // Broad rounded crown with gently tapered lower cheeks.
  // Total head height: 104 units.
  // ------------------------------------------------------------

  const headContour: Point[] = [
    c(0, -62, 0, 23, 23),
    c(39, -49, 39, 18, 17),
    c(56, -22, 76, 14, 15),
    c(57, 9, 105, 13, 12),

    c(39, 32, 151, 13, 15),
    c(0, 42, 180, 19, 19),
    c(-39, 32, -151, 15, 13),

    c(-57, 9, -105, 12, 13),
    c(-56, -22, -76, 15, 14),
    c(-39, -49, -39, 17, 18),
  ];

  path(
    "head-main",
    "head",
    headContour,
    linearGradient([
      [C.crownLight, 0],
      [C.crownMid, 0.29],
      [C.crownBase, 0.58],
      [C.crownDark, 0.86],
      [C.crownDeep, 1],
    ], -36, -64, 42, 43),
    {
      stroke: outline(),
    },
  );

  // Crown glints are broad feather sheen rather than
  // large metallic-looking white spots.
  path(
    "crown-light-band",
    "head",
    [
      c(-46, -29, -76, 7),
      c(-30, -48, -31, 10),
      c(-4, -54, 0, 12),
      c(13, -48, 49, 6),
      c(9, -42, 167, 5),
      c(-14, -39, 162, 9),
      c(-32, -25, 137, 8),
      c(-44, -24, -118, 4),
    ],
    linearGradient([
      [C.featherLight, 0],
      [C.crownLight, 0.55],
      [C.crownMid, 1],
    ], -30, -53, 13, -23),
    {
      opacity: 0.45,
    },
  );

  path(
    "crown-small-glint",
    "head",
    [
      c(-31, -40, -34, 5),
      c(-12, -46, -4, 7),
      c(-6, -43, 96, 2),
      c(-20, -39, 160, 6),
      c(-30, -35, 176, 3),
    ],
    C.reflectedLight,
    {
      opacity: 0.34,
    },
  );

  path(
    "head-right-ambient",
    "head",
    [
      c(39, -42, 52, 8),
      c(52, -17, 82, 11),
      c(53, 11, 112, 12),
      c(39, 27, 146, 10),
      c(28, 29, -92, 4),
      c(43, 4, -96, 11),
      c(42, -22, -112, 10),
    ],
    C.crownDeep,
    {
      opacity: 0.40,
    },
  );

  // ------------------------------------------------------------
  // 14. Golden auricular feather patches
  //
  // A small emperor-penguin cue, subordinate to the face.
  // ------------------------------------------------------------

  const auricular: Point[] = [
    c(38, 0, -82, 5),
    c(46, -8, -2, 5),
    c(51, 3, 82, 5),
    c(45, 19, 127, 7),
    c(34, 24, 179, 5),
    c(34, 12, -88, 6),
  ];

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    path(
      `ear-patch-${suffix}`,
      "head",
      mirror(auricular, side),
      linearGradient([
        [C.goldLight, 0],
        [C.gold, 0.36],
        [C.goldMid, 0.76],
        [C.goldDark, 1],
      ], side * 42, -8, side * 38, 24),
    );

    path(
      `ear-patch-light-${suffix}`,
      "head",
      mirror([
        c(44, -3, -12, 2),
        c(47, 3, 88, 4),
        c(43, 12, 130, 4),
        c(40, 10, -98, 3),
      ], side),
      C.goldLight,
      {
        opacity: 0.42,
      },
    );
  }

  // ------------------------------------------------------------
  // 15. Heart-shaped facial mask
  //
  // Twin lobes above the eyes and a central dark forehead
  // wedge establish the species at thumbnail size.
  // ------------------------------------------------------------

  const faceMask: Point[] = [
    c(0, -15, -90, 5, 5),

    c(16, -30, -12, 10, 10),
    c(36, -24, 40, 10, 9),
    c(46, -6, 80, 9, 10),
    c(44, 15, 116, 10, 10),
    c(29, 31, 153, 12, 12),

    c(0, 36, 180, 15, 15),

    c(-29, 31, -153, 12, 12),
    c(-44, 15, -116, 10, 10),
    c(-46, -6, -80, 10, 9),
    c(-36, -24, -40, 9, 10),
    c(-16, -30, 12, 10, 10),
  ];

  // A detached tangent at the central notch produces
  // a rounded inward fold rather than a self-crossing curve.
  faceMask[0] = d(
    0, -15,
    -55, 6.0,
    -125, 6.0,
  );

  path(
    "face-mask-rim",
    "face",
    faceMask.map(p => ({
      ...p,
      x: p.x * 1.035,
      y: p.y * 1.035 + 0.6,
    })),
    mix(C.crownDeep, C.ivoryShadow, 0.23),
    {
      opacity: 0.65,
    },
  );

  path(
    "face-mask-main",
    "face",
    faceMask,
    linearGradient([
      [C.faceWhite, 0],
      [C.faceWhite, 0.34],
      [C.faceWarm, 0.64],
      [C.faceCool, 1],
    ], -25, -32, 26, 38),
  );

  path(
    "face-lower-volume",
    "face",
    [
      c(-39, 17, 38, 6),
      c(-19, 26, 10, 10),
      c(0, 28, 0, 10),
      c(23, 25, -15, 9),
      c(39, 15, -46, 6),
      c(34, 24, 138, 6),
      c(15, 32, 163, 9),
      c(0, 34, 180, 8),
      c(-24, 30, -156, 11),
    ],
    C.ivoryShadow,
    {
      opacity: 0.25,
    },
  );

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    path(
      `face-lobe-light-${suffix}`,
      "face",
      mirror([
        c(8, -17, -43, 4),
        c(20, -25, -5, 7),
        c(31, -21, 49, 5),
        c(27, -14, 145, 5),
        c(15, -11, 161, 6),
      ], side),
      C.specular,
      {
        opacity: 0.68,
      },
    );
  }

  // ------------------------------------------------------------
  // 16. Cheeks and expression details
  // ------------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    oval(
      `cheek-soft-${suffix}`,
      "expression",
      side * 32,
      18,
      21,
      12,
      C.cheekLight,
      {
        opacity: 0.67,
        rotation: side * -10,
      },
    );

    oval(
      `cheek-core-${suffix}`,
      "expression",
      side * 32,
      18,
      15.5,
      7.7,
      radialGradient([
        [C.cheekDeep, 0],
        [C.cheek, 0.55],
        [C.cheekLight, 1],
      ], 0, 0, 8),
      {
        opacity: 0.70,
        rotation: side * -10,
      },
    );

    for (let i = 0; i < 3; i++) {
      const x = side * 32 + (i - 1) * 3.6;

      oval(
        `cheek-freckle-${suffix}-${i}`,
        "expression",
        x,
        17.2 + (i === 1 ? -0.65 : 0.2),
        1.45,
        2.2,
        mix(C.cheekDeep, C.beakSeam, 0.12),
        {
          opacity: 0.41,
          rotation: -19,
        },
      );
    }

    // The eyebrows are sparse feather markings,
    // avoiding a human-like angry expression.
    line(
      `brow-${suffix}`,
      "expression",
      mirror([
        c(17, -14, -32, 0, 3),
        c(23, -16, 0, 3),
        c(29, -14, 28, 3, 0),
      ], side),
      mix(C.crownBase, C.ivoryShadow, 0.34),
      1.9,
      0.85,
    );
  }

  // ------------------------------------------------------------
  // 17. Eyes
  //
  // Every optical detail belongs to the same blink group.
  // The closed-lid curve is an independent overlay.
  // ------------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `eye-${suffix}`;

    oval(
      `eye-socket-${suffix}`,
      "expression",
      side * 23,
      3.3,
      17.4,
      24.6,
      C.eyeRim,
      {
        opacity: 0.27,
      },
    );

    oval(
      `eye-outline-${suffix}`,
      parent,
      0,
      0,
      15.2,
      22.6,
      C.ink,
    );

    oval(
      `eye-iris-${suffix}`,
      parent,
      0,
      0.35,
      12.2,
      19.4,
      linearGradient([
        [C.eyeDark, 0],
        [C.eyeMid, 0.46],
        [C.eyeLight, 1],
      ], -3, -10, 4, 10),
    );

    oval(
      `eye-pupil-${suffix}`,
      parent,
      -0.25,
      -1.2,
      9.8,
      14.9,
      C.eyeDark,
    );

    oval(
      `eye-lower-reflection-${suffix}`,
      parent,
      1.2,
      7.25,
      7.7,
      3.4,
      C.reflectedLight,
      {
        opacity: 0.24,
        rotation: -12,
      },
    );

    oval(
      `eye-specular-main-${suffix}`,
      parent,
      -2.8,
      -4.9,
      5.3,
      6.4,
      C.specular,
      {
        rotation: -24,
      },
    );

    oval(
      `eye-specular-secondary-${suffix}`,
      parent,
      3.3,
      3.35,
      2.35,
      2.8,
      C.specular,
      {
        opacity: 0.88,
      },
    );

    oval(
      `eye-specular-pin-${suffix}`,
      parent,
      -0.3,
      -7.2,
      1.45,
      1.55,
      C.specular,
      {
        opacity: 0.76,
      },
    );

    line(
      `closed-lid-line-${suffix}`,
      `closed-eye-${suffix}`,
      [
        c(-7.0, -0.6, 28, 0, 3.0),
        c(0, 1.8, 0, 3.2),
        c(7.0, -0.6, -28, 3.0, 0),
      ],
      C.eyeDark,
      2.8,
    );

    line(
      `closed-lid-light-${suffix}`,
      `closed-eye-${suffix}`,
      [
        c(-5.0, -2.5, 16, 0, 2),
        c(0, -1.8, 0, 2),
        c(5.0, -2.5, -16, 2, 0),
      ],
      C.ivoryShadow,
      W.fine,
      0.7,
    );
  }

  // ------------------------------------------------------------
  // 18. Beak contact and smile
  // ------------------------------------------------------------

  oval(
    "beak-contact-shadow",
    "expression",
    0,
    22,
    28,
    14,
    C.beakSeam,
    {
      opacity: 0.12,
    },
  );

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    line(
      `smile-corner-${suffix}`,
      "expression",
      mirror([
        c(10, 24, 19, 0, 2.6),
        c(15.5, 24.2, -23, 2.5),
        c(18.2, 21.5, -48, 1.5, 0),
      ], side),
      C.beakSeam,
      1.65,
      0.72,
    );
  }

  // ------------------------------------------------------------
  // 19. Three-dimensional golden beak
  // ------------------------------------------------------------

  path(
    "beak-lower",
    "beak",
    [
      c(-13.5, -1.5, -18, 5),
      c(0, -4.5, 0, 6),
      c(13.5, -1.5, 48, 4),
      c(9.5, 6, 140, 4),
      c(0, 10.4, 180, 5),
      c(-9.5, 6, -140, 4),
    ],
    linearGradient([
      [C.gold, 0],
      [C.beakBase, 0.55],
      [C.beakDark, 1],
    ], -5, -5, 5, 12),
    {
      stroke: outline(W.secondary),
    },
  );

  path(
    "beak-upper",
    "beak",
    [
      c(0, -9.0, 0, 6, 6),
      c(10.7, -5.1, 40, 5),
      c(15.0, 0.3, 104, 3),
      c(8.0, 4.8, 162, 4),
      c(0, 6.3, 180, 4.2),
      c(-8.0, 4.8, -162, 4),
      c(-15.0, 0.3, -104, 3),
      c(-10.7, -5.1, -40, 5),
    ],
    linearGradient([
      [C.beakLight, 0],
      [C.beakMid, 0.42],
      [C.beakBase, 0.8],
      [C.goldDark, 1],
    ], -9, -9, 11, 7),
    {
      stroke: outline(W.secondary),
    },
  );

  path(
    "beak-upper-highlight",
    "beak",
    [
      c(-10.5, -2.5, -38, 3),
      c(-4.0, -6.0, -8, 3.7),
      c(4.0, -5.8, 15, 3.7),
      c(7.5, -3.0, 106, 2),
      c(0.5, -2.5, 180, 3.5),
      c(-7.5, 0.0, 163, 3),
    ],
    C.goldLight,
    {
      opacity: 0.76,
    },
  );

  line(
    "beak-seam",
    "beak",
    [
      c(-12.0, 0.2, 22, 0, 4.0),
      c(0, 4.5, 0, 5),
      c(12.0, 0.2, -22, 4.0, 0),
    ],
    C.beakSeam,
    1.6,
    0.80,
  );

  oval(
    "beak-glint",
    "beak",
    -4.5,
    -4.4,
    5.8,
    2.0,
    C.specular,
    {
      opacity: 0.64,
      rotation: -13,
    },
  );

  // ------------------------------------------------------------
  // 20. Body motion
  //
  // The pelvis pivots close to the contact plane.
  // Feet are not translated with the swaying body.
  // ------------------------------------------------------------

  sample(
    "balance",
    "x",
    bodyX,
  );

  sample(
    "balance",
    "y",
    f => PIVOT_Y + bodyY(f),
  );

  sample(
    "balance",
    "rotation",
    bodyRotation,
  );

  sample(
    "body",
    "scaleY",
    bodyScaleY,
  );

  sample(
    "body",
    "scaleX",
    bodyScaleX,
  );

  // ------------------------------------------------------------
  // 21. Planted foot weight transfer
  //
  // Compress the loaded foot, release the unloaded foot.
  // Contact remains near y=89 instead of sliding laterally.
  // ------------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `foot-${suffix}`;

    function load(f: number): number {
      return (
        0.5 +
        0.5 * clamp(side * sway(f), -1, 1)
      );
    }

    sample(
      parent,
      "scaleX",
      f => 1 + 0.034 * load(f),
    );

    sample(
      parent,
      "scaleY",
      f => 1 - 0.040 * load(f),
    );

    sample(
      parent,
      "y",
      f => 76 + 0.52 * load(f),
    );

    sample(
      parent,
      "rotation",
      f => side * (
        -1.3 +
        1.7 * (1 - load(f))
      ),
    );

    sample(
      `shadow-contact-${suffix}`,
      "opacity",
      f => 0.12 + 0.09 * load(f),
    );
  }

  // ------------------------------------------------------------
  // 22. Head overlap and counter-rotation
  //
  // Head inertia lags the body, while counter-rotation
  // keeps the eyes directed toward the viewer.
  // ------------------------------------------------------------

  sample(
    "head",
    "rotation",
    f => (
      -2.1 * sway(wrapFrame(f - 11)) +
      0.75 * wave(f, 2, -0.7) -
      1.6 * greeting(wrapFrame(f - 8)) +
      1.8 * secondaryGreeting(wrapFrame(f - 9))
    ),
  );

  sample(
    "head",
    "x",
    f => (
      -1.9 * sway(wrapFrame(f - 9)) +
      0.55 * wave(f, 2, -0.45)
    ),
  );

  sample(
    "head",
    "y",
    f => (
      -35 +
      0.9 * breath(wrapFrame(f - 8)) -
      1.1 * effort(wrapFrame(f - 6))
    ),
  );

  sample(
    "head",
    "scaleX",
    f => (
      1 -
      0.008 * breath(wrapFrame(f - 7)) -
      0.006 * effort(f)
    ),
  );

  sample(
    "head",
    "scaleY",
    f => (
      1 +
      0.009 * breath(wrapFrame(f - 7)) +
      0.008 * effort(f)
    ),
  );

  sample(
    "tail",
    "rotation",
    f => (
      -4.8 * sway(wrapFrame(f - 17)) +
      1.6 * wave(f, 2, -0.8)
    ),
  );

  sample(
    "tail",
    "scaleY",
    f => (
      1 +
      0.025 * breath(wrapFrame(f - 13))
    ),
  );

  // ------------------------------------------------------------
  // 23. Shoulder rotation and distal flipper deformation
  // ------------------------------------------------------------

  for (const wing of deformableWings) {
    const { suffix, side, layers } = wing;

    const poseAt = (f: number): WingPose =>
      wingPose(f, side);

    sample(
      `shoulder-${suffix}`,
      "rotation",
      f => poseAt(f).sweep,
      3,
    );

    sample(
      `shoulder-${suffix}`,
      "scaleX",
      f => (
        1 -
        0.030 * Math.abs(poseAt(f).bend) / 11 +
        0.018 * wave(f, 2, side * 0.4)
      ),
    );

    sample(
      `shoulder-${suffix}`,
      "scaleY",
      f => (
        1 +
        0.038 * Math.abs(poseAt(f).bend) / 11
      ),
    );

    // All flipper lighting layers and feather marks are
    // deformed by exactly the same motion field.
    for (const layer of layers) {
      morphWing(
        layer.name,
        layer.points,
        side,
        poseAt,
      );
    }
  }

  // ------------------------------------------------------------
  // 24. Blinks
  //
  // Three non-uniform blinks:
  // - a blink before the first greeting
  // - a relaxed double blink
  // - a final blink during the return gesture
  //
  // Fast closing, brief contact, slower opening.
  // ------------------------------------------------------------

  type Blink = {
    start: number;
    close: number;
    hold: number;
    open: number;
    depth: number;
  };

  const blinks: Blink[] = [
    {
      start: 22,
      close: 5,
      hold: 2,
      open: 8,
      depth: 1,
    },
    {
      start: 147,
      close: 5,
      hold: 2,
      open: 9,
      depth: 1,
    },
    {
      start: 171,
      close: 4,
      hold: 1,
      open: 7,
      depth: 0.91,
    },
    {
      start: 254,
      close: 5,
      hold: 2,
      open: 9,
      depth: 1,
    },
  ];

  function blinkAmount(
    f: number,
    delay: number,
  ): number {
    let amount = 0;

    for (const blink of blinks) {
      const local = f - blink.start - delay;

      const closeEnd = blink.close;
      const holdEnd = closeEnd + blink.hold;
      const openEnd = holdEnd + blink.open;

      let a = 0;

      if (local >= 0 && local < closeEnd) {
        // Accelerate into contact.
        a = Math.pow(local / closeEnd, 1.65);
      } else if (
        local >= closeEnd &&
        local <= holdEnd
      ) {
        a = 1;
      } else if (
        local > holdEnd &&
        local < openEnd
      ) {
        // Fast release followed by a gentle settle.
        const u = (local - holdEnd) / blink.open;
        a = Math.pow(1 - u, 2.05);
      }

      amount = Math.max(
        amount,
        a * blink.depth,
      );
    }

    return amount;
  }

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const delay = side === 1 ? 1 : 0;

    const scaleKeys: Key[] = [
      [0, 1, "hold"],
    ];

    for (const blink of blinks) {
      const start = blink.start + delay;
      const closeEnd = start + blink.close;
      const holdEnd = closeEnd + blink.hold;
      const openEnd = holdEnd + blink.open;

      const floor = Math.max(
        0.045,
        1 - 0.955 * blink.depth,
      );

      scaleKeys.push(
        [start, 1, EASE_CLOSE],
        [closeEnd, floor, "hold"],
        [holdEnd, floor, EASE_OPEN],
        [openEnd, 1, "hold"],
      );
    }

    scaleKeys.push([END, 1]);

    tr(
      `eye-${suffix}`,
      "scaleY",
      scaleKeys,
    );

    // Use one-frame sampling for optical cross-fades,
    // independently of the slower body samples.
    sample(
      `eye-${suffix}`,
      "opacity",
      f => {
        const amount = blinkAmount(f, delay);
        return 1 - smooth(
          (amount - 0.84) / 0.16,
        );
      },
      1,
    );

    sample(
      `closed-eye-${suffix}`,
      "opacity",
      f => {
        const amount = blinkAmount(f, delay);
        return smooth(
          (amount - 0.81) / 0.16,
        );
      },
      1,
    );

    sample(
      `eye-socket-${suffix}`,
      "opacity",
      f => (
        0.27 *
        (1 - blinkAmount(f, delay))
      ),
      1,
    );

    // Small transverse expansion under eyelid compression.
    sample(
      `eye-${suffix}`,
      "scaleX",
      f => (
        1 +
        0.055 * blinkAmount(f, delay)
      ),
      1,
    );
  }

  // ------------------------------------------------------------
  // 25. Small expression response
  // ------------------------------------------------------------

  tr(
    "expression",
    "y",
    [
      [0, 0, EASE_SOFT],
      [32, 0, EASE_SOFT],
      [58, -0.85, EASE_SETTLE],
      [81, -0.15, EASE_SOFT],
      [111, -0.75, EASE_SETTLE],
      [139, 0, EASE_SOFT],
      [181, -0.5, EASE_SOFT],
      [207, -0.2, EASE_SOFT],
      [237, -0.55, EASE_SETTLE],
      [267, 0, "hold"],
      [END, 0],
    ],
  );

  tr(
    "beak",
    "scaleX",
    [
      [0, 1, EASE_SOFT],
      [34, 1, EASE_SOFT],
      [56, 1.045, EASE_SETTLE],
      [82, 1, EASE_SOFT],
      [108, 1.035, EASE_SETTLE],
      [140, 1, EASE_SOFT],
      [185, 1.025, EASE_SETTLE],
      [215, 1, EASE_SOFT],
      [236, 1.025, EASE_SETTLE],
      [266, 1, "hold"],
      [END, 1],
    ],
  );

  tr(
    "beak",
    "scaleY",
    [
      [0, 1, EASE_SOFT],
      [34, 1, EASE_SOFT],
      [56, 0.97, EASE_SETTLE],
      [82, 1, EASE_SOFT],
      [108, 0.98, EASE_SETTLE],
      [140, 1, EASE_SOFT],
      [185, 0.98, EASE_SETTLE],
      [215, 1, EASE_SOFT],
      [236, 0.985, EASE_SETTLE],
      [266, 1, "hold"],
      [END, 1],
    ],
  );

  for (const suffix of ["L", "R"] as const) {
    sample(
      `cheek-core-${suffix}`,
      "opacity",
      f => (
        0.70 +
        0.09 * effort(f)
      ),
    );

    sample(
      `cheek-soft-${suffix}`,
      "scaleX",
      f => (
        1 +
        0.035 * effort(f)
      ),
    );
  }

  // ------------------------------------------------------------
  // 26. Ground shadow response
  // ------------------------------------------------------------

  sample(
    "shadow",
    "x",
    f => bodyX(f) * 0.28,
  );

  sample(
    "shadow-outer",
    "scaleX",
    f => (
      1 +
      0.035 * Math.abs(sway(f)) +
      0.02 * effort(f)
    ),
  );

  sample(
    "shadow-middle",
    "scaleX",
    f => (
      1 +
      0.027 * Math.abs(sway(f))
    ),
  );

  sample(
    "shadow-inner",
    "opacity",
    f => (
      0.13 -
      0.025 * effort(f) +
      0.012 * Math.abs(sway(f))
    ),
  );

  // ------------------------------------------------------------
  // 27. Synchronize setup pose with animation frame zero
  //
  // A .riv file should not visibly jump when idle playback
  // begins. Copy animated initial transform properties back
  // to their corresponding scene nodes.
  //
  // Vertex transforms already use the deformed frame-zero
  // geometry, so no additional vertex mutation is required.
  // ------------------------------------------------------------

  const nodes = new Map<string, Group | ShapeSpec>();

  for (const g of groups) {
    if (g.id.startsWith(prefix)) {
      nodes.set(g.id, g);
    }
  }

  for (const s of shapes) {
    if (s.id.startsWith(prefix)) {
      nodes.set(s.id, s);
    }
  }

  for (const track of tracks) {
    if (track.target.includes("#p")) continue;

    const node = nodes.get(track.target);
    if (!node) continue;

    const initial = track.keyframes[0];

    if (
      !initial ||
      initial.frame !== 0 ||
      initial.value === undefined
    ) {
      continue;
    }

    switch (track.property) {
      case "x":
        node.x = initial.value;
        break;

      case "y":
        node.y = initial.value;
        break;

      case "rotation":
        node.rotation = initial.value;
        break;

      case "scaleX":
        node.scaleX = initial.value;
        break;

      case "scaleY":
        node.scaleY = initial.value;
        break;

      case "opacity":
        node.opacity = initial.value;
        break;
    }
  }

  // ------------------------------------------------------------
  // 28. Register the looping idle animation
  // ------------------------------------------------------------

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
