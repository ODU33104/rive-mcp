// rive-mcp by ODU33104. Original vector penguin.
// See LICENSE and AGENTS.md.
//
// Penguin r3 — Little Emperor
// Based on chars-wip, commit bbe744d.
// Source blob: 26d0141d6e6eda9c063547897a12138eea3b0452.
//
// Round 3 improvements:
// - Deeper shoulder attachment and concealed flipper roots.
// - Increased head-to-torso overlap.
// - More coherent cubic contours and feather highlights.
// - Grounded feet with compensated compression.
// - Stronger, coordinated lateral weight transfer.
// - Anticipation before the main flipper gestures.
// - Delayed distal deformation and damped recovery.
// - Independent eye gaze and eyebrow reactions.
// - Unified blink geometry and opacity timing.
// - More expressive, subtly articulated beak.
// - Periodic body motion with matching loop endpoints.
// - Correct vertex targets: <shapeId>#p0_<pointIndex>.
//
// The palette remains character-specific.
// Geometry and motion have been reviewed from source.
// Actual Rive rendering and repository compilation of r3
// remain unverified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Property = TrackSpec["property"];
type Keyframe = TrackSpec["keyframes"][number];
type Easing = NonNullable<Keyframe["easing"]>;

type Key = [number, number, Easing?];

type Vec = {
  x: number;
  y: number;
};

type WingPose = {
  sweep: number;
  bend: number;
  spread: number;
};

type WingLayer = {
  name: string;
  points: Point[];
};

const END = 288;
const FPS = 60;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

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

function wrap(f: number): number {
  return ((f % END) + END) % END;
}

function wave(
  f: number,
  cycles = 1,
  phase = 0,
): number {
  return Math.sin(TAU * cycles * f / END + phase);
}

function pulse(
  f: number,
  start: number,
  riseEnd: number,
  fallStart: number,
  end: number,
): number {
  if (f <= start || f >= end) return 0;

  if (f < riseEnd) {
    return smoother((f - start) / (riseEnd - start));
  }

  if (f <= fallStart) return 1;

  return 1 - smoother(
    (f - fallStart) / (end - fallStart),
  );
}

function mix(a: string, b: string, t: number): string {
  const parse = (color: string): number[] =>
    [1, 3, 5].map(i =>
      parseInt(color.slice(i, i + 2), 16),
    );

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
 *
 * The outgoing tangent is expressed in degrees.
 * Incoming and outgoing handles share one tangent axis.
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
 * Detached cubic handles for intentional anatomical folds.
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

function mirror(points: Point[], side: number): Point[] {
  return points.map(p => ({
    ...p,
    x: p.x * side,
    ...(p.cubic ? {
      cubic: {
        ...p.cubic,
        rotation:
          side === 1
            ? p.cubic.rotation
            : 180 - p.cubic.rotation,
        ...(p.cubic.inRotation !== undefined ? {
          inRotation:
            side === 1
              ? p.cubic.inRotation
              : 180 - p.cubic.inRotation,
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

// ------------------------------------------------------------
// Flipper deformation
// ------------------------------------------------------------

function deformWingPoint(
  point: Vec,
  pose: WingPose,
  side: number,
): Vec {
  // The proximal 10 units remain undeformed.
  // This prevents the shoulder seam from moving independently.
  const u = clamp((point.y - 10) / 57, 0, 1);

  const bend =
    pose.bend *
    u * u *
    (0.65 + 0.35 * u);

  const spread =
    pose.spread *
    Math.sin(u * Math.PI * 0.85);

  return {
    x: point.x + side * (bend + spread),
    y: point.y -
      Math.abs(pose.bend) * 0.085 * u * u,
  };
}

/**
 * Keep animated vertices explicitly detached.
 *
 * rivWriter selects the concrete vertex type from the
 * initial cubic specification. Equal handle lengths would
 * otherwise produce CubicMirroredVertex, which cannot receive
 * independent inDistance/outDistance tracks.
 *
 * Explicit inRotation avoids that ambiguity without using
 * artificial epsilon differences between handle lengths.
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

  const incomingAngle =
    source.inRotation !== undefined
      ? source.inRotation * DEG
      : theta + Math.PI;

  const inLength =
    source.inDistance ?? source.distance ?? 0;

  const outLength =
    source.outDistance ?? source.distance ?? 0;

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

  // Recover a common smooth tangent from the deformed handles.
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

  if (Math.hypot(tx, ty) < 0.00001) {
    tx = Math.cos(theta);
    ty = Math.sin(theta);
  }

  let rotation = Math.atan2(ty, tx) / DEG;

  while (rotation - source.rotation > 180) {
    rotation -= 360;
  }

  while (rotation - source.rotation < -180) {
    rotation += 360;
  }

  return d(
    anchor.x,
    anchor.y,
    rotation,
    outDistance,
    rotation + 180,
    inDistance,
  );
}

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  void pal;

  const shapes = scene.shapes ?? (scene.shapes = []);
  const groups = scene.groups ?? (scene.groups = []);
  const animations = scene.animations ?? (scene.animations = []);

  const tracks: TrackSpec[] = [];
  const isDark = theme === "dark";

  // ----------------------------------------------------------
  // 01. Palette
  // ----------------------------------------------------------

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
    outline: 3.6,
    secondary: 2.3,
    detail: 1.4,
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

  const id = (name: string): string =>
    prefix + name;

  const parentId = (parent: string): string =>
    parent === "root" ? "root" : id(parent);

  // ----------------------------------------------------------
  // 02. Scene helpers
  // ----------------------------------------------------------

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
      stroke: outline(thickness, color),
    });
  }

  // ----------------------------------------------------------
  // 03. Animation helpers
  // ----------------------------------------------------------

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
      byFrame.set(frame(f), {
        frame: frame(f),
        value: round(value),
        ...(easing !== undefined ? { easing } : {}),
      });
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

  function sample(
    target: string,
    property: Property,
    fn: (f: number) => number,
    step = 3,
  ): void {
    const keys: Key[] = [];

    const initial = fn(0);

    for (let f = 0; f < END; f += step) {
      keys.push([
        f,
        f === 0 ? initial : fn(f),
        "linear",
      ]);
    }

    keys.push([END, initial]);

    trackTarget(
      id(target),
      property,
      keys,
    );
  }

  /**
   * Sample detached cubic vertices.
   *
   * Supported properties are matched to the concrete
   * CubicDetachedVertex type emitted by rivWriter.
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
      "inRotation",
      "outRotation",
      "inDistance",
      "outDistance",
    ];

    const times: number[] = [];

    for (let f = 0; f < END; f += 4) {
      times.push(f);
    }

    times.push(END);

    for (let index = 0; index < points.length; index++) {
      const original = points[index];

      if (!original.cubic) continue;

      const poses = times.map(f =>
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

            case "inRotation":
              return p.cubic!.inRotation!;

            case "outRotation":
              return p.cubic!.rotation;

            case "inDistance":
              return p.cubic!.inDistance ?? 0;

            case "outDistance":
              return p.cubic!.outDistance ?? 0;

            default:
              return 0;
          }
        });

        if (
          Math.max(...values) -
          Math.min(...values) < 0.0001
        ) {
          continue;
        }

        trackTarget(
          `${id(shape)}#p0_${index}`,
          property,
          times.map((f, i): Key => [
            f,
            values[i],
            "linear",
          ]),
        );
      }
    }
  }

  // ----------------------------------------------------------
  // 04. Performance curves
  // ----------------------------------------------------------

  function greeting(f: number): number {
    return (
      pulse(f, 34, 52, 61, 87) +
      0.72 * pulse(f, 91, 108, 114, 141)
    );
  }

  function secondaryGreeting(f: number): number {
    return (
      0.90 * pulse(f, 159, 181, 192, 217) +
      0.58 * pulse(f, 222, 239, 245, 270)
    );
  }

  function anticipation(f: number): number {
    return (
      pulse(f, 15, 27, 31, 43) +
      0.70 * pulse(f, 77, 86, 89, 98) +
      0.85 * pulse(f, 145, 155, 158, 171) +
      0.55 * pulse(f, 210, 219, 223, 233)
    );
  }

  function effort(f: number): number {
    return (
      0.85 * greeting(f) +
      0.70 * secondaryGreeting(f)
    );
  }

  function sway(f: number): number {
    return (
      0.88 * wave(f, 1, -0.55) +
      0.12 * wave(f, 2, -0.30)
    );
  }

  function breath(f: number): number {
    return wave(f, 2, -Math.PI / 2);
  }

  function bodyX(f: number): number {
    return (
      6.4 * sway(f) +
      1.35 * greeting(f) -
      1.35 * secondaryGreeting(f)
    );
  }

  function bodyY(f: number): number {
    return (
      0.90 * breath(f) +
      2.65 * anticipation(f) -
      2.15 * effort(f)
    );
  }

  function bodyRotation(f: number): number {
    // With a low pivot, positive rotation moves the upper
    // silhouette right. Keep that direction coordinated
    // with the pelvis translation.
    return (
      2.8 * sway(f) +
      0.65 * greeting(f) -
      0.65 * secondaryGreeting(f)
    );
  }

  function bodyScaleY(f: number): number {
    return (
      1 +
      0.012 * breath(f) -
      0.027 * anticipation(f) +
      0.028 * effort(f)
    );
  }

  function bodyScaleX(f: number): number {
    return 1 / Math.pow(bodyScaleY(f), 0.80);
  }

  function headX(f: number): number {
    return (
      -1.2 * sway(wrap(f - 9)) +
      0.50 * wave(f, 2, -0.70)
    );
  }

  function headY(f: number): number {
    return (
      -32 +
      0.85 * breath(wrap(f - 7)) -
      1.35 * effort(wrap(f - 8)) +
      0.60 * anticipation(wrap(f - 5))
    );
  }

  function headRotation(f: number): number {
    return (
      -1.35 * sway(wrap(f - 12)) -
      2.15 * greeting(wrap(f - 8)) +
      2.15 * secondaryGreeting(wrap(f - 8)) +
      0.35 * wave(f, 2, -0.4)
    );
  }

  function wingPose(
    f: number,
    side: number,
  ): WingPose {
    const delay = side === 1 ? 0 : 5;

    const t = wrap(f - delay);
    const tipT = wrap(t - 8);

    const main = side === 1
      ? greeting(t)
      : secondaryGreeting(t);

    const other = side === 1
      ? secondaryGreeting(t)
      : greeting(t);

    const tipMain = side === 1
      ? greeting(tipT)
      : secondaryGreeting(tipT);

    const tipOther = side === 1
      ? secondaryGreeting(tipT)
      : greeting(tipT);

    const phase = side === 1 ? 0.45 : -0.85;

    const settle = side === 1
      ? pulse(t, 83, 89, 91, 102)
      : pulse(t, 215, 221, 223, 234);

    return {
      sweep: side * (
        -4.0
        - 2.0 * wave(t, 2, phase)
        + 5.0 * anticipation(t)
        - 40.0 * main
        - 12.0 * other
        + 4.2 * settle
      ),

      bend:
        1.6 * wave(tipT, 2, phase) +
        8.8 * tipMain +
        3.0 * tipOther -
        1.6 * anticipation(tipT),

      spread:
        0.60 * wave(tipT, 2, phase) +
        1.55 * tipMain,
    };
  }

  function gazeX(f: number): number {
    return (
      1.7 * pulse(f, 17, 28, 72, 92) -
      1.7 * pulse(f, 143, 155, 201, 225) +
      0.32 * wave(f, 2, 0.4)
    );
  }

  function gazeY(f: number): number {
    return (
      -0.9 * effort(wrap(f - 3)) +
      0.45 * anticipation(f) +
      0.28 * wave(f, 2, -0.5)
    );
  }

  // ----------------------------------------------------------
  // 05. Group hierarchy
  // ----------------------------------------------------------

  const PIVOT_Y = 72;
  const FOOT_Y = 77;

  group("shadow", "root", 0, 94);
  group("feet", "root");

  group("foot-L", "feet", -29, FOOT_Y);
  group("foot-R", "feet", 29, FOOT_Y);

  group(
    "balance",
    "root",
    bodyX(0),
    PIVOT_Y + bodyY(0),
    {
      rotation: bodyRotation(0),
    },
  );

  group("body", "balance", 0, 0, {
    scaleX: bodyScaleX(0),
    scaleY: bodyScaleY(0),
  });

  group("plumage", "body", 0, -PIVOT_Y);

  group("tail", "plumage", 2, 51);
  group("torso", "plumage", 0, 12);

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    // Root moved inward and down relative to r2.
    group(
      `shoulder-${suffix}`,
      "plumage",
      side * 43,
      2,
      { rotation: wingPose(0, side).sweep },
    );

    // Covered by the torso and foot silhouettes.
    group(
      `ankle-${suffix}`,
      "plumage",
      side * 27,
      63,
    );
  }

  group("head", "plumage", headX(0), headY(0), {
    rotation: headRotation(0),
  });

  group("face", "head");
  group("expression", "face");

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    group(
      `brow-${suffix}`,
      "expression",
      side * 22,
      -14,
    );

    group(
      `eye-${suffix}`,
      "expression",
      side * 22,
      2.5,
    );

    group(
      `pupil-${suffix}`,
      `eye-${suffix}`,
      0,
      0,
    );

    group(
      `closed-eye-${suffix}`,
      "expression",
      side * 22,
      3.2,
      { opacity: 0 },
    );
  }

  group("beak", "expression", 0, 19);
  group("beak-lower", "beak", 0, 0);
  group("beak-upper", "beak", 0, 0);

  // ----------------------------------------------------------
  // 06. Ground shadow
  // ----------------------------------------------------------

  oval(
    "shadow-outer",
    "shadow",
    0, 0,
    165, 24,
    C.shadow,
    { opacity: 0.060 },
  );

  oval(
    "shadow-middle",
    "shadow",
    0, -1,
    142, 18,
    C.shadow,
    { opacity: 0.090 },
  );

  oval(
    "shadow-inner",
    "shadow",
    0, -2,
    112, 12,
    C.shadow,
    { opacity: 0.13 },
  );

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    oval(
      `shadow-contact-${suffix}`,
      "shadow",
      side * 29,
      -3,
      45, 9,
      C.shadow,
      { opacity: 0.19 },
    );
  }

  // ----------------------------------------------------------
  // 07. Webbed feet
  // ----------------------------------------------------------

  const footContour: Point[] = [
    c(-13, -12, -30, 7, 8),
    c(7, -15, 5, 8, 8),
    c(21, -5, 49, 6, 7),

    c(27, 5, 95, 5, 5),
    c(21, 13, 174, 5, 4),

    c(12, 12, 175, 3, 3),
    c(5, 16, 180, 4, 4),

    c(-7, 13, 185, 4, 4),
    c(-16, 15, 194, 5, 5),

    c(-25, 8, -93, 6, 5),
    c(-22, -4, -48, 6, 6),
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
      ], -12, -16, 14, 17),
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
        c(-17, -4, -25, 5),
        c(-3, -9, 0, 6),
        c(11, -5, 32, 5),
        c(14, 0, 128, 3),
        c(1, -1, 175, 5),
        c(-11, 0, 182, 5),
      ], side),
      C.goldLight,
      { opacity: 0.43 },
    );

    line(
      `toe-outer-${suffix}`,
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
      `toe-inner-${suffix}`,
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
      -6,
      9, 2.8,
      C.ivory,
      {
        opacity: 0.40,
        rotation: side * -9,
      },
    );
  }

  // ----------------------------------------------------------
  // 08. Anatomical foot connectors
  //
  // Both ankles overlap the torso and the upper rear part
  // of each foot. They absorb small relative displacement
  // between the rocking torso and planted feet.
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    path(
      `ankle-main-${suffix}`,
      `ankle-${suffix}`,
      mirror([
        c(-16, -15, -30, 7),
        c(7, -18, 10, 7),
        c(18, -5, 84, 7),
        c(15, 8, 137, 6),
        c(0, 12, 180, 7),
        c(-14, 7, -130, 5),
        c(-18, -4, -92, 6),
      ], side),
      linearGradient([
        [C.backBase, 0],
        [C.backDark, 0.65],
        [C.crownDeep, 1],
      ], -9, -18, 12, 13),
    );
  }

  // ----------------------------------------------------------
  // 09. Short tail
  // ----------------------------------------------------------

  path(
    "tail-main",
    "tail",
    [
      c(-29, -7, -36, 12),
      c(9, -18, 0, 13),
      c(35, -5, 61, 10),
      c(44, 13, 125, 7),
      c(23, 23, 178, 12),
      c(-9, 20, -153, 11),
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

  // ----------------------------------------------------------
  // 10. Flippers
  //
  // Long proximal overlap with the torso.
  // Distal taper retains a recognizable penguin silhouette.
  // ----------------------------------------------------------

  const wingOuter: Point[] = [
    c(-17, -10, -35, 9, 10),
    c(8, -8, 35, 10, 12),
    c(28, 12, 58, 12, 15),
    c(39, 36, 79, 13, 13),
    c(37, 55, 108, 8, 7),
    c(26, 66, 175, 7, 8),
    c(12, 54, -124, 10, 12),
    c(0, 30, -112, 12, 10),
    c(-13, 9, -112, 9, 8),
  ];

  const wingShade: Point[] = [
    c(5, 10, 38, 6),
    c(24, 29, 62, 10),
    c(33, 51, 96, 9),
    c(26, 60, 170, 5),
    c(14, 49, -122, 9),
    c(3, 28, -114, 10),
    c(-4, 12, -75, 4),
  ];

  const wingHighlight: Point[] = [
    c(6, -1, 18, 4),
    c(20, 12, 47, 7),
    c(30, 30, 66, 8),
    c(31, 39, 137, 4),
    c(25, 30, -116, 5),
    c(15, 15, -134, 6),
    c(5, 4, -100, 3),
  ];

  const wingTipPatch: Point[] = [
    c(24, 43, 42, 4),
    c(34, 51, 83, 5),
    c(29, 60, 150, 3),
    c(23, 58, -148, 4),
    c(18, 50, -112, 4),
    c(19, 44, -13, 3),
  ];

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
      ], -side * 16, -10, side * 36, 66),
      { stroke: outline() },
    );

    layer(
      "trailing-shade",
      wingShade,
      linearGradient([
        [C.wingBase, 0],
        [C.wingDark, 0.55],
        [C.wingTip, 1],
      ], 0, 6, side * 32, 64),
      { opacity: 0.70 },
    );

    layer(
      "leading-light",
      wingHighlight,
      linearGradient([
        [C.featherLight, 0],
        [C.wingLight, 0.66],
        [C.wingMid, 1],
      ], side * 5, 0, side * 31, 40),
      { opacity: 0.48 },
    );

    layer(
      "tip-volume",
      wingTipPatch,
      mix(C.wingDark, C.wingTip, 0.5),
      { opacity: 0.31 },
    );

    const featherLines: Point[][] = [
      [
        c(15, 30, 63, 0, 5),
        c(23, 44, 72, 5, 0),
      ],
      [
        c(11, 37, 66, 0, 4),
        c(18, 49, 68, 4, 0),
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
        0.32,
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

  buildWing("L", -1);
  buildWing("R", 1);

  // ----------------------------------------------------------
  // 11. Pear-shaped torso
  // ----------------------------------------------------------

  const torsoContour: Point[] = [
    c(0, -65, 0, 25, 25),
    c(38, -52, 38, 17, 18),
    c(55, -19, 75, 17, 19),

    c(65, 18, 90, 17, 15),
    c(56, 45, 139, 13, 16),

    c(30, 61, 163, 14, 14),
    c(0, 66, 180, 14, 14),
    c(-30, 61, -163, 14, 14),

    c(-56, 45, -139, 16, 13),
    c(-65, 18, -90, 15, 17),

    c(-55, -19, -75, 19, 17),
    c(-38, -52, -38, 18, 17),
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
    { stroke: outline() },
  );

  path(
    "torso-right-volume",
    "torso",
    [
      c(25, -45, 30, 10),
      c(48, -19, 76, 12),
      c(59, 18, 90, 14),
      c(51, 41, 138, 11),
      c(29, 55, 167, 13),
      c(10, 54, -111, 6),
      c(30, 26, -84, 14),
      c(31, -8, -101, 13),
    ],
    linearGradient([
      [C.backBase, 0],
      [C.backDark, 0.60],
      [C.crownDeep, 1],
    ], 16, -38, 58, 50),
    { opacity: 0.63 },
  );

  path(
    "torso-left-rim-light",
    "torso",
    [
      c(-44, -24, -111, 7),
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
    { opacity: 0.42 },
  );

  // ----------------------------------------------------------
  // 12. Ivory belly bib
  //
  // Raised upper edge overlaps the head mask.
  // Wider lower contour emphasizes the chick anatomy.
  // ----------------------------------------------------------

  const bibContour: Point[] = [
    c(0, -43, 0, 17, 17),
    c(31, -30, 45, 14, 14),
    c(44, 1, 79, 14, 15),
    c(47, 28, 105, 12, 12),
    c(30, 50, 157, 13, 13),

    c(0, 57, 180, 16, 16),

    c(-30, 50, -157, 13, 13),
    c(-47, 28, -105, 12, 12),
    c(-44, 1, -79, 15, 14),
    c(-31, -30, -45, 14, 14),
  ];

  path(
    "belly-edge",
    "torso",
    bibContour.map(p => ({
      ...p,
      y: p.y + 1.4,
    })),
    mix(C.backDark, C.ivoryShadow, 0.28),
    { opacity: 0.72 },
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
    ], -28, -45, 34, 60),
  );

  path(
    "belly-lower-ambient",
    "torso",
    [
      c(-39, 28, 65, 6),
      c(-17, 42, 12, 12),
      c(8, 43, -8, 12),
      c(33, 33, -37, 11),
      c(41, 30, 92, 4),
      c(25, 48, 154, 11),
      c(0, 53, 180, 13),
      c(-26, 46, -150, 11),
    ],
    linearGradient([
      [C.ivoryCool, 0],
      [C.ivoryShadow, 1],
    ], 0, 25, 5, 55),
    { opacity: 0.40 },
  );

  path(
    "belly-soft-highlight",
    "torso",
    [
      c(-27, -20, -40, 8),
      c(-7, -27, 0, 9),
      c(7, -20, 73, 7),
      c(3, 2, 117, 9),
      c(-12, 20, 148, 8),
      c(-25, 17, -114, 7),
      c(-31, 0, -81, 8),
    ],
    C.specular,
    { opacity: 0.22 },
  );

  oval(
    "belly-gloss",
    "torso",
    -20, -10,
    18, 33,
    C.specular,
    {
      opacity: 0.13,
      rotation: 22,
    },
  );

  for (const [i, x, y, rotation] of [
    [0, -49, 37, -19],
    [1, -45, 43, -28],
    [2, 49, 39, 18],
  ] as const) {
    oval(
      `torso-feather-mark-${i}`,
      "torso",
      x, y,
      3.0, 7.1,
      C.featherLight,
      {
        opacity: 0.15,
        rotation,
      },
    );
  }

  // ----------------------------------------------------------
  // 13. Integrated neck shading
  // ----------------------------------------------------------

  path(
    "neck-contact",
    "plumage",
    [
      c(-46, -19, -10, 13),
      c(0, -25, 0, 17),
      c(46, -19, 21, 13),
      c(42, -4, 145, 9),
      c(0, 12, 180, 19),
      c(-42, -4, -145, 9),
    ],
    C.crownDeep,
    { opacity: 0.23 },
  );

  // ----------------------------------------------------------
  // 14. Head
  //
  // Head lowered three units, with increased lower overlap.
  // Keep the lower face round rather than creating a neck gap.
  // ----------------------------------------------------------

  const headContour: Point[] = [
    c(0, -62, 0, 23, 23),
    c(39, -49, 39, 18, 17),
    c(56, -22, 76, 14, 15),
    c(57, 9, 108, 13, 12),

    c(39, 34, 150, 13, 15),
    c(0, 44, 180, 19, 19),
    c(-39, 34, -150, 15, 13),

    c(-57, 9, -108, 12, 13),
    c(-56, -22, -76, 15, 14),
    c(-39, -49, -39, 17, 18),
  ];

  const headFill = linearGradient([
    [C.crownLight, 0],
    [C.crownMid, 0.29],
    [C.crownBase, 0.58],
    [C.crownDark, 0.86],
    [C.crownDeep, 1],
  ], -36, -64, 42, 45);

  path(
    "head-main",
    "head",
    headContour,
    headFill,
  );

  // Open crown outline.
  //
  // Omitting the lower internal outline prevents the head
  // from appearing to be a separate ball placed on the body.
  line(
    "head-crown-outline",
    "head",
    [
      c(-39, 34, -151, 0, 13),
      c(-57, 9, -108, 12, 13),
      c(-56, -22, -76, 15, 14),
      c(-39, -49, -39, 17, 18),
      c(0, -62, 0, 23, 23),
      c(39, -49, 39, 18, 17),
      c(56, -22, 76, 14, 15),
      c(57, 9, 108, 13, 12),
      c(39, 34, 150, 13, 0),
    ],
    C.ink,
    W.outline,
  );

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
    { opacity: 0.40 },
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
    { opacity: 0.30 },
  );

  path(
    "head-right-ambient",
    "head",
    [
      c(39, -42, 52, 8),
      c(52, -17, 82, 11),
      c(53, 11, 112, 12),
      c(39, 29, 146, 10),
      c(28, 31, -92, 4),
      c(43, 4, -96, 11),
      c(42, -22, -112, 10),
    ],
    C.crownDeep,
    { opacity: 0.38 },
  );

  // Subtle lower cheek feather overlap.
  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    path(
      `head-lower-feathers-${suffix}`,
      "head",
      mirror([
        c(40, 20, 75, 4),
        c(43, 29, 105, 5),
        c(34, 38, 155, 6),
        c(21, 41, 180, 5),
        c(28, 32, -42, 6),
        c(36, 24, -45, 4),
      ], side),
      mix(C.crownBase, C.backBase, 0.50),
      { opacity: 0.65 },
    );
  }

  // ----------------------------------------------------------
  // 15. Golden auricular markings
  // ----------------------------------------------------------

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
      { opacity: 0.38 },
    );
  }

  // ----------------------------------------------------------
  // 16. Heart-shaped facial mask
  // ----------------------------------------------------------

  const faceMask: Point[] = [
    // Smooth horizontal tangent at the central valley.
    c(0, -16, 0, 5, 5),

    c(16, -30, -12, 9, 10),
    c(36, -24, 40, 10, 9),
    c(46, -6, 80, 9, 10),
    c(44, 15, 116, 10, 10),
    c(29, 32, 153, 12, 12),

    c(0, 39, 180, 15, 15),

    c(-29, 32, -153, 12, 12),
    c(-44, 15, -116, 10, 10),
    c(-46, -6, -80, 10, 9),
    c(-36, -24, -40, 9, 10),
    c(-16, -30, 12, 10, 9),
  ];

  path(
    "face-mask-rim",
    "face",
    faceMask.map(p => ({
      ...p,
      x: p.x * 1.025,
      y: p.y * 1.025 + 0.65,
    })),
    mix(C.crownDeep, C.ivoryShadow, 0.23),
    { opacity: 0.49 },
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
    ], -25, -32, 26, 40),
  );

  path(
    "face-lower-volume",
    "face",
    [
      c(-39, 17, 38, 6),
      c(-19, 27, 10, 10),
      c(0, 30, 0, 10),
      c(23, 26, -15, 9),
      c(39, 15, -46, 6),
      c(34, 26, 138, 6),
      c(15, 35, 163, 9),
      c(0, 37, 180, 8),
      c(-24, 32, -156, 11),
    ],
    C.ivoryShadow,
    { opacity: 0.20 },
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
      { opacity: 0.64 },
    );
  }

  // ----------------------------------------------------------
  // 17. Cheeks and eyebrows
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    oval(
      `cheek-soft-${suffix}`,
      "expression",
      side * 32,
      18,
      21, 12,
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
      15.5, 7.7,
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
      oval(
        `cheek-freckle-${suffix}-${i}`,
        "expression",
        side * 32 + (i - 1) * 3.6,
        17.2 + (i === 1 ? -0.65 : 0.2),
        1.45, 2.2,
        mix(C.cheekDeep, C.beakSeam, 0.12),
        {
          opacity: 0.38,
          rotation: -19,
        },
      );
    }

    oval(
      `cheek-glint-${suffix}`,
      "expression",
      side * 32 - 2,
      15.8,
      5.2, 1.7,
      C.specular,
      { opacity: 0.24 },
    );

    line(
      `brow-line-${suffix}`,
      `brow-${suffix}`,
      mirror([
        c(-6, 0.8, -30, 0, 3),
        c(0, -1.2, 0, 3.3),
        c(6, 0.6, 28, 3, 0),
      ], side),
      mix(C.crownBase, C.ivoryShadow, 0.25),
      2.0,
      0.88,
    );
  }

  // ----------------------------------------------------------
  // 18. Eyes
  //
  // A stationary eye shell contains a separate gaze group.
  // Pupil movement is intentionally small to stay inside it.
  // ----------------------------------------------------------

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const parent = `eye-${suffix}`;
    const pupil = `pupil-${suffix}`;

    oval(
      `eye-socket-${suffix}`,
      "expression",
      side * 22,
      2.8,
      20.0, 26.8,
      C.eyeRim,
      { opacity: 0.22 },
    );

    oval(
      `eye-outline-${suffix}`,
      parent,
      0, 0,
      18.0, 24.0,
      C.ink,
    );

    oval(
      `eye-iris-${suffix}`,
      parent,
      0, 0.3,
      15.2, 21.0,
      linearGradient([
        [C.eyeDark, 0],
        [C.eyeMid, 0.46],
        [C.eyeLight, 1],
      ], -3, -10, 4, 10),
    );

    oval(
      `eye-pupil-${suffix}`,
      pupil,
      -0.15, -1.0,
      10.8, 15.5,
      C.eyeDark,
    );

    oval(
      `eye-lower-reflection-${suffix}`,
      parent,
      1.2, 7.4,
      8.6, 3.5,
      C.reflectedLight,
      {
        opacity: 0.25,
        rotation: -12,
      },
    );

    oval(
      `eye-specular-main-${suffix}`,
      pupil,
      -2.8, -4.7,
      5.6, 6.6,
      C.specular,
      {
        rotation: -24,
      },
    );

    oval(
      `eye-specular-secondary-${suffix}`,
      pupil,
      3.0, 3.1,
      2.35, 2.8,
      C.specular,
      { opacity: 0.88 },
    );

    oval(
      `eye-specular-pin-${suffix}`,
      pupil,
      -0.3, -7.2,
      1.45, 1.55,
      C.specular,
      { opacity: 0.72 },
    );

    line(
      `closed-lid-line-${suffix}`,
      `closed-eye-${suffix}`,
      [
        c(-8.0, -0.8, 24, 0, 3.2),
        c(0, 1.5, 0, 3.8),
        c(8.0, -0.8, -24, 3.2, 0),
      ],
      C.eyeDark,
      2.8,
    );

    line(
      `closed-lid-light-${suffix}`,
      `closed-eye-${suffix}`,
      [
        c(-5.5, -2.8, 16, 0, 2),
        c(0, -2.1, 0, 2.5),
        c(5.5, -2.8, -16, 2, 0),
      ],
      C.ivoryShadow,
      W.fine,
      0.65,
    );
  }

  // ----------------------------------------------------------
  // 19. Beak contact and mouth
  // ----------------------------------------------------------

  oval(
    "beak-contact-shadow",
    "expression",
    0, 23,
    28, 15,
    C.beakSeam,
    { opacity: 0.12 },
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
      1.55,
      0.70,
    );
  }

  oval(
    "mouth-interior",
    "beak",
    0, 3.4,
    23, 9.4,
    C.beakSeam,
    { opacity: 0.9 },
  );

  path(
    "beak-lower-shell",
    "beak-lower",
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
    { stroke: outline(W.secondary) },
  );

  path(
    "beak-upper-shell",
    "beak-upper",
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
      [C.beakBase, 0.80],
      [C.goldDark, 1],
    ], -9, -9, 11, 7),
    { stroke: outline(W.secondary) },
  );

  path(
    "beak-upper-highlight",
    "beak-upper",
    [
      c(-10.5, -2.5, -38, 3),
      c(-4.0, -6.0, -8, 3.7),
      c(4.0, -5.8, 15, 3.7),
      c(7.5, -3.0, 106, 2),
      c(0.5, -2.5, 180, 3.5),
      c(-7.5, 0.0, 163, 3),
    ],
    C.goldLight,
    { opacity: 0.76 },
  );

  line(
    "beak-seam",
    "beak-upper",
    [
      c(-12.0, 0.2, 22, 0, 4.0),
      c(0, 4.5, 0, 5),
      c(12.0, 0.2, -22, 4.0, 0),
    ],
    C.beakSeam,
    1.5,
    0.80,
  );

  oval(
    "beak-glint",
    "beak-upper",
    -4.5, -4.4,
    5.8, 2.0,
    C.specular,
    {
      opacity: 0.64,
      rotation: -13,
    },
  );

  // ----------------------------------------------------------
  // 20. Body weight transfer
  // ----------------------------------------------------------

  sample("balance", "x", bodyX);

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

  sample("body", "scaleY", bodyScaleY);
  sample("body", "scaleX", bodyScaleX);

  // ----------------------------------------------------------
  // 21. Planted foot deformation
  //
  // Compensation around the bottom of the foot maintains
  // a stable contact plane during compression.
  // ----------------------------------------------------------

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

    function footScaleY(f: number): number {
      return 1 - 0.050 * load(f);
    }

    sample(
      parent,
      "scaleX",
      f => 1 + 0.040 * load(f),
    );

    sample(
      parent,
      "scaleY",
      footScaleY,
    );

    sample(
      parent,
      "y",
      f => FOOT_Y + 16 * (1 - footScaleY(f)),
    );

    // Remove unnecessary planted-foot rotation.
    // The visible weight transfer is compression, not skating.
    sample(
      `ankle-${suffix}`,
      "scaleY",
      f => 1 + 0.025 * (1 - load(f)),
    );

    sample(
      `shadow-contact-${suffix}`,
      "opacity",
      f => 0.14 + 0.10 * load(f),
    );
  }

  // ----------------------------------------------------------
  // 22. Head follow-through
  // ----------------------------------------------------------

  sample("head", "rotation", headRotation);
  sample("head", "x", headX);
  sample("head", "y", headY);

  sample(
    "head",
    "scaleY",
    f => (
      1 +
      0.008 * breath(wrap(f - 7)) +
      0.010 * effort(wrap(f - 6)) -
      0.006 * anticipation(wrap(f - 5))
    ),
  );

  sample(
    "head",
    "scaleX",
    f => (
      1 -
      0.006 * breath(wrap(f - 7)) -
      0.008 * effort(wrap(f - 6)) +
      0.004 * anticipation(wrap(f - 5))
    ),
  );

  sample(
    "tail",
    "rotation",
    f => (
      -4.4 * sway(wrap(f - 17)) +
      1.4 * wave(f, 2, -0.8)
    ),
  );

  sample(
    "tail",
    "scaleY",
    f => (
      1 +
      0.025 * breath(wrap(f - 13))
    ),
  );

  // ----------------------------------------------------------
  // 23. Flipper motion
  // ----------------------------------------------------------

  for (const wing of deformableWings) {
    const { suffix, side, layers } = wing;

    const poseAt = (f: number): WingPose =>
      wingPose(f, side);

    sample(
      `shoulder-${suffix}`,
      "rotation",
      f => poseAt(f).sweep,
      2,
    );

    sample(
      `shoulder-${suffix}`,
      "scaleX",
      f => (
        1 -
        0.022 * Math.abs(poseAt(f).bend) / 11 +
        0.012 * wave(f, 2, side * 0.4)
      ),
    );

    sample(
      `shoulder-${suffix}`,
      "scaleY",
      f => (
        1 +
        0.030 * Math.abs(poseAt(f).bend) / 11
      ),
    );

    for (const layer of layers) {
      morphWing(
        layer.name,
        layer.points,
        side,
        poseAt,
      );
    }
  }

  // ----------------------------------------------------------
  // 24. Blinks
  //
  // One continuous blink amount drives all affected layers.
  // No mismatch between independently eased scale and opacity.
  //
  // Full blink:
  // close 5 frames, hold 2 frames, open 9 frames.
  // The secondary blink is shallower and faster.
  // ----------------------------------------------------------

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
      open: 9,
      depth: 1,
    },
    {
      start: 145,
      close: 5,
      hold: 2,
      open: 9,
      depth: 1,
    },
    {
      start: 170,
      close: 4,
      hold: 1,
      open: 7,
      depth: 0.82,
    },
    {
      start: 253,
      close: 5,
      hold: 2,
      open: 10,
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
        a = Math.pow(local / closeEnd, 1.60);
      } else if (
        local >= closeEnd &&
        local <= holdEnd
      ) {
        a = 1;
      } else if (
        local > holdEnd &&
        local < openEnd
      ) {
        const u = (local - holdEnd) / blink.open;

        a = Math.pow(1 - u, 2.15);
      }

      amount = Math.max(
        amount,
        a * blink.depth,
      );
    }

    return clamp(amount, 0, 1);
  }

  for (const [suffix, side] of [
    ["L", -1],
    ["R", 1],
  ] as const) {
    const delay = side === 1 ? 1 : 0;

    const blink = (f: number): number =>
      blinkAmount(f, delay);

    sample(
      `eye-${suffix}`,
      "scaleY",
      f => 1 - 0.955 * blink(f),
      1,
    );

    sample(
      `eye-${suffix}`,
      "scaleX",
      f => 1 + 0.045 * blink(f),
      1,
    );

    sample(
      `eye-${suffix}`,
      "y",
      f => 2.5 + 0.70 * blink(f),
      1,
    );

    sample(
      `eye-${suffix}`,
      "opacity",
      f => 1 - smooth(
        (blink(f) - 0.80) / 0.20,
      ),
      1,
    );

    sample(
      `closed-eye-${suffix}`,
      "opacity",
      f => smooth(
        (blink(f) - 0.80) / 0.20,
      ),
      1,
    );

    sample(
      `eye-socket-${suffix}`,
      "opacity",
      f => 0.22 * (1 - blink(f)),
      1,
    );

    // Gaze gently leads the greeting gesture.
    sample(
      `pupil-${suffix}`,
      "x",
      f => gazeX(f),
      2,
    );

    sample(
      `pupil-${suffix}`,
      "y",
      f => gazeY(f),
      2,
    );

    // Eyebrow changes precede head motion.
    sample(
      `brow-${suffix}`,
      "y",
      f => (
        -14
        - 1.65 * effort(wrap(f + 4))
        + 0.80 * anticipation(f)
        + 0.55 * blink(f)
      ),
      2,
    );

    sample(
      `brow-${suffix}`,
      "rotation",
      f => (
        side * (
          -3.0 * effort(wrap(f + 4)) +
          2.2 * anticipation(f)
        )
      ),
      2,
    );
  }

  // ----------------------------------------------------------
  // 25. Expression response
  // ----------------------------------------------------------

  function chirp(f: number): number {
    return (
      pulse(f, 43, 49, 52, 61) +
      0.65 * pulse(f, 101, 107, 110, 120) +
      0.78 * pulse(f, 174, 180, 184, 195) +
      0.45 * pulse(f, 234, 239, 242, 250)
    );
  }

  sample(
    "expression",
    "y",
    f => (
      -0.50 * effort(f) +
      0.20 * breath(f)
    ),
  );

  sample(
    "beak",
    "scaleX",
    f => (
      1 +
      0.035 * effort(f) +
      0.018 * chirp(f)
    ),
    2,
  );

  sample(
    "beak",
    "scaleY",
    f => (
      1 -
      0.018 * effort(f) +
      0.018 * chirp(f)
    ),
    2,
  );

  sample(
    "beak-upper",
    "y",
    f => -0.48 * chirp(f),
    2,
  );

  sample(
    "beak-lower",
    "y",
    f => 1.95 * chirp(f),
    2,
  );

  sample(
    "beak-lower",
    "scaleY",
    f => 1 + 0.035 * chirp(f),
    2,
  );

  sample(
    "mouth-interior",
    "scaleY",
    f => 1 + 0.30 * chirp(f),
    2,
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
        0.045 * effort(f)
      ),
    );
  }

  // ----------------------------------------------------------
  // 26. Ground shadow response
  // ----------------------------------------------------------

  sample(
    "shadow",
    "x",
    f => bodyX(f) * 0.22,
  );

  sample(
    "shadow-outer",
    "scaleX",
    f => (
      1 +
      0.025 * Math.abs(sway(f)) +
      0.025 * anticipation(f)
    ),
  );

  sample(
    "shadow-middle",
    "scaleX",
    f => (
      1 +
      0.020 * Math.abs(sway(f)) +
      0.020 * anticipation(f)
    ),
  );

  sample(
    "shadow-inner",
    "opacity",
    f => (
      0.13 -
      0.018 * effort(f) +
      0.015 * anticipation(f)
    ),
  );

  // ----------------------------------------------------------
  // 27. Synchronize setup pose with frame zero
  // ----------------------------------------------------------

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
    // Vertex geometry was initialized with wingPose(0).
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

  // ----------------------------------------------------------
  // 28. Register idle loop
  // ----------------------------------------------------------

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
