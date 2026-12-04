// rive-mcp by ODU33104. Original vector penguin.
// See LICENSE and AGENTS.md.
//
// Penguin r6 — Little Emperor
// Based on chars-wip, commit 83bae89.
// Source blob: 95a24683987a7f8a5a1110102f201447cf87127e.
//
// Round 6 improvements:
// - Remove residual cream-colored auricular markings.
// - Keep the rounded r5 head geometry.
// - Inset the facial mask and remove its expanded outer rim.
// - Clip facial components to an inset head silhouette.
// - Draw the complete head outline above all facial components.
// - Share one silhouette stroke token between head, torso,
//   flippers, feet and tail.
// - Preserve r5 body breathing, shoulder motion, distal bending,
//   head follow-through, blinking, gaze and expression timing.
//
// Contract:
// - One self-contained TypeScript file.
// - Type-only import from ../rivWriter.js.
// - Nominal 256 x 256 coordinate space.
// - 240–300 frames at 60 fps.
// - No external dependencies.
//
// Verification:
// - Based on the GitHub source and reported r5 render observations.
// - rivWriter.ts clipping and drawable ordering were inspected.
// - Compilation and actual Rive runtime rendering of r6
//   remain unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec,
} from "../rivWriter.js";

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

type Blink = {
  start: number;
  close: number;
  hold: number;
  open: number;
  depth: number;
};

const END = 288;
const FPS = 60;
const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const SIDES = [
  ["L", -1],
  ["R", 1],
] as const;

// ------------------------------------------------------------
// 01. Mathematical helpers
// ------------------------------------------------------------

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
    return smoother(
      (f - start) / (riseEnd - start),
    );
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

// ------------------------------------------------------------
// 02. Cubic geometry
// ------------------------------------------------------------

/**
 * Smooth cubic vertex.
 *
 * Incoming and outgoing handles share a tangent axis.
 * rotation is the outgoing tangent in degrees.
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
 * Explicit detached cubic handles.
 *
 * Animated flipper vertices always use CubicDetachedVertex,
 * regardless of their initial control-handle lengths.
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

function clonePoints(points: Point[]): Point[] {
  return points.map(p => ({
    ...p,
    ...(p.cubic ? {
      cubic: { ...p.cubic },
    } : {}),
  }));
}

/**
 * Uniformly scale anchors AND cubic handles.
 *
 * Scaling only the anchor coordinates changes the actual
 * contour curvature and may create unexpected overshoot.
 */
function scaleContour(
  points: Point[],
  factor: number,
  cx = 0,
  cy = 0,
): Point[] {
  return points.map(p => {
    const result: Point = {
      ...p,
      x: cx + (p.x - cx) * factor,
      y: cy + (p.y - cy) * factor,
    };

    if (p.radius !== undefined) {
      result.radius = p.radius * factor;
    }

    if (p.cubic) {
      result.cubic = {
        ...p.cubic,

        ...(p.cubic.distance !== undefined ? {
          distance: p.cubic.distance * factor,
        } : {}),

        ...(p.cubic.inDistance !== undefined ? {
          inDistance: p.cubic.inDistance * factor,
        } : {}),

        ...(p.cubic.outDistance !== undefined ? {
          outDistance: p.cubic.outDistance * factor,
        } : {}),
      };
    }

    return result;
  });
}

/**
 * Mathematically rounded cubic ellipse.
 *
 * The successful r5 head silhouette is retained exactly.
 */
function cubicEllipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  segments = 16,
): Point[] {
  const result: Point[] = [];

  const step = TAU / segments;
  const k = (4 / 3) * Math.tan(step / 4);

  for (let i = 0; i < segments; i++) {
    const angle = i * step;

    const x = cx + rx * Math.sin(angle);
    const y = cy - ry * Math.cos(angle);

    const dx = rx * Math.cos(angle);
    const dy = ry * Math.sin(angle);

    const rotation = Math.atan2(dy, dx) / DEG;
    const distance = k * Math.hypot(dx, dy);

    result.push(
      c(
        round(x),
        round(y),
        round(rotation),
        round(distance),
        round(distance),
      ),
    );
  }

  return result;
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

    start: {
      x: x0,
      y: y0,
    },

    end: {
      x: x1,
      y: y1,
    },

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

    start: {
      x,
      y,
    },

    end: {
      x: x + radius,
      y,
    },

    stops: stops.map(([color, position]) => ({
      color,
      position,
    })),
  };
}

// ------------------------------------------------------------
// 03. Flipper deformation
//
// Preserve r5 deformation parameters.
// ------------------------------------------------------------

function deformWingPoint(
  point: Vec,
  pose: WingPose,
  side: number,
): Vec {
  const u = clamp(
    (point.y - 14) / 53,
    0,
    1,
  );

  const bend =
    pose.bend *
    u * u *
    (0.70 + 0.30 * u);

  const spread =
    pose.spread *
    u * u *
    (3 - 2 * u);

  return {
    x:
      point.x +
      side * (bend + spread),

    y:
      point.y -
      Math.abs(pose.bend) *
      0.070 *
      u * u,
  };
}

function deformWing(
  point: Point,
  pose: WingPose,
  side: number,
): Point {
  const anchor =
    deformWingPoint(point, pose, side);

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
    source.inDistance ??
    source.distance ??
    0;

  const outLength =
    source.outDistance ??
    source.distance ??
    0;

  const incoming = deformWingPoint(
    {
      x:
        point.x +
        Math.cos(incomingAngle) * inLength,

      y:
        point.y +
        Math.sin(incomingAngle) * inLength,
    },
    pose,
    side,
  );

  const outgoing = deformWingPoint(
    {
      x:
        point.x +
        Math.cos(theta) * outLength,

      y:
        point.y +
        Math.sin(theta) * outLength,
    },
    pose,
    side,
  );

  const ix = incoming.x - anchor.x;
  const iy = incoming.y - anchor.y;

  const ox = outgoing.x - anchor.x;
  const oy = outgoing.y - anchor.y;

  const inDistance = Math.hypot(ix, iy);
  const outDistance = Math.hypot(ox, oy);

  let tx = Math.cos(theta);
  let ty = Math.sin(theta);

  if (
    inDistance > 0.00001 ||
    outDistance > 0.00001
  ) {
    tx =
      (
        outDistance > 0.00001
          ? ox / outDistance
          : 0
      ) -
      (
        inDistance > 0.00001
          ? ix / inDistance
          : 0
      );

    ty =
      (
        outDistance > 0.00001
          ? oy / outDistance
          : 0
      ) -
      (
        inDistance > 0.00001
          ? iy / inDistance
          : 0
      );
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

// ------------------------------------------------------------
// 04. Character entry point
// ------------------------------------------------------------

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  // Preserve species-specific penguin coloration.
  void pal;

  const shapes =
    scene.shapes ?? (scene.shapes = []);

  const groups =
    scene.groups ?? (scene.groups = []);

  const animations =
    scene.animations ?? (scene.animations = []);

  const tracks: TrackSpec[] = [];

  const isDark = theme === "dark";

  // ----------------------------------------------------------
  // 05. Palette and shared stroke tokens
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

  /**
   * Single source of truth for external silhouette strokes.
   *
   * Head, torso and both flippers must use this token.
   * Feet and tail use it as well.
   */
  const SILHOUETTE_STROKE: Stroke = {
    color: C.ink,
    thickness: W.outline,
    cap: "round",
    join: "round",
  };

  function silhouetteStroke(): Stroke {
    return {
      ...SILHOUETTE_STROKE,
    };
  }

  function detailStroke(
    thickness = W.detail,
    color = C.ink,
  ): Stroke {
    return {
      color,
      thickness,
      cap: "round",
      join: "round",
    };
  }

  const prefix = "penguin-";

  const id = (name: string): string =>
    prefix + name;

  const parentId = (parent: string): string =>
    parent === "root"
      ? "root"
      : id(parent);

  // ----------------------------------------------------------
  // 06. Scene construction helpers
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

      fill:
        typeof fill === "string"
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

      fill:
        typeof fill === "string"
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
      stroke: detailStroke(thickness, color),
    });
  }

  /**
   * Invisible clipping geometry.
   *
   * Do not add fill, stroke or opacity=0.
   * The writer uses this shape's path as a clipping source.
   */
  function clipSource(
    name: string,
    parent: string,
    points: Point[],
  ): void {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points: clonePoints(points),
      closed: true,
    });
  }

  /**
   * Closed stroke-only contour.
   *
   * Placed after all head and facial drawables to ensure
   * that no facial fill can overpaint the outline.
   */
  function silhouetteContour(
    name: string,
    parent: string,
    points: Point[],
  ): void {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points: clonePoints(points),
      closed: true,
      opacity: 1,
      stroke: silhouetteStroke(),

      // rivWriter defines larger z values as foreground.
      z: shapes.reduce(
        (highest, shape, index) =>
          Math.max(highest, shape.z ?? index),
        shapes.length,
      ) + 1,
    });
  }

  // ----------------------------------------------------------
  // 07. Animation infrastructure
  //
  // Retain r5 duration, sampling and vertex track semantics.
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
      const actualFrame = frame(f);

      byFrame.set(actualFrame, {
        frame: actualFrame,
        value: round(value),

        ...(easing !== undefined
          ? { easing }
          : {}),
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
   * All animated flipper paths have one subpath.
   *
   * Writer target format:
   * <shapeId>#p0_<pointIndex>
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

    for (
      let index = 0;
      index < points.length;
      index++
    ) {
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
  // 08. Performance curves — unchanged from r5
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
      4.25 * sway(f) +
      0.70 * greeting(f) -
      0.70 * secondaryGreeting(f)
    );
  }

  function bodyY(f: number): number {
    return (
      -2.8 * breath(f) +
      1.25 * anticipation(f) -
      0.80 * effort(f)
    );
  }

  function bodyRotation(f: number): number {
    return (
      0.85 * sway(f) +
      0.15 * greeting(f) -
      0.15 * secondaryGreeting(f)
    );
  }

  function bodyScaleY(f: number): number {
    return clamp(
      1 +
      0.055 * breath(f) -
      0.012 * anticipation(f) +
      0.012 * effort(f),

      0.936,
      1.064,
    );
  }

  function bodyScaleX(f: number): number {
    return (
      1 /
      Math.pow(bodyScaleY(f), 0.72)
    );
  }

  // ----------------------------------------------------------
  // 09. Delayed head motion — unchanged from r5
  // ----------------------------------------------------------

  const HEAD_DELAY = 11;

  function headX(f: number): number {
    return (
      -0.80 * sway(wrap(f - HEAD_DELAY)) +
      0.30 * wave(f, 2, -0.70)
    );
  }

  function headY(f: number): number {
    const delayed = wrap(f - HEAD_DELAY);

    const lag =
      2.10 *
      (breath(f) - breath(delayed));

    return (
      -32 +
      lag -
      0.75 * effort(delayed) +
      0.35 * anticipation(delayed)
    );
  }

  function headRotation(f: number): number {
    const delayed = wrap(f - 13);

    return (
      -0.65 * sway(delayed) -
      1.10 * greeting(delayed) +
      1.10 * secondaryGreeting(delayed) +
      0.20 * wave(f, 2, -0.4)
    );
  }

  function headScaleY(f: number): number {
    const delayed = wrap(f - HEAD_DELAY);

    return (
      Math.pow(
        bodyScaleY(delayed),
        -0.65,
      ) *
      (1 + 0.004 * breath(delayed))
    );
  }

  function headScaleX(f: number): number {
    const delayed = wrap(f - HEAD_DELAY);

    return (
      Math.pow(
        bodyScaleX(delayed),
        -0.65,
      ) *
      (1 - 0.003 * breath(delayed))
    );
  }

  // ----------------------------------------------------------
  // 10. Balanced flipper motion — unchanged from r5
  // ----------------------------------------------------------

  const MAX_OPEN = 18;
  const MIN_OPEN = 2.5;

  const MAX_OPEN_DIFFERENCE = 1.5;

  const SHOULDER_DELAY = 7;
  const TIP_DELAY = 10;

  function commonGesture(f: number): number {
    return (
      greeting(f) +
      secondaryGreeting(f)
    );
  }

  function openingPair(f: number): {
    left: number;
    right: number;
  } {
    const t = wrap(f - SHOULDER_DELAY);

    const gesture = commonGesture(t);

    const shared =
      5.0 +
      11.2 * gesture +
      0.90 * breath(t) -
      0.80 * anticipation(t);

    const residual =
      1 - 0.85 * gesture;

    const differential = clamp(
      (
        0.48 * wave(t, 1, -0.35) +
        0.22 * sway(t)
      ) * residual,

      -MAX_OPEN_DIFFERENCE / 2,
      MAX_OPEN_DIFFERENCE / 2,
    );

    const center = clamp(
      shared,

      MIN_OPEN + Math.abs(differential),
      MAX_OPEN - Math.abs(differential),
    );

    return {
      left: center - differential,
      right: center + differential,
    };
  }

  function sharedDistalPose(f: number): {
    bend: number;
    spread: number;
  } {
    const t = wrap(
      f -
      SHOULDER_DELAY -
      TIP_DELAY,
    );

    const gesture = commonGesture(t);

    const followThrough =
      0.75 * wave(t, 2, 0.15);

    const bend = clamp(
      followThrough +
      3.35 * gesture -
      0.38 * anticipation(t),

      -1.2,
      4.5,
    );

    const spread =
      0.22 * wave(t, 2, 0.15) +
      0.52 * gesture;

    return {
      bend,
      spread,
    };
  }

  function wingPose(
    f: number,
    side: number,
  ): WingPose {
    const opening = openingPair(f);

    const angle =
      side === 1
        ? opening.right
        : opening.left;

    const distal = sharedDistalPose(f);

    return {
      sweep: -side * angle,
      bend: distal.bend,
      spread: distal.spread,
    };
  }

  // ----------------------------------------------------------
  // 11. Facial performance — unchanged from r5
  // ----------------------------------------------------------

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

  function chirp(f: number): number {
    return (
      pulse(f, 43, 49, 52, 61) +
      0.65 * pulse(f, 101, 107, 110, 120) +
      0.78 * pulse(f, 174, 180, 184, 195) +
      0.45 * pulse(f, 234, 239, 242, 250)
    );
  }

  // ----------------------------------------------------------
  // 12. Group hierarchy
  //
  // r6 adds an inset clipping source for the face group.
  // All existing animation target IDs remain unchanged.
  // ----------------------------------------------------------

  const PIVOT_Y = 72;
  const FOOT_Y = 77;

  const SHOULDER_X = 36;
  const SHOULDER_Y = 3;

  const HEAD_CX = 0;
  const HEAD_CY = -9;

  const HEAD_RX = 57;
  const HEAD_RY = 53;

  const FACE_CLIP_RX = 53;
  const FACE_CLIP_RY = 49;

  const FACE_CLIP_ID =
    id("face-inset-clip");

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

  group(
    "plumage",
    "body",
    0,
    -PIVOT_Y,
  );

  group("tail", "plumage", 2, 51);
  group("torso", "plumage", 0, 12);

  for (const [suffix, side] of SIDES) {
    group(
      `shoulder-${suffix}`,
      "plumage",
      side * SHOULDER_X,
      SHOULDER_Y,

      {
        rotation: wingPose(0, side).sweep,
      },
    );

    group(
      `ankle-${suffix}`,
      "plumage",
      side * 27,
      63,
    );
  }

  group(
    "head",
    "plumage",
    headX(0),
    headY(0),

    {
      rotation: headRotation(0),
      scaleX: headScaleX(0),
      scaleY: headScaleY(0),
    },
  );

  // All facial descendants inherit the same clipping boundary.
  //
  // Both the clip source and face share the head coordinate
  // system, preventing drift during head motion.
  group(
    "face",
    "head",
    0,
    0,

    {
      clipBy: FACE_CLIP_ID,
    },
  );

  group("expression", "face");

  for (const [suffix, side] of SIDES) {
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

      {
        opacity: 0,
      },
    );
  }

  group("beak", "expression", 0, 19);
  group("beak-lower", "beak", 0, 0);
  group("beak-upper", "beak", 0, 0);

  // ----------------------------------------------------------
  // 13. Ground shadow
  // ----------------------------------------------------------

  oval(
    "shadow-outer",
    "shadow",
    0, 0,
    165, 24,
    C.shadow,

    {
      opacity: 0.060,
    },
  );

  oval(
    "shadow-middle",
    "shadow",
    0, -1,
    142, 18,
    C.shadow,

    {
      opacity: 0.090,
    },
  );

  oval(
    "shadow-inner",
    "shadow",
    0, -2,
    112, 12,
    C.shadow,

    {
      opacity: 0.13,
    },
  );

  for (const [suffix, side] of SIDES) {
    oval(
      `shadow-contact-${suffix}`,
      "shadow",
      side * 29, -3,
      45, 9,
      C.shadow,

      {
        opacity: 0.19,
      },
    );
  }

  // ----------------------------------------------------------
  // 14. Webbed feet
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

  for (const [suffix, side] of SIDES) {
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

      {
        stroke: silhouetteStroke(),
      },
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

      {
        opacity: 0.34,
      },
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

      {
        opacity: 0.43,
      },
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
      side * -7, -6,
      9, 2.8,
      C.ivory,

      {
        opacity: 0.40,
        rotation: side * -9,
      },
    );
  }

  // ----------------------------------------------------------
  // 15. Foot connectors
  // ----------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    path(
      `ankle-main-${suffix}`,
      `ankle-${suffix}`,

      mirror([
        c(-16, -17, -30, 7),
        c(7, -20, 10, 7),
        c(18, -5, 84, 7),
        c(15, 10, 137, 6),
        c(0, 15, 180, 7),
        c(-14, 9, -130, 5),
        c(-18, -4, -92, 6),
      ], side),

      linearGradient([
        [C.backBase, 0],
        [C.backDark, 0.65],
        [C.crownDeep, 1],
      ], -9, -20, 12, 16),
    );
  }

  // ----------------------------------------------------------
  // 16. Tail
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

    {
      stroke: silhouetteStroke(),
    },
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
  // 17. Flipper geometry
  //
  // Preserve the complete r5 flipper geometry.
  // Only the shared stroke token has been standardized.
  // ----------------------------------------------------------

  const wingOuter: Point[] = [
    c(-21, -11, -32, 9, 11),
    c(9, -9, 31, 11, 13),

    c(31, 12, 58, 13, 15),
    c(43, 36, 80, 13, 13),

    c(40, 55, 112, 8, 8),
    c(27, 66, 172, 7, 8),

    c(12, 54, -124, 10, 12),
    c(-2, 30, -114, 12, 11),

    c(-16, 9, -110, 10, 9),
  ];

  const wingShade: Point[] = [
    c(6, 10, 38, 6),
    c(26, 29, 62, 10),
    c(36, 51, 96, 9),
    c(27, 60, 170, 5),
    c(14, 49, -122, 9),
    c(3, 28, -114, 10),
    c(-5, 12, -75, 4),
  ];

  const wingHighlight: Point[] = [
    c(7, -1, 18, 4),
    c(22, 12, 47, 7),
    c(33, 30, 66, 8),
    c(34, 39, 137, 4),
    c(28, 30, -116, 5),
    c(17, 15, -134, 6),
    c(6, 4, -100, 3),
  ];

  const wingTipPatch: Point[] = [
    c(26, 43, 42, 4),
    c(37, 51, 83, 5),
    c(30, 60, 150, 3),
    c(24, 58, -148, 4),
    c(19, 50, -112, 4),
    c(20, 44, -13, 3),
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
      ], -side * 19, -11, side * 40, 66),

      {
        stroke: silhouetteStroke(),
      },
    );

    layer(
      "trailing-shade",
      wingShade,

      linearGradient([
        [C.wingBase, 0],
        [C.wingDark, 0.55],
        [C.wingTip, 1],
      ], 0, 6, side * 36, 64),

      {
        opacity: 0.70,
      },
    );

    layer(
      "leading-light",
      wingHighlight,

      linearGradient([
        [C.featherLight, 0],
        [C.wingLight, 0.66],
        [C.wingMid, 1],
      ], side * 6, 0, side * 34, 40),

      {
        opacity: 0.48,
      },
    );

    layer(
      "tip-volume",
      wingTipPatch,

      mix(C.wingDark, C.wingTip, 0.5),

      {
        opacity: 0.31,
      },
    );

    const featherLines: Point[][] = [
      [
        c(17, 30, 63, 0, 5),
        c(25, 44, 72, 5, 0),
      ],

      [
        c(13, 37, 66, 0, 4),
        c(20, 49, 68, 4, 0),
      ],
    ];

    for (
      let i = 0;
      i < featherLines.length;
      i++
    ) {
      const name =
        `flipper-${suffix}-feather-${i}`;

      const reflected =
        mirror(featherLines[i], side);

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
  // 18. Pear-shaped torso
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

    {
      stroke: silhouetteStroke(),
    },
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

    {
      opacity: 0.63,
    },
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

    {
      opacity: 0.42,
    },
  );

  // ----------------------------------------------------------
  // 19. Ivory belly
  //
  // Keep the successful r5 belly silhouette and lighting.
  // The dark head border will separate it from the facial mask.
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

    {
      opacity: 0.72,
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

    {
      opacity: 0.40,
    },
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

    {
      opacity: 0.22,
    },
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
  // 20. Neck integration
  // ----------------------------------------------------------

  path(
    "neck-contact",
    "plumage",

    [
      c(-43, -19, -10, 12),
      c(0, -25, 0, 17),
      c(43, -19, 21, 12),
      c(40, -4, 145, 9),
      c(0, 12, 180, 19),
      c(-40, -4, -145, 9),
    ],

    C.crownDeep,

    {
      opacity: 0.19,
    },
  );

  // ----------------------------------------------------------
  // 21. Rounded head silhouette
  //
  // Preserve exact r5 head proportions:
  //
  // Center: (0, -9)
  // Horizontal radius: 57
  // Vertical radius: 53
  //
  // Head bounds:
  //   x = [-57, 57]
  //   y = [-62, 44]
  //
  // r6 separates the head into:
  //   1. Filled base.
  //   2. Invisible inset clipping geometry.
  //   3. Interior lighting.
  //   4. Facial components.
  //   5. Foreground closed silhouette stroke.
  //
  // This prevents light-colored facial components from
  // overwriting or interrupting the exterior head border.
  // ----------------------------------------------------------

  const headContour = cubicEllipse(
    HEAD_CX,
    HEAD_CY,
    HEAD_RX,
    HEAD_RY,
    16,
  );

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
    clonePoints(headContour),
    headFill,
  );

  /**
   * Inset face clipping geometry.
   *
   * Horizontal radius: 53 rather than 57.
   * Vertical radius: 49 rather than 53.
   *
   * This provides a four-unit nominal inset from the head
   * silhouette on each principal axis.
   *
   * The silhouette stroke is 3.6 units wide, extending
   * approximately 1.8 units inward.
   *
   * Therefore the face remains separated from the inner
   * edge of the stroke by a dark plumage margin.
   *
   * All head and face transforms affect both paths together.
   */
  const faceInsetContour = cubicEllipse(
    HEAD_CX,
    HEAD_CY,
    FACE_CLIP_RX,
    FACE_CLIP_RY,
    16,
  );

  clipSource(
    "face-inset-clip",
    "head",
    faceInsetContour,
  );

  // ----------------------------------------------------------
  // 22. Crown lighting
  //
  // All crown lighting is constrained to the inset head
  // boundary, rather than the complete exterior head path.
  //
  // This prevents pale highlights from touching the stroke.
  // ----------------------------------------------------------

  path(
    "crown-light-band",
    "head",

    [
      c(-43, -31, -65, 7),
      c(-29, -47, -35, 8),
      c(-9, -55, -8, 8),
      c(8, -53, 22, 6),
      c(13, -48, 90, 3),
      c(5, -44, 168, 5),
      c(-15, -43, 158, 8),
      c(-31, -33, 132, 7),
      c(-41, -27, -155, 3),
    ],

    linearGradient([
      [C.featherLight, 0],
      [C.crownLight, 0.55],
      [C.crownMid, 1],
    ], -29, -55, 12, -28),

    {
      opacity: 0.38,
      clipBy: FACE_CLIP_ID,
    },
  );

  path(
    "crown-small-glint",
    "head",

    [
      c(-29, -42, -40, 4),
      c(-17, -49, -18, 5),
      c(-8, -50, 10, 4),
      c(-7, -46, 135, 3),
      c(-20, -43, 160, 5),
      c(-28, -38, 177, 3),
    ],

    C.reflectedLight,

    {
      opacity: 0.27,
      clipBy: FACE_CLIP_ID,
    },
  );

  path(
    "head-right-ambient",
    "head",

    [
      c(35, -42, 49, 7),
      c(49, -19, 80, 10),
      c(51, 8, 111, 11),
      c(37, 28, 146, 9),
      c(26, 31, -92, 4),
      c(40, 4, -96, 10),
      c(39, -22, -112, 9),
    ],

    C.crownDeep,

    {
      opacity: 0.38,
      clipBy: FACE_CLIP_ID,
    },
  );

  for (const [suffix, side] of SIDES) {
    path(
      `head-lower-feathers-${suffix}`,
      "head",

      mirror([
        c(35, 20, 75, 4),
        c(37, 27, 105, 4),
        c(30, 34, 155, 5),
        c(20, 37, 180, 4),
        c(25, 30, -42, 5),
        c(31, 23, -45, 4),
      ], side),

      mix(
        C.crownBase,
        C.backBase,
        0.50,
      ),

      {
        opacity: 0.48,
        clipBy: FACE_CLIP_ID,
      },
    );
  }

  // ----------------------------------------------------------
  // 23. Dark lateral plumage
  //
  // The r5 auricular cream/gold ovals are intentionally
  // removed rather than repositioned again.
  //
  // Warm accents are retained only in the beak, cheeks
  // and feet, where their anatomical purpose is clear.
  //
  // These lateral feather patches use the existing dark
  // plumage palette and remain well inside the head.
  // ----------------------------------------------------------

  const lateralFeather: Point[] = [
    c(40, -19, -18, 4, 4),
    c(47, -10, 70, 5, 5),
    c(47, 4, 105, 5, 5),
    c(41, 17, 139, 4, 4),
    c(35, 20, -160, 3, 3),
    c(39, 7, -89, 5, 5),
    c(38, -7, -98, 5, 4),
  ];

  for (const [suffix, side] of SIDES) {
    path(
      `lateral-feather-${suffix}`,
      "head",
      mirror(lateralFeather, side),

      linearGradient([
        [C.crownBase, 0],
        [C.crownDark, 0.60],
        [C.crownDeep, 1],
      ], side * 36, -20, side * 48, 20),

      {
        opacity: 0.42,
        clipBy: FACE_CLIP_ID,
      },
    );
  }

  // ----------------------------------------------------------
  // 24. Inset heart-shaped facial mask
  //
  // r5 used an additional expanded rim:
  //   x *= 1.025
  //   y = y * 1.025 + 0.65
  //
  // That expanded rim is removed entirely.
  //
  // r6 retains the heart-shaped expression but reduces
  // the complete contour to 94%, including its handles.
  //
  // The original lower anchor at y=39 becomes y=36.66.
  // This leaves more dark plumage beneath the white mask.
  //
  // The face group's independent clipping boundary supplies
  // an additional guarantee against pale edge overflow.
  // ----------------------------------------------------------

  const FACE_MASK_SCALE = 0.94;

  const originalFaceMask: Point[] = [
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

  const faceMask = scaleContour(
    originalFaceMask,
    FACE_MASK_SCALE,
  );

  // A single coherent facial fill.
  // No expanded cream rim or additional pale outer border.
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

  // Internal facial shading must not extend beyond the
  // white mask itself.
  path(
    "face-lower-volume",
    "face",

    scaleContour([
      c(-39, 17, 38, 6),
      c(-19, 27, 10, 10),
      c(0, 30, 0, 10),
      c(23, 26, -15, 9),
      c(39, 15, -46, 6),
      c(34, 26, 138, 6),
      c(15, 35, 163, 9),
      c(0, 37, 180, 8),
      c(-24, 32, -156, 11),
    ], FACE_MASK_SCALE),

    C.ivoryShadow,

    {
      opacity: 0.20,
      clipBy: id("face-mask-main"),
    },
  );

  for (const [suffix, side] of SIDES) {
    path(
      `face-lobe-light-${suffix}`,
      "face",

      scaleContour(
        mirror([
          c(8, -17, -43, 4),
          c(20, -25, -5, 7),
          c(31, -21, 49, 5),
          c(27, -14, 145, 5),
          c(15, -11, 161, 6),
        ], side),

        FACE_MASK_SCALE,
      ),

      C.specular,

      {
        opacity: 0.64,
        clipBy: id("face-mask-main"),
      },
    );
  }

  // ----------------------------------------------------------
  // 25. Cheeks and eyebrows
  //
  // Preserve r5 facial expression geometry.
  //
  // Cheek layers are clipped to the face mask to prevent
  // pale blush highlights from becoming lateral bands.
  // ----------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    oval(
      `cheek-soft-${suffix}`,
      "expression",
      side * 32, 18,
      21, 12,
      C.cheekLight,

      {
        opacity: 0.67,
        rotation: side * -10,
        clipBy: id("face-mask-main"),
      },
    );

    oval(
      `cheek-core-${suffix}`,
      "expression",
      side * 32, 18,
      15.5, 7.7,

      radialGradient([
        [C.cheekDeep, 0],
        [C.cheek, 0.55],
        [C.cheekLight, 1],
      ], 0, 0, 8),

      {
        opacity: 0.70,
        rotation: side * -10,
        clipBy: id("face-mask-main"),
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `cheek-freckle-${suffix}-${i}`,
        "expression",

        side * 32 +
        (i - 1) * 3.6,

        17.2 +
        (i === 1 ? -0.65 : 0.2),

        1.45, 2.2,

        mix(
          C.cheekDeep,
          C.beakSeam,
          0.12,
        ),

        {
          opacity: 0.38,
          rotation: -19,
          clipBy: id("face-mask-main"),
        },
      );
    }

    oval(
      `cheek-glint-${suffix}`,
      "expression",
      side * 32 - 2, 15.8,
      5.2, 1.7,
      C.specular,

      {
        opacity: 0.24,
        clipBy: id("face-mask-main"),
      },
    );

    line(
      `brow-line-${suffix}`,
      `brow-${suffix}`,

      mirror([
        c(-6, 0.8, -30, 0, 3),
        c(0, -1.2, 0, 3.3),
        c(6, 0.6, 28, 3, 0),
      ], side),

      mix(
        C.crownBase,
        C.ivoryShadow,
        0.25,
      ),

      2.0,
      0.88,
    );
  }

  // ----------------------------------------------------------
  // 26. Eyes
  //
  // Preserve r5 glossy eye construction and gaze groups.
  // All eye descendants remain inside the clipped face group.
  // ----------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    const parent = `eye-${suffix}`;
    const pupil = `pupil-${suffix}`;

    oval(
      `eye-socket-${suffix}`,
      "expression",
      side * 22, 2.8,
      20.0, 26.8,
      C.eyeRim,

      {
        opacity: 0.22,
      },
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

      {
        opacity: 0.88,
      },
    );

    oval(
      `eye-specular-pin-${suffix}`,
      pupil,
      -0.3, -7.2,
      1.45, 1.55,
      C.specular,

      {
        opacity: 0.72,
      },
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
  // 27. Beak contact and smile
  //
  // Retain r5 beak shapes, coloration and articulation.
  // ----------------------------------------------------------

  oval(
    "beak-contact-shadow",
    "expression",
    0, 23,
    28, 15,
    C.beakSeam,

    {
      opacity: 0.12,
    },
  );

  for (const [suffix, side] of SIDES) {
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

    {
      opacity: 0.90,
    },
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

    {
      stroke: detailStroke(W.secondary),
    },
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

    {
      stroke: detailStroke(W.secondary),
    },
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

    {
      opacity: 0.76,
    },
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
  // 28. Final foreground head outline
  //
  // Critical r6 correction.
  //
  // r5 used an open crown arc drawn before the face.
  // r6 uses the entire closed head contour, drawn after
  // all head lighting, facial fills and facial details.
  //
  // A closed stroke is intentional here: it provides
  // a clear boundary between the white facial mask and
  // the ivory belly, including the lower cheek and neck.
  //
  // No fill.
  // No clipping.
  // No opacity modulation.
  // No independent transform or animation.
  //
  // The head's parent transform automatically carries
  // this outline through breathing and follow-through.
  //
  // The stroke uses exactly the same token as the torso
  // and both flippers.
  // ----------------------------------------------------------

  silhouetteContour(
    "head-crown-outline",
    "head",
    headContour,
  );

  // ----------------------------------------------------------
  // 29. Body breathing and weight transfer
  //
  // All numerical parameters and sample intervals are
  // retained from r5.
  // ----------------------------------------------------------

  sample(
    "balance",
    "x",
    bodyX,
    2,
  );

  sample(
    "balance",
    "y",
    f => PIVOT_Y + bodyY(f),
    2,
  );

  sample(
    "balance",
    "rotation",
    bodyRotation,
    2,
  );

  sample(
    "body",
    "scaleY",
    bodyScaleY,
    2,
  );

  sample(
    "body",
    "scaleX",
    bodyScaleX,
    2,
  );

  // ----------------------------------------------------------
  // 30. Grounded feet and ankle compensation
  // ----------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    const parent = `foot-${suffix}`;

    function load(f: number): number {
      return (
        0.5 +
        0.5 *
        clamp(
          side * sway(f),
          -1,
          1,
        )
      );
    }

    function footScaleY(f: number): number {
      return (
        1 -
        0.038 * load(f) -
        0.009 *
        (1 - breath(f)) / 2
      );
    }

    sample(
      parent,
      "scaleX",
      f => 1 + 0.032 * load(f),
    );

    sample(
      parent,
      "scaleY",
      footScaleY,
    );

    sample(
      parent,
      "y",

      f => (
        FOOT_Y +
        16 *
        (1 - footScaleY(f))
      ),
    );

    sample(
      `ankle-${suffix}`,
      "scaleY",

      f => (
        1 +
        0.045 * (1 - load(f)) +
        0.035 * breath(f)
      ),

      2,
    );

    sample(
      `ankle-${suffix}`,
      "x",

      f => (
        side * 27 -
        0.50 * bodyX(f)
      ),

      2,
    );

    sample(
      `ankle-${suffix}`,
      "y",

      f => (
        63 -
        0.75 * bodyY(f)
      ),

      2,
    );

    sample(
      `shadow-contact-${suffix}`,
      "opacity",

      f => (
        0.14 +
        0.10 * load(f)
      ),
    );
  }

  // ----------------------------------------------------------
  // 31. Head and tail follow-through
  // ----------------------------------------------------------

  sample(
    "head",
    "rotation",
    headRotation,
    2,
  );

  sample(
    "head",
    "x",
    headX,
    2,
  );

  sample(
    "head",
    "y",
    headY,
    2,
  );

  sample(
    "head",
    "scaleY",
    headScaleY,
    2,
  );

  sample(
    "head",
    "scaleX",
    headScaleX,
    2,
  );

  sample(
    "tail",
    "rotation",

    f => (
      -2.6 * sway(wrap(f - 18)) +
      1.10 * wave(f, 2, -0.8)
    ),
  );

  sample(
    "tail",
    "scaleY",

    f => (
      1 +
      0.028 * breath(wrap(f - 15))
    ),
  );

  // ----------------------------------------------------------
  // 32. Shared shoulder and distal follow-through
  // ----------------------------------------------------------

  function shoulderY(f: number): number {
    const delayed = wrap(f - SHOULDER_DELAY);

    return (
      SHOULDER_Y +
      1.35 *
      (
        breath(f) -
        breath(delayed)
      )
    );
  }

  function shoulderScaleX(f: number): number {
    const distal = sharedDistalPose(f);

    return (
      1 -
      0.012 *
      Math.abs(distal.bend) / 4.5
    );
  }

  function shoulderScaleY(f: number): number {
    const distal = sharedDistalPose(f);

    return (
      1 +
      0.016 *
      Math.abs(distal.bend) / 4.5
    );
  }

  for (const wing of deformableWings) {
    const {
      suffix,
      side,
      layers,
    } = wing;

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
      "y",
      shoulderY,
      2,
    );

    sample(
      `shoulder-${suffix}`,
      "scaleX",
      shoulderScaleX,
      2,
    );

    sample(
      `shoulder-${suffix}`,
      "scaleY",
      shoulderScaleY,
      2,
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
  // 33. Unified blink performance
  //
  // Retain r5 blink timings exactly.
  //
  // All geometry and opacity channels use the same
  // continuous closure amount and one-frame sampling.
  // ----------------------------------------------------------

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
      const local =
        f -
        blink.start -
        delay;

      const closeEnd =
        blink.close;

      const holdEnd =
        closeEnd +
        blink.hold;

      const openEnd =
        holdEnd +
        blink.open;

      let a = 0;

      if (
        local >= 0 &&
        local < closeEnd
      ) {
        const t = local / closeEnd;

        a = smooth(
          Math.pow(t, 1.25),
        );
      } else if (
        local >= closeEnd &&
        local <= holdEnd
      ) {
        a = 1;
      } else if (
        local > holdEnd &&
        local < openEnd
      ) {
        const t =
          (local - holdEnd) /
          blink.open;

        a = 1 - smooth(
          1 -
          Math.pow(1 - t, 1.70),
        );
      }

      amount = Math.max(
        amount,
        a * blink.depth,
      );
    }

    return clamp(amount, 0, 1);
  }

  type BlinkPose = {
    amount: number;
    scaleX: number;
    scaleY: number;
    centerY: number;
    eyeOpacity: number;
    lidOpacity: number;
    socketOpacity: number;
  };

  function blinkPose(
    f: number,
    delay: number,
  ): BlinkPose {
    const amount =
      blinkAmount(f, delay);

    const aperture =
      1 - amount;

    const lidBlend = smooth(
      (amount - 0.82) / 0.18,
    );

    return {
      amount,

      scaleX:
        1 +
        0.035 * amount,

      scaleY:
        0.045 +
        0.955 * aperture,

      centerY:
        2.5 +
        0.70 * amount,

      eyeOpacity:
        1 - lidBlend,

      lidOpacity:
        lidBlend,

      socketOpacity:
        0.22 *
        aperture *
        (1 - lidBlend),
    };
  }

  for (const [suffix, side] of SIDES) {
    const delay =
      side === 1 ? 1 : 0;

    const poseAt = (f: number): BlinkPose =>
      blinkPose(f, delay);

    sample(
      `eye-${suffix}`,
      "scaleY",
      f => poseAt(f).scaleY,
      1,
    );

    sample(
      `eye-${suffix}`,
      "scaleX",
      f => poseAt(f).scaleX,
      1,
    );

    sample(
      `eye-${suffix}`,
      "y",
      f => poseAt(f).centerY,
      1,
    );

    sample(
      `eye-${suffix}`,
      "opacity",
      f => poseAt(f).eyeOpacity,
      1,
    );

    sample(
      `closed-eye-${suffix}`,
      "opacity",
      f => poseAt(f).lidOpacity,
      1,
    );

    sample(
      `closed-eye-${suffix}`,
      "y",
      f => poseAt(f).centerY,
      1,
    );

    sample(
      `eye-socket-${suffix}`,
      "opacity",
      f => poseAt(f).socketOpacity,
      1,
    );

    sample(
      `pupil-${suffix}`,
      "x",
      gazeX,
      2,
    );

    sample(
      `pupil-${suffix}`,
      "y",
      gazeY,
      2,
    );

    sample(
      `brow-${suffix}`,
      "y",

      f => (
        -14 -
        1.40 * effort(wrap(f + 4)) +
        0.70 * anticipation(f) +
        0.45 * poseAt(f).amount
      ),

      2,
    );

    sample(
      `brow-${suffix}`,
      "rotation",

      f => (
        side * (
          -2.6 * effort(wrap(f + 4)) +
          1.9 * anticipation(f)
        )
      ),

      2,
    );
  }

  // ----------------------------------------------------------
  // 34. Beak and cheek expression
  // ----------------------------------------------------------

  sample(
    "expression",
    "y",

    f => (
      -0.50 * effort(f) +
      0.20 *
      breath(wrap(f - HEAD_DELAY))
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

    f => (
      -0.48 * chirp(f)
    ),

    2,
  );

  sample(
    "beak-lower",
    "y",

    f => (
      1.95 * chirp(f)
    ),

    2,
  );

  sample(
    "beak-lower",
    "scaleY",

    f => (
      1 +
      0.035 * chirp(f)
    ),

    2,
  );

  sample(
    "mouth-interior",
    "scaleY",

    f => (
      1 +
      0.30 * chirp(f)
    ),

    2,
  );

  for (const [suffix] of SIDES) {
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
  // 35. Ground shadow response
  // ----------------------------------------------------------

  sample(
    "shadow-outer",
    "x",
    f => bodyX(f) * 0.14,
  );

  sample(
    "shadow-middle",
    "x",
    f => bodyX(f) * 0.10,
  );

  sample(
    "shadow-outer",
    "scaleX",

    f => (
      1 +
      0.020 * Math.abs(sway(f)) -
      0.020 * breath(f)
    ),
  );

  sample(
    "shadow-middle",
    "scaleX",

    f => (
      1 +
      0.016 * Math.abs(sway(f)) -
      0.014 * breath(f)
    ),
  );

  sample(
    "shadow-inner",
    "opacity",

    f => (
      0.13 -
      0.012 * breath(f) +
      0.008 * anticipation(f)
    ),
  );

  // ----------------------------------------------------------
  // 36. Synchronize initial pose
  //
  // Path vertices use the same frame-zero deformation
  // as their animation tracks.
  //
  // The head clipping paths and final outline remain
  // static in head-local coordinates, so they require
  // no separate animation.
  // ----------------------------------------------------------

  const nodes = new Map<
    string,
    Group | ShapeSpec
  >();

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
    if (track.target.includes("#p")) {
      continue;
    }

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
  // 37. Register seamless idle animation
  //
  // Every sampled track explicitly returns to its
  // frame-zero value at the final frame.
  // ----------------------------------------------------------

  animations.push({
    name: "idle",
    fps: FPS,
    duration,
    loop: "loop",
    tracks,
  });
}
