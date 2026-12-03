// rive-mcp by ODU33104.
// Original vector character: bee.
//
// Revision 5
//
// Changes:
// - Thicker, organic limbs with continuous cubic silhouettes.
// - Broader limb roots embedded into the abdomen.
// - Rounded distal tips without separate spherical joints.
// - Clipped contact shadows on the abdomen.
// - Soft surface highlights instead of thin metallic-looking stripes.
//
// Preserved from revision 4:
// - Head and abdomen geometry.
// - Character-specific palette.
// - Four wing silhouettes and wing animation.
// - Hover trajectory and body squash/stretch.
// - Antenna geometry and delayed motion.
// - Happy, curious, blinking and relaxed facial expressions.
// - Expression timing at frames 18, 72, 144 and 216.
//
// Runtime rendering and repository type checking are not yet verified.
// Visual occupancy is evaluated perceptually.
// Default duration: 288 frames at 60fps.
// speed is constrained to maintain 240–300 output frames.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Keyframe = TrackSpec["keyframes"][number];

type Pose = {
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
};

type Vec = {
  x: number;
  y: number;
};

type WingPose = {
  rotation: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
};

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

const SIDES = [
  ["L", -1],
  ["R", 1],
] as const;

// -----------------------------------------------------------------------------
// Geometry and color helpers
// -----------------------------------------------------------------------------

function clamp(
  n: number,
  min: number,
  max: number
): number {
  return Math.max(min, Math.min(max, n));
}

function round(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function lerp(
  a: number,
  b: number,
  t: number
): number {
  return a + (b - a) * t;
}

function mix(
  a: string,
  b: string,
  t: number
): string {
  const parse = (color: string): number[] =>
    [1, 3, 5].map((i) =>
      parseInt(color.slice(i, i + 2), 16)
    );

  const aa = parse(a);
  const bb = parse(b);
  const k = clamp(t, 0, 1);

  return (
    "#" +
    aa
      .map((v, i) =>
        Math.round(lerp(v, bb[i], k))
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  );
}

// Continuous-tangent cubic vertex.

function c(
  x: number,
  y: number,
  rotation: number,
  inDistance: number,
  outDistance = inDistance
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

// Intentional sharp corners only.

function p(x: number, y: number): Point {
  return { x, y };
}

function mirrorX(
  points: Point[],
  side: number
): Point[] {
  return points.map((v) => {
    const result: Point = {
      ...v,
      x: v.x * side,
    };

    if (v.cubic) {
      result.cubic = {
        ...v.cubic,
        rotation:
          side === 1
            ? v.cubic.rotation
            : 180 - v.cubic.rotation,
      };

      if (v.cubic.inRotation !== undefined) {
        result.cubic.inRotation =
          side === 1
            ? v.cubic.inRotation
            : 180 - v.cubic.inRotation;
      }
    }

    return result;
  });
}

function gradient(
  light: string,
  middle: string,
  dark: string,
  w: number,
  h: number
): Gradient {
  return {
    type: "linear",
    start: {
      x: -w * 0.34,
      y: -h * 0.46,
    },
    end: {
      x: w * 0.31,
      y: h * 0.48,
    },
    stops: [
      { color: light, position: 0 },
      { color: middle, position: 0.43 },
      { color: dark, position: 1 },
    ],
  };
}

function softGradient(
  color: string,
  transparent: string,
  radius: number
): Gradient {
  return {
    type: "radial",
    start: { x: 0, y: 0 },
    end: { x: radius, y: 0 },
    stops: [
      { color, position: 0 },
      { color: transparent, position: 1 },
    ],
  };
}

function smootherstep(t: number): number {
  const v = clamp(t, 0, 1);

  return (
    v * v * v *
    (v * (v * 6 - 15) + 10)
  );
}

function rotate(v: Vec, degrees: number): Vec {
  const angle = degrees * DEG;
  const cs = Math.cos(angle);
  const sn = Math.sin(angle);

  return {
    x: v.x * cs - v.y * sn,
    y: v.x * sn + v.y * cs,
  };
}

// Conservative cubic control-point hull.

function controlHull(points: Point[]): Vec[] {
  const result: Vec[] = [];

  for (const point of points) {
    result.push({
      x: point.x,
      y: point.y,
    });

    const cubic = point.cubic;

    if (!cubic) continue;

    const outDistance =
      cubic.outDistance ??
      cubic.distance ??
      0;

    const inDistance =
      cubic.inDistance ??
      cubic.distance ??
      0;

    const outAngle =
      cubic.rotation * DEG;

    const inAngle =
      cubic.inRotation !== undefined
        ? cubic.inRotation * DEG
        : outAngle + Math.PI;

    result.push({
      x:
        point.x +
        Math.cos(outAngle) * outDistance,
      y:
        point.y +
        Math.sin(outAngle) * outDistance,
    });

    result.push({
      x:
        point.x +
        Math.cos(inAngle) * inDistance,
      y:
        point.y +
        Math.sin(inAngle) * inDistance,
    });
  }

  return result;
}

// -----------------------------------------------------------------------------
// Character builder
// -----------------------------------------------------------------------------

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  // Preserve the established character-specific palette.
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);

  const tracks: TrackSpec[] = [];

  // ---------------------------------------------------------------------------
  // Art direction
  // ---------------------------------------------------------------------------

  const ink =
    theme === "dark" ? "#292333" : "#382638";

  const honeyLight = "#FFF3AE";
  const honey = "#FFD05A";
  const honeyDeep = "#F3A32C";
  const honeyShade = "#CF7822";

  const faceLight = "#FFF6CE";
  const faceMid = "#FFE294";
  const faceShade = "#F4B449";

  const stripeLight = "#65504A";
  const stripeMid = "#49343B";
  const stripeDark = "#302633";

  const cream = "#FFF9E7";
  const blush = "#EE826D";
  const blushLight = "#FFC0A0";

  const wingLight =
    theme === "dark" ? "#F1FFFF" : "#FFFFFF";

  const wingMid =
    theme === "dark" ? "#C5E9F0" : "#D8F5FC";

  const wingShade =
    theme === "dark" ? "#78B2CF" : "#94CADD";

  const wingVein =
    theme === "dark" ? "#78A7BE" : "#91B9CC";

  const shadowColor =
    theme === "dark" ? "#03050E" : "#5B4352";

  // Established caramel limb palette.
  // Revision 5 uses broader gradients and surface highlights.

  const limbLight = "#D5A16D";
  const limbMid = "#AA744F";
  const limbDark = "#79503E";

  const jointLight = "#F2CB90";
  const limbGlint = "#F7D5A4";
  const limbCrease = "#80513C";

  const contactDark = "#35232D";
  const contactWarm = "#69412D";

  const WIDTH = {
    outline: 3.2,
    inner: 2.0,
    fine: 1.25,
    highlight: 2.4,
    antenna: 4.4,
  } as const;

  const stroke = (
    thickness: number = WIDTH.outline,
    color: string = ink
  ): Stroke => ({
    color,
    thickness,
    cap: "round",
    join: "round",
  });

  const outline = stroke();

  const id = (name: string): string =>
    `bee-${name}`;

  const parentId = (name: string): string =>
    name === "root" ? "root" : id(name);

  const g = (
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {}
  ): void => {
    groups.push({
      id: id(name),
      parent: parentId(parent),
      x,
      y,
      ...extra,
    });
  };

  const oval = (
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: { color },
      ...extra,
    });
  };

  const path = (
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x,
      y,
      points,
      closed: true,
      fill: { color },
      ...extra,
    });
  };

  const line = (
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string = ink,
    thickness: number = WIDTH.inner,
    extra: Partial<ShapeSpec> = {}
  ): void => {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x,
      y,
      points,
      closed: false,
      stroke: stroke(thickness, color),
      ...extra,
    });
  };

  const mask = (
    name: string,
    parent: string,
    points: Point[]
  ): void => {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points,
      closed: true,
    });
  };

  const contour = (
    name: string,
    parent: string,
    points: Point[],
    thickness: number = WIDTH.outline
  ): void => {
    shapes.push({
      id: id(name),
      parent: parentId(parent),
      type: "polygon",
      x: 0,
      y: 0,
      points,
      closed: true,
      stroke: stroke(thickness),
    });
  };

  // ---------------------------------------------------------------------------
  // Ground shadow — unchanged
  // ---------------------------------------------------------------------------

  g("shadow", "root", 0, 105);

  oval(
    "shadow-ambient", "shadow",
    0, 0, 156, 25,
    shadowColor,
    { opacity: 0.055 }
  );

  oval(
    "shadow-soft", "shadow",
    0, 0, 122, 17,
    shadowColor,
    { opacity: 0.095 }
  );

  oval(
    "shadow-core", "shadow",
    0, 1, 82, 9,
    shadowColor,
    { opacity: 0.14 }
  );

  // ---------------------------------------------------------------------------
  // Main rig
  // ---------------------------------------------------------------------------

  g("hover", "root", 0, -4);
  g("tilt", "hover", 0, 0);

  // ---------------------------------------------------------------------------
  // Wings — unchanged from revision 4
  // ---------------------------------------------------------------------------

  const hindOutline: Point[] = [
    p(0, 0),
    c(32, -6, 5, 13, 16),
    c(65, 11, 68, 17, 14),
    c(62, 35, 158, 12, 18),
    c(30, 29, -151, 15, 12),
  ];

  const foreOutline: Point[] = [
    p(0, 0),
    c(18, -34, -51, 16, 22),
    c(50, -64, -14, 20, 17),
    c(77, -52, 77, 14, 20),
    c(58, -18, 148, 20, 19),
    c(23, -3, 162, 13, 10),
  ];

  for (const [suffix, side] of SIDES) {
    const hind = `wing-hind-${suffix}`;

    g(hind, "tilt", side * 35, 7, {
      rotation: side * 4,
    });

    path(
      `hind-membrane-${suffix}`,
      hind,
      0, 0,
      mirrorX(hindOutline, side),
      wingMid,
      {
        fill: {
          gradient: gradient(
            wingLight,
            wingMid,
            wingShade,
            70, 46
          ),
        },
        stroke: outline,
        opacity: 0.94,
      }
    );

    path(
      `hind-rim-light-${suffix}`,
      hind,
      0, 0,
      mirrorX([
        p(8, 2),
        c(35, 0, 11, 9, 12),
        c(58, 12, 58, 10, 7),
        c(51, 13, -153, 8, 11),
        c(27, 7, -169, 10, 7),
      ], side),
      "#FFFFFF",
      { opacity: 0.53 }
    );

    line(
      `hind-vein-${suffix}`,
      hind,
      0, 0,
      mirrorX([
        c(5, 2, 18, 0, 12),
        c(32, 14, 24, 11, 10),
        c(56, 24, 13, 9, 0),
      ], side),
      wingVein,
      WIDTH.fine,
      { opacity: 0.74 }
    );
  }

  for (const [suffix, side] of SIDES) {
    const fore = `wing-fore-${suffix}`;

    g(fore, "tilt", side * 33, -5, {
      rotation: side * -5,
    });

    path(
      `fore-membrane-${suffix}`,
      fore,
      0, 0,
      mirrorX(foreOutline, side),
      wingMid,
      {
        fill: {
          gradient: gradient(
            wingLight,
            wingMid,
            wingShade,
            85, 78
          ),
        },
        stroke: outline,
      }
    );

    path(
      `fore-bottom-shade-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        p(4, -1),
        c(32, -7, -22, 13, 13),
        c(62, -25, -57, 16, 12),
        c(71, -41, -98, 8, 4),
        c(65, -36, 115, 5, 13),
        c(39, -17, 151, 13, 13),
      ], side),
      wingShade,
      { opacity: 0.46 }
    );

    path(
      `fore-light-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        c(18, -30, -56, 0, 13),
        c(46, -55, -20, 15, 12),
        c(65, -54, 40, 8, 8),
        c(56, -44, 156, 7, 11),
        c(31, -34, 141, 11, 8),
      ], side),
      "#FFFFFF",
      { opacity: 0.75 }
    );

    line(
      `fore-main-vein-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        c(5, -3, -42, 0, 12),
        c(33, -25, -32, 12, 12),
        c(62, -46, -46, 11, 0),
      ], side),
      wingVein,
      WIDTH.inner,
      { opacity: 0.78 }
    );

    line(
      `fore-vein-upper-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        c(30, -23, -82, 0, 10),
        c(36, -41, -60, 8, 8),
        c(45, -51, -48, 5, 0),
      ], side),
      wingVein,
      WIDTH.fine,
      { opacity: 0.62 }
    );

    line(
      `fore-vein-lower-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        c(38, -29, 7, 0, 8),
        c(51, -27, -4, 7, 7),
        c(63, -32, -31, 5, 0),
      ], side),
      wingVein,
      WIDTH.fine,
      { opacity: 0.62 }
    );

    line(
      `fore-specular-${suffix}`,
      fore,
      0, 0,
      mirrorX([
        c(29, -43, -45, 0, 7),
        c(42, -53, -28, 7, 0),
      ], side),
      "#FFFFFF",
      WIDTH.highlight,
      { opacity: 0.88 }
    );

    oval(
      `fore-small-glint-${suffix}`,
      fore,
      side * 53, -57,
      6.2, 3.2,
      "#FFFFFF",
      {
        rotation: side * 12,
        opacity: 0.83,
      }
    );
  }

  // ---------------------------------------------------------------------------
  // Body rig
  // ---------------------------------------------------------------------------

  g("body", "tilt", 0, 21);
  g("abdomen", "body", 0, 0);

  // ---------------------------------------------------------------------------
  // Stinger — unchanged
  // ---------------------------------------------------------------------------

  g("stinger", "abdomen", 0, 52);

  path(
    "stinger-shell",
    "stinger",
    0, 0,
    [
      c(-13, -5, -48, 4, 5),
      c(0, -13, 0, 7, 7),
      c(13, -5, 78, 5, 6),
      c(8, 11, 115, 5, 5),
      p(0, 26),
      c(-8, 11, -115, 5, 5),
    ],
    stripeDark,
    {
      fill: {
        gradient: gradient(
          stripeLight,
          stripeMid,
          stripeDark,
          26, 40
        ),
      },
      stroke: outline,
    }
  );

  line(
    "stinger-highlight",
    "stinger",
    0, 0,
    [
      c(-5, 2, 72, 0, 4),
      c(-2, 12, 69, 4, 0),
    ],
    "#A47A64",
    WIDTH.fine,
    { opacity: 0.66 }
  );

  // ---------------------------------------------------------------------------
  // Abdomen — unchanged geometry and paint
  // ---------------------------------------------------------------------------

  const abdomenPoints: Point[] = [
    c(0, -43, 0, 27, 27),
    c(49, -22, 53, 20, 21),
    c(54, 11, 98, 18, 17),
    c(36, 45, 137, 17, 15),
    c(0, 61, 180, 16, 16),
    c(-36, 45, -137, 15, 17),
    c(-54, 11, -98, 17, 18),
    c(-49, -22, -53, 21, 20),
  ];

  mask("abdomen-mask", "abdomen", abdomenPoints);

  path(
    "abdomen-base",
    "abdomen",
    0, 0,
    abdomenPoints,
    honey,
    {
      fill: {
        gradient: gradient(
          honeyLight,
          honey,
          honeyShade,
          110, 105
        ),
      },
    }
  );

  g("abdomen-paint", "abdomen", 0, 0, {
    clipBy: id("abdomen-mask"),
  });

  path(
    "stripe-upper",
    "abdomen-paint",
    0, 0,
    [
      c(-70, -23, 27, 0, 19),
      c(-34, -9, 13, 15, 15),
      c(0, -5, 0, 16, 16),
      c(35, -10, -15, 15, 15),
      c(70, -24, -28, 19, 0),
      p(70, 2),
      c(35, 15, 165, 16, 15),
      c(0, 20, 180, 16, 16),
      c(-35, 14, -165, 15, 16),
      p(-70, 1),
    ],
    stripeMid,
    {
      fill: {
        gradient: gradient(
          stripeLight,
          stripeMid,
          stripeDark,
          140, 48
        ),
      },
    }
  );

  path(
    "stripe-lower",
    "abdomen-paint",
    0, 0,
    [
      c(-65, 25, 30, 0, 18),
      c(-31, 39, 14, 15, 14),
      c(0, 43, 0, 15, 15),
      c(31, 39, -14, 14, 15),
      c(65, 25, -30, 18, 0),
      p(65, 48),
      c(30, 62, 165, 13, 12),
      c(0, 66, 180, 14, 14),
      c(-30, 62, -165, 12, 13),
      p(-65, 48),
    ],
    stripeMid,
    {
      fill: {
        gradient: gradient(
          stripeLight,
          stripeMid,
          stripeDark,
          130, 50
        ),
      },
    }
  );

  path(
    "abdomen-form-shadow",
    "abdomen-paint",
    0, 0,
    [
      c(29, -43, 15, 8, 16),
      c(57, -12, 77, 19, 24),
      c(59, 30, 115, 17, 19),
      c(26, 64, 158, 15, 16),
      c(-14, 67, -170, 14, 12),
      c(23, 44, -48, 16, 16),
      c(38, 11, -94, 17, 17),
      c(28, -24, -116, 13, 10),
    ],
    "#9C532C",
    { opacity: 0.17 }
  );

  oval(
    "abdomen-neck-shadow",
    "abdomen-paint",
    0, -13, 96, 22,
    "#603829",
    {
      opacity: 0.18,
      fill: {
        gradient: softGradient(
          "#B0603829",
          "#00603829",
          48
        ),
      },
    }
  );

  line(
    "stripe-upper-gloss",
    "abdomen-paint",
    0, 0,
    [
      c(-43, -8, 18, 0, 9),
      c(-22, -2, 8, 9, 10),
      c(1, -1, -2, 10, 0),
    ],
    "#B18A70",
    1.8,
    { opacity: 0.48 }
  );

  line(
    "stripe-lower-gloss",
    "abdomen-paint",
    0, 0,
    [
      c(-35, 40, 17, 0, 8),
      c(-17, 45, 6, 8, 9),
      c(3, 46, -2, 8, 0),
    ],
    "#A77F69",
    1.7,
    { opacity: 0.45 }
  );

  oval(
    "abdomen-glow",
    "abdomen-paint",
    -23, 28, 35, 15,
    cream,
    {
      rotation: 16,
      opacity: 0.42,
      fill: {
        gradient: softGradient(
          "#C0FFF8D4",
          "#00FFF8D4",
          17
        ),
      },
    }
  );

  line(
    "abdomen-rim-light",
    "abdomen-paint",
    0, 0,
    [
      c(-47, 8, 82, 0, 8),
      c(-42, 26, 62, 9, 8),
      c(-32, 39, 47, 8, 0),
    ],
    "#FFF0AD",
    WIDTH.highlight,
    { opacity: 0.43 }
  );

  // ===========================================================================
  // Revision 5: organic limb artwork
  //
  // All six limbs have a single continuous cubic silhouette.
  //
  // The primary changes are:
  // - Increase the narrowest part of each limb.
  // - Broaden the root without introducing spherical sockets.
  // - Reduce abrupt width changes near the distal tip.
  // - Use broad surface highlights rather than long thin strokes.
  // - Integrate the hand and foot into the main silhouette.
  //
  // The limb pivots remain within the abdomen.
  // ===========================================================================

  type LimbArtwork = {
    outline: Point[];
    shade: Point[];
    lightPatch: Point[];
    contact: Point[];

    width: number;
    height: number;

    contactRadius: number;

    tipX: number;
    tipY: number;
    tipW: number;
    tipH: number;
    tipRotation: number;

    front?: boolean;
  };

  // ---------------------------------------------------------------------------
  // Rear legs
  //
  // Revision 4 had a narrow shank and a separately readable bulbous foot.
  // Revision 5 increases the minimum width of the shank while preserving
  // approximately the same length and overall external footprint.
  //
  // The root extends behind the pivot into the abdomen.
  // The toe is formed by the final rounded cubic arcs.
  // ---------------------------------------------------------------------------

  const rearLegArt: LimbArtwork = {
    outline: [
      c(-9, -4, -59, 4.5, 4.5),
      c(-1, -10, -4, 5.2, 5.2),
      c(9, -5, 58, 5, 5.5),
      c(12, 7, 83, 5, 5),
      c(15, 17, 65, 4.5, 4.5),
      c(18, 25, 104, 4.5, 4.8),
      c(12, 31, 163, 4.8, 5.2),
      c(1, 31, -160, 5, 4.8),
      c(-6, 24, -91, 4.5, 4.5),
      c(-4, 14, -91, 4.5, 4.8),
      c(-5, 4, -109, 4.8, 4.2),
    ],

    shade: [
      c(4, -12, 22, 4, 5),
      c(13, -5, 66, 5, 6),
      c(17, 10, 74, 6, 5),
      c(21, 25, 112, 5.5, 5.5),
      c(12, 35, 167, 5, 6),
      c(-3, 34, -148, 6, 4.5),
      c(-7, 26, -44, 4, 4),
      c(3, 27, -7, 4, 4.5),
      c(9, 22, -92, 3.8, 5),
      c(7, 10, -99, 5, 5),
      c(4, 0, -112, 4.5, 4),
    ],

    // A broad, softly tapered patch.
    // No thin pipe-like highlight running down the center.

    lightPatch: [
      c(-6, -3, -61, 2.5, 3.2),
      c(-0.5, -7, 3, 3, 3.2),
      c(5, -3, 61, 3.2, 3.8),
      c(7, 6, 85, 4, 4),
      c(7, 15, 95, 4, 3),
      c(3.8, 21, 151, 2.6, 2.4),
      c(0, 17, -95, 3, 4),
      c(-1, 8, -100, 4, 4),
      c(-4, 1, -117, 3.2, 2.5),
    ],

    // Contact shadow follows the abdomen-facing side of the root.

    contact: [
      c(-13, -7, -48, 5, 6),
      c(-3, -13, 0, 6, 6),
      c(9, -7, 57, 5.5, 5),
      c(11, 5, 113, 5, 5.5),
      c(2, 13, 169, 5.5, 6),
      c(-11, 9, -126, 6, 5),
    ],

    width: 28,
    height: 42,

    contactRadius: 17,

    tipX: 4,
    tipY: 25,
    tipW: 13,
    tipH: 6.5,
    tipRotation: -12,
  };

  // ---------------------------------------------------------------------------
  // Middle legs
  //
  // The leg has a thick curved body and a softly rounded tip.
  // It no longer narrows abruptly immediately before the foot.
  // ---------------------------------------------------------------------------

  const middleLegArt: LimbArtwork = {
    outline: [
      c(-8, -5, -58, 4, 4.5),
      c(1, -9, 5, 4.8, 5),
      c(12, -4, 36, 5, 5),
      c(19, 5, 66, 4.8, 5),
      c(23, 16, 79, 4.5, 4.5),
      c(21, 23, 135, 4.5, 4.8),
      c(13, 27, 179, 4.8, 4.8),
      c(4, 23, -123, 4.5, 4.5),
      c(3, 14, -88, 4, 3.8),
      c(0, 7, -139, 3.8, 4.5),
      c(-8, 3, -126, 4.5, 4),
    ],

    shade: [
      c(4, -11, 22, 4, 5),
      c(17, -3, 43, 5, 6),
      c(25, 10, 74, 5, 5),
      c(27, 23, 126, 5, 5),
      c(15, 31, 177, 5, 6),
      c(2, 27, -135, 5, 4),
      c(0, 20, -40, 3.5, 4),
      c(9, 23, 4, 4.5, 4.5),
      c(15, 17, -86, 4, 4),
      c(12, 8, -126, 4.5, 5),
      c(1, 0, -151, 4.5, 4),
    ],

    lightPatch: [
      c(-5.5, -4, -40, 2.5, 3.2),
      c(2, -5.8, 13, 3.5, 4),
      c(10, -1, 39, 4, 4),
      c(15, 6, 66, 4, 3.8),
      c(16, 14, 96, 3.5, 3.2),
      c(12, 18, 176, 2.8, 2.8),
      c(8, 12, -106, 3.5, 3.8),
      c(4, 5, -135, 3.8, 4),
      c(-3, 1, -135, 3, 2.5),
    ],

    contact: [
      c(-12, -8, -42, 5, 6),
      c(0, -12, 2, 6, 6),
      c(12, -5, 63, 5.5, 5.5),
      c(12, 6, 120, 5, 5.5),
      c(1, 13, 176, 6, 6),
      c(-12, 7, -123, 5.5, 5),
    ],

    width: 33,
    height: 37,

    contactRadius: 18,

    tipX: 13.5,
    tipY: 20.5,
    tipW: 11,
    tipH: 6,
    tipRotation: -16,
  };

  // ---------------------------------------------------------------------------
  // Front arms
  //
  // Keep the friendly inward-curving hand pose.
  // Increase the thickness around the shoulder and elbow.
  // Merge the golden distal region into the same continuous contour.
  //
  // The interior curve is intentionally shallow so the arm does not
  // resemble a narrow bent tube.
  // ---------------------------------------------------------------------------

  const frontArmArt: LimbArtwork = {
    outline: [
      c(-9, -5, -51, 4.5, 5),
      c(0, -10, 4, 5.5, 5.5),
      c(12, -3, 47, 5.5, 6),
      c(18, 10, 84, 6, 6),
      c(14, 23, 131, 6, 5.5),
      c(3, 30, 165, 5.5, 6),
      c(-9, 32, -173, 6, 5.5),
      c(-19, 26, -128, 5, 5),
      c(-21, 17, -68, 4.5, 4.5),
      c(-15, 10, -12, 4.5, 4.5),
      c(-5, 11, 12, 4, 3.5),
      c(-2, 8, -99, 2.8, 3.3),
      c(-7, 2, -124, 3.5, 4),
    ],

    shade: [
      c(3, -13, 24, 4, 6),
      c(15, -4, 55, 6, 6),
      c(22, 12, 90, 6, 6),
      c(16, 27, 145, 6, 6),
      c(1, 35, 174, 6, 6),
      c(-15, 34, -152, 6, 5),
      c(-23, 24, -53, 4, 4),
      c(-12, 26, -5, 5, 5),
      c(1, 23, -36, 5, 4.5),
      c(9, 15, -83, 4.5, 5),
      c(6, 5, -126, 5, 5),
      c(-1, -4, -119, 4.5, 4),
    ],

    lightPatch: [
      c(-5.8, -5, -38, 2.8, 3.8),
      c(2.5, -6, 16, 4, 4),
      c(10, 0, 52, 4, 4.5),
      c(12.5, 10, 91, 4.5, 4.5),
      c(8, 19, 138, 4.5, 4.5),
      c(-2, 23, 164, 4.5, 4),
      c(-7, 20, -75, 3, 3),
      c(-2, 16, -17, 3, 3.2),
      c(4, 11, -84, 3.2, 3.5),
      c(1, 3, -126, 3.5, 3.5),
      c(-5, -1, -115, 3, 2.8),
    ],

    contact: [
      c(-15, -8, -48, 6, 6),
      c(-3, -15, 0, 7, 7),
      c(12, -8, 60, 6, 6),
      c(15, 7, 109, 6, 6),
      c(4, 17, 164, 6, 7),
      c(-12, 13, -134, 7, 6),
    ],

    width: 43,
    height: 44,

    contactRadius: 21,

    tipX: -12,
    tipY: 18,
    tipW: 12.5,
    tipH: 6.5,
    tipRotation: -19,

    front: true,
  };

  // ---------------------------------------------------------------------------
  // Limb placements
  //
  // Move the roots slightly farther inside the abdomen.
  // The external tips remain close to revision 4 positions.
  // ---------------------------------------------------------------------------

  const limbPlacements = [
    {
      prefix: "rear-leg",
      x: 31,
      y: 35,
      art: rearLegArt,
    },
    {
      prefix: "middle-leg",
      x: 39.5,
      y: 15,
      art: middleLegArt,
    },
    {
      prefix: "arm",
      x: 40,
      y: -12,
      art: frontArmArt,
    },
  ];

  // ===========================================================================
  // Revision 5: abdomen-side contact shadows
  //
  // The contact shadows are part of the abdomen paint layer.
  // They do not rotate with the limb.
  //
  // All shadows are clipped by the abdomen silhouette:
  // - no dark floating shapes outside the body
  // - no independent circular socket appearance
  // - no shadow extending onto the wings
  // ===========================================================================

  for (const placement of limbPlacements) {
    for (const [suffix, side] of SIDES) {
      const name =
        `${placement.prefix}-${suffix}`;

      const art = placement.art;

      // Broad ambient occlusion around the embedded root.

      oval(
        `${name}-contact-ambient`,
        "abdomen-paint",
        side * (placement.x - 3),
        placement.y + 3,
        art.contactRadius * 2,
        art.contactRadius * 1.65,
        contactWarm,
        {
          rotation: side * 22,
          opacity: 0.35,
          fill: {
            gradient: softGradient(
              "#B869412D",
              "#0069412D",
              art.contactRadius
            ),
          },
        }
      );

      // A concentrated organic contact shadow.
      // The limb covers the center of this shadow, leaving a subtle
      // crescent along the abdomen-facing edge.

      path(
        `${name}-contact-core`,
        "abdomen-paint",
        side * (placement.x - 1.8),
        placement.y + 2.2,
        mirrorX(art.contact, side),
        contactDark,
        {
          opacity: 0.48,
          fill: {
            gradient: softGradient(
              "#E035232D",
              "#0035232D",
              art.contactRadius
            ),
          },
        }
      );
    }
  }

  // Restore the single continuous abdomen outline after all body paint.

  contour(
    "abdomen-outline",
    "abdomen",
    abdomenPoints
  );

  // ===========================================================================
  // Revision 5: organic limb renderer
  //
  // Every limb has:
  //   one continuous base silhouette
  //   one clipped paint group
  //   one final external outline
  //
  // No individual shoulder, knee, wrist or ankle geometry.
  // ===========================================================================

  const drawOrganicLimb = (
    name: string,
    x: number,
    y: number,
    side: number,
    art: LimbArtwork
  ): void => {
    g(name, "abdomen", x, y);

    const points = mirrorX(
      art.outline,
      side
    );

    mask(
      `${name}-mask`,
      name,
      points
    );

    // Continuous base with warm form shading.

    path(
      `${name}-base`,
      name,
      0, 0,
      points,
      limbMid,
      {
        fill: {
          gradient: gradient(
            limbLight,
            limbMid,
            limbDark,
            art.width,
            art.height
          ),
        },
      }
    );

    const paint = `${name}-paint`;

    g(paint, name, 0, 0, {
      clipBy: id(`${name}-mask`),
    });

    // Warm volume shadow along the lower and outer surface.
    // This is not an additional outlined segment.

    path(
      `${name}-form-shade`,
      paint,
      0, 0,
      mirrorX(art.shade, side),
      limbDark,
      {
        opacity: 0.43,
      }
    );

    // Root shading inside the limb.
    //
    // This darkens the embedded end without drawing a ring across it.
    // The center of the limb remains brighter than the abdomen stripe.

    oval(
      `${name}-root-depth`,
      paint,
      side * -7,
      -5,
      art.front ? 24 : 20,
      art.front ? 23 : 19,
      limbDark,
      {
        opacity: 0.32,
        fill: {
          gradient: softGradient(
            "#B879503E",
            "#0079503E",
            art.front ? 13 : 11
          ),
        },
      }
    );

    // Broad soft illumination.
    // Replaces the long narrow highlight from revision 4.

    path(
      `${name}-surface-light`,
      paint,
      0, 0,
      mirrorX(art.lightPatch, side),
      limbLight,
      {
        fill: {
          gradient: gradient(
            "#F0C792",
            "#DDB17C",
            "#B88359",
            art.width,
            art.height
          ),
        },
        opacity: 0.68,
      }
    );

    // Broad ambient highlight.
    // The alpha gradient softens the edge into the surrounding surface.

    oval(
      `${name}-soft-volume`,
      paint,
      side * -1.5,
      art.front ? 5 : 7,
      art.front ? 24 : 19,
      26,
      jointLight,
      {
        rotation: side * -14,
        opacity: 0.44,
        fill: {
          gradient: softGradient(
            "#C0F2CB90",
            "#00F2CB90",
            14
          ),
        },
      }
    );

    // Integrated honey-colored front hand.
    // The hand is painted into the same limb silhouette.

    if (art.front) {
      oval(
        `${name}-hand-color`,
        paint,
        side * -11,
        22,
        30,
        27,
        honey,
        {
          fill: {
            gradient: softGradient(
              "#FFFFD76A",
              "#00FFD76A",
              18
            ),
          },
          opacity: 0.96,
        }
      );

      oval(
        `${name}-hand-warmth`,
        paint,
        side * -12,
        27,
        23,
        17,
        honeyDeep,
        {
          fill: {
            gradient: softGradient(
              "#C0F3A32C",
              "#00F3A32C",
              14
            ),
          },
          opacity: 0.54,
        }
      );

      // Short surface crease, not a structural joint.

      line(
        `${name}-hand-crease`,
        paint,
        0, 0,
        mirrorX([
          c(-13, 22, 71, 0, 1.8),
          c(-12, 25, 78, 1.8, 0),
        ], side),
        limbCrease,
        WIDTH.fine,
        {
          opacity: 0.29,
        }
      );
    } else {
      // Distal foot shading spreads into the main leg instead of
      // looking like a separate dark shoe.

      oval(
        `${name}-toe-warmth`,
        paint,
        side * art.tipX,
        art.tipY + 3.5,
        art.tipW * 1.6,
        art.tipH * 1.7,
        limbLight,
        {
          opacity: 0.43,
          fill: {
            gradient: softGradient(
              "#C0D5A16D",
              "#00D5A16D",
              art.tipW
            ),
          },
        }
      );
    }

    // Rounded distal volume highlight.
    // Larger and softer than the previous pin-sized highlight.

    oval(
      `${name}-tip-light`,
      paint,
      side * art.tipX,
      art.tipY,
      art.tipW,
      art.tipH,
      art.front ? cream : limbGlint,
      {
        rotation: side * art.tipRotation,
        opacity: 0.72,
        fill: {
          gradient: softGradient(
            art.front
              ? "#F0FFF9E7"
              : "#E0F7D5A4",
            art.front
              ? "#00FFF9E7"
              : "#00F7D5A4",
            art.tipW * 0.65
          ),
        },
      }
    );

    // Exactly one external contour.

    contour(
      `${name}-outline`,
      name,
      points,
      WIDTH.outline
    );
  };

  // Rear legs, middle legs, then front arms.
  // Preserve the intended front-to-back overlap.

  for (const placement of limbPlacements) {
    for (const [suffix, side] of SIDES) {
      drawOrganicLimb(
        `${placement.prefix}-${suffix}`,
        side * placement.x,
        placement.y,
        side,
        placement.art
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Head rig — unchanged
  // ---------------------------------------------------------------------------

  g("head", "tilt", 0, -29);

  // ---------------------------------------------------------------------------
  // Antennae — unchanged from revision 4
  // ---------------------------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    const antenna = `antenna-${suffix}`;
    const distal = `antenna-distal-${suffix}`;
    const tip = `antenna-tip-${suffix}`;

    g(
      antenna,
      "head",
      side * 27,
      -34
    );

    const proximalCurve = mirrorX([
      c(0, 0, -107, 0, 10),
      c(-2, -14, -76, 7, 8),
      c(7, -27, -44, 8, 0),
    ], side);

    line(
      `antenna-stem-${suffix}`,
      antenna,
      0, 0,
      proximalCurve,
      ink,
      WIDTH.antenna + 1.7
    );

    line(
      `antenna-stem-light-${suffix}`,
      antenna,
      0, -0.4,
      proximalCurve,
      "#866047",
      WIDTH.inner
    );

    g(
      distal,
      antenna,
      side * 7,
      -27
    );

    const distalCurve = mirrorX([
      c(0, 0, -44, 0, 9),
      c(11, -4, 0, 6, 0),
    ], side);

    line(
      `antenna-distal-stem-${suffix}`,
      distal,
      0, 0,
      distalCurve,
      ink,
      WIDTH.antenna + 1.7
    );

    line(
      `antenna-distal-light-${suffix}`,
      distal,
      0, -0.4,
      distalCurve,
      "#866047",
      WIDTH.inner
    );

    oval(
      `antenna-connector-${suffix}`,
      antenna,
      side * 7,
      -27,
      6.1, 6.1,
      ink
    );

    oval(
      `antenna-connector-light-${suffix}`,
      antenna,
      side * 7 - 0.3,
      -27.4,
      2.2, 2.2,
      "#866047"
    );

    g(
      tip,
      distal,
      side * 11,
      -4
    );

    oval(
      `antenna-tip-shell-${suffix}`,
      tip,
      0, 0,
      17, 17,
      honeyDeep,
      {
        fill: {
          gradient: gradient(
            honeyLight,
            honey,
            honeyShade,
            17, 17
          ),
        },
        stroke: outline,
      }
    );

    oval(
      `antenna-tip-highlight-${suffix}`,
      tip,
      -2.7, -3.1,
      6.4, 4.4,
      cream,
      {
        rotation: -24,
        opacity: 0.91,
      }
    );

    oval(
      `antenna-tip-glint-${suffix}`,
      tip,
      -4, 0.6,
      2.1, 2.1,
      "#FFFFFF",
      { opacity: 0.62 }
    );
  }

  // ---------------------------------------------------------------------------
  // Head silhouette — unchanged
  // ---------------------------------------------------------------------------

  const headPoints: Point[] = [
    c(0, -44, 0, 28, 28),
    c(43, -32, 43, 19, 18),
    c(58, -4, 88, 16, 17),
    c(48, 27, 135, 16, 18),
    c(0, 41, 180, 24, 24),
    c(-48, 27, -135, 18, 16),
    c(-58, -4, -88, 17, 16),
    c(-43, -32, -43, 18, 19),
  ];

  path(
    "head-base",
    "head",
    0, 0,
    headPoints,
    honey,
    {
      fill: {
        gradient: gradient(
          honeyLight,
          honey,
          honeyDeep,
          116, 87
        ),
      },
      stroke: outline,
    }
  );

  // ---------------------------------------------------------------------------
  // Face panel — unchanged
  // ---------------------------------------------------------------------------

  path(
    "face-panel",
    "head",
    0, 0,
    [
      c(0, -7, 0, 19, 19),
      c(35, -12, -3, 13, 12),
      c(51, 1, 82, 10, 11),
      c(41, 25, 143, 12, 13),
      c(0, 34, 180, 20, 20),
      c(-41, 25, -143, 13, 12),
      c(-51, 1, -82, 11, 10),
      c(-35, -12, 3, 12, 13),
    ],
    faceMid,
    {
      fill: {
        gradient: gradient(
          faceLight,
          faceMid,
          faceShade,
          105, 50
        ),
      },
    }
  );

  path(
    "chin-shade",
    "head",
    0, 0,
    [
      c(-40, 26, 22, 0, 12),
      c(0, 34, 0, 20, 20),
      c(40, 26, -22, 12, 0),
      c(24, 34, 160, 8, 10),
      c(0, 37, 180, 12, 12),
      c(-24, 34, -160, 10, 8),
    ],
    honeyShade,
    { opacity: 0.19 }
  );

  // ---------------------------------------------------------------------------
  // Forehead highlights — unchanged
  // ---------------------------------------------------------------------------

  oval(
    "forehead-ambient-glow",
    "head",
    -17, -27,
    67, 24,
    honeyLight,
    {
      rotation: -13,
      opacity: 0.45,
      fill: {
        gradient: softGradient(
          "#C8FFFBE6",
          "#00FFFBE6",
          35
        ),
      },
    }
  );

  path(
    "forehead-specular",
    "head",
    0, 0,
    [
      c(-39, -24, -39, 0, 9),
      c(-22, -34, -15, 10, 12),
      c(0, -35, 14, 9, 5),
      c(-9, -30, 169, 5, 8),
      c(-26, -25, 154, 7, 7),
      c(-35, -20, 170, 4, 4),
    ],
    cream,
    { opacity: 0.77 }
  );

  oval(
    "forehead-small-glint",
    "head",
    -43, -17,
    7.5, 3.7,
    cream,
    {
      rotation: -56,
      opacity: 0.76,
    }
  );

  line(
    "head-rim-light",
    "head",
    0, 0,
    [
      c(-53, -4, -87, 0, 7),
      c(-49, -18, -58, 7, 7),
      c(-41, -28, -39, 6, 0),
    ],
    honeyLight,
    WIDTH.highlight,
    { opacity: 0.52 }
  );

  // ---------------------------------------------------------------------------
  // Eyebrows — unchanged
  // ---------------------------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    const brow = `brow-${suffix}`;

    g(
      brow,
      "head",
      side * 21,
      -19
    );

    line(
      `brow-stroke-${suffix}`,
      brow,
      0, 0,
      mirrorX([
        c(-8, 2, -25, 0, 4),
        c(0, -1, 0, 4, 4),
        c(7, 1, 24, 4, 0),
      ], side),
      mix(ink, honeyShade, 0.23),
      2.8
    );
  }

  // ---------------------------------------------------------------------------
  // Eyes — unchanged from revision 4
  // ---------------------------------------------------------------------------

  const eyeMask: Point[] = [
    c(0, -14, 0, 5.8, 5.8),
    c(10.5, 0, 90, 7.73, 7.73),
    c(0, 14, 180, 5.8, 5.8),
    c(-10.5, 0, -90, 7.73, 7.73),
  ];

  for (const [suffix, side] of SIDES) {
    const eye = `eye-${suffix}`;
    const eyePaint = `eye-paint-${suffix}`;
    const pupil = `pupil-${suffix}`;
    const glints = `eye-glints-${suffix}`;
    const eyelid = `eyelid-${suffix}`;

    g(
      eye,
      "head",
      side * 21,
      -1
    );

    oval(
      `eye-rim-${suffix}`,
      eye,
      0, 0,
      24, 31,
      "#BD762B",
      { opacity: 0.21 }
    );

    oval(
      `eye-shell-${suffix}`,
      eye,
      0, 0,
      21, 28,
      ink,
      {
        fill: {
          gradient: gradient(
            "#513946",
            "#352633",
            "#201D2B",
            21, 28
          ),
        },
        stroke: stroke(1.6),
      }
    );

    mask(
      `eye-mask-${suffix}`,
      eye,
      eyeMask
    );

    g(eyePaint, eye, 0, 0, {
      clipBy: id(`eye-mask-${suffix}`),
    });

    g(pupil, eyePaint, 0, 0);

    oval(
      `eye-iris-reflection-${suffix}`,
      pupil,
      1.8, 6.5,
      12.4, 8.8,
      "#9B654B",
      { opacity: 0.46 }
    );

    oval(
      `eye-pupil-${suffix}`,
      pupil,
      0, -1,
      14, 19,
      "#211E2B"
    );

    g(glints, pupil, 0, 0);

    oval(
      `eye-primary-glint-${suffix}`,
      glints,
      -3.7, -6.4,
      7.6, 9.2,
      "#FFFFFF",
      { rotation: 24 }
    );

    oval(
      `eye-secondary-glint-${suffix}`,
      glints,
      4.1, 3.8,
      3.6, 3.8,
      "#FFF6E2",
      { opacity: 0.94 }
    );

    line(
      `eye-bottom-gloss-${suffix}`,
      glints,
      0, 0,
      [
        c(-3.5, 10, 15, 0, 2.5),
        c(1.5, 10.6, -4, 2.5, 0),
      ],
      "#E3A970",
      WIDTH.fine,
      { opacity: 0.57 }
    );

    g(
      eyelid,
      "head",
      side * 21,
      0.5,
      { opacity: 0 }
    );

    const lidCurve: Point[] = [
      c(-10.5, 1.4, -28, 0, 4),
      c(0, -2.8, 0, 4.8, 4.8),
      c(10.5, 1.4, 28, 4, 0),
    ];

    line(
      `eyelid-shadow-${suffix}`,
      eyelid,
      0, 1,
      lidCurve,
      honeyShade,
      3.5,
      { opacity: 0.22 }
    );

    line(
      `eyelid-stroke-${suffix}`,
      eyelid,
      0, 0,
      lidCurve,
      ink,
      2.8
    );
  }

  // ---------------------------------------------------------------------------
  // Cheeks — unchanged
  // ---------------------------------------------------------------------------

  for (const [suffix, side] of SIDES) {
    const cheek = `cheek-rig-${suffix}`;

    g(
      cheek,
      "head",
      side * 38,
      14
    );

    oval(
      `cheek-glow-${suffix}`,
      cheek,
      0, 0,
      29, 20,
      blush,
      {
        rotation: side * -13,
        opacity: 0.72,
        fill: {
          gradient: softGradient(
            "#C0EE826D",
            "#00EE826D",
            15
          ),
        },
      }
    );

    oval(
      `cheek-core-${suffix}`,
      cheek,
      0, 1,
      21, 10,
      blushLight,
      {
        rotation: side * -12,
        opacity: 0.71,
      }
    );

    oval(
      `cheek-inner-${suffix}`,
      cheek,
      side,
      1.5,
      15, 6.5,
      blush,
      {
        rotation: side * -12,
        opacity: 0.43,
      }
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `cheek-freckle-${suffix}-${i}`,
        cheek,
        side * (-5 + i * 4.7),
        -2.2 + (i === 1 ? -1.4 : 0),
        2.1, 2.1,
        honeyShade,
        { opacity: 0.45 }
      );
    }

    line(
      `cheek-highlight-${suffix}`,
      cheek,
      0, 0,
      mirrorX([
        c(-5, -1, -16, 0, 2),
        c(-1, -2, -7, 2, 0),
      ], side),
      cream,
      WIDTH.fine,
      { opacity: 0.72 }
    );
  }

  // ---------------------------------------------------------------------------
  // Mouth — unchanged from revision 4
  // ---------------------------------------------------------------------------

  g("mouth", "head", 0, 18);
  g("smile-open", "mouth", 0, 0);

  const mouthPoints: Point[] = [
    c(-11, -2, 11, 0, 5),
    c(0, 0, 0, 5, 5),
    c(11, -2, -11, 5, 0),
    c(8, 7, 129, 4, 5),
    c(0, 11, 180, 5, 5),
    c(-8, 7, -129, 5, 4),
  ];

  mask(
    "mouth-mask",
    "smile-open",
    mouthPoints
  );

  path(
    "mouth-interior",
    "smile-open",
    0, 0,
    mouthPoints,
    "#4C2935"
  );

  g("mouth-paint", "smile-open", 0, 0, {
    clipBy: id("mouth-mask"),
  });

  oval(
    "mouth-tongue",
    "mouth-paint",
    1, 9.5,
    15, 9,
    "#EF9B91",
    {
      fill: {
        gradient: gradient(
          "#FFD0BC",
          "#EF9B91",
          "#D97877",
          15, 9
        ),
      },
    }
  );

  line(
    "mouth-upper-rim",
    "mouth-paint",
    0, 0,
    [
      c(-7, 0, 9, 0, 3),
      c(0, 1, 0, 3, 3),
      c(7, 0, -9, 3, 0),
    ],
    "#FFF1D6",
    WIDTH.inner,
    { opacity: 0.93 }
  );

  contour(
    "mouth-outline",
    "smile-open",
    mouthPoints,
    WIDTH.inner
  );

  line(
    "mouth-dimple-L",
    "smile-open",
    0, 0,
    [
      c(-13, -3, 64, 0, 2),
      c(-11, 0, 24, 2, 0),
    ],
    ink,
    WIDTH.fine
  );

  line(
    "mouth-dimple-R",
    "smile-open",
    0, 0,
    [
      c(13, -3, 116, 0, 2),
      c(11, 0, 156, 2, 0),
    ],
    ink,
    WIDTH.fine
  );

  // Curious rounded mouth.

  g("mouth-curious", "mouth", 0, 1.5, {
    opacity: 0,
  });

  const curiousMouthPoints: Point[] = [
    c(-5.8, -0.8, -54, 2.8, 3),
    c(0, -4.4, 0, 3, 3),
    c(5.7, -0.7, 64, 3, 3),
    c(5.1, 6.3, 125, 3, 3),
    c(0, 8.5, 180, 3.2, 3.2),
    c(-5.4, 5.2, -121, 3, 3),
  ];

  path(
    "curious-mouth-shadow",
    "mouth-curious",
    0, 0.8,
    curiousMouthPoints,
    honeyShade,
    { opacity: 0.23 }
  );

  mask(
    "curious-mouth-mask",
    "mouth-curious",
    curiousMouthPoints
  );

  path(
    "curious-mouth-base",
    "mouth-curious",
    0, 0,
    curiousMouthPoints,
    "#4C2935",
    {
      fill: {
        gradient: gradient(
          "#653743",
          "#4C2935",
          "#302633",
          14, 14
        ),
      },
    }
  );

  g(
    "curious-mouth-paint",
    "mouth-curious",
    0, 0,
    {
      clipBy: id("curious-mouth-mask"),
    }
  );

  oval(
    "curious-mouth-inner-light",
    "curious-mouth-paint",
    0.2, 6.7,
    8.2, 5,
    "#EFA295",
    { opacity: 0.87 }
  );

  contour(
    "curious-mouth-outline",
    "mouth-curious",
    curiousMouthPoints,
    WIDTH.inner
  );

  // Relaxed soft smile.

  g("smile-soft", "mouth", 0, 0, {
    opacity: 0,
  });

  const softSmileCurve: Point[] = [
    c(-11, -1, 46, 0, 4),
    c(0, 4.5, 0, 5, 5),
    c(11, -1, -46, 4, 0),
  ];

  line(
    "soft-smile-shadow",
    "smile-soft",
    0, 1.3,
    softSmileCurve,
    honeyShade,
    3.4,
    { opacity: 0.23 }
  );

  line(
    "soft-smile-curve",
    "smile-soft",
    0, 0,
    softSmileCurve,
    ink,
    2.5
  );

  for (const [suffix, side] of SIDES) {
    line(
      `soft-smile-dimple-${suffix}`,
      "smile-soft",
      side * 11,
      -1,
      mirrorX([
        c(0, 1.5, -76, 0, 2),
        c(0.8, -2, -100, 2, 0),
      ], side),
      ink,
      WIDTH.fine
    );
  }

  // ===========================================================================
  // Animation
  //
  // Revision 4 timing and flight motion are preserved.
  // Only limb transforms receive additional geometric safety constraints.
  // ===========================================================================

  const BASE = 288;

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(BASE / safeSpeed),
    240,
    300
  );

  // ---------------------------------------------------------------------------
  // Periodic track builder
  // ---------------------------------------------------------------------------

  const periodic = (
    target: string,
    property: TrackSpec["property"],
    fn: (f: number) => number,
    step = 3
  ): void => {
    const keyframes: Keyframe[] = [];

    const segments = Math.ceil(
      duration / Math.max(1, step)
    );

    for (let i = 0; i < segments; i++) {
      const f = Math.round(
        (i / segments) * duration
      );

      const baseFrame =
        (f / duration) * BASE;

      keyframes.push({
        frame: f,
        value: round(fn(baseFrame)),
        easing: "linear",
      });
    }

    keyframes.push({
      frame: duration,
      value: keyframes[0].value,
    });

    tracks.push({
      target: id(target),
      property,
      keyframes,
    });
  };

  const wave = (
    f: number,
    cycles: number,
    phase = 0
  ): number =>
    Math.sin(
      (f / BASE) * TAU * cycles + phase
    );

  const wrapFrame = (f: number): number =>
    ((f % BASE) + BASE) % BASE;

  const velocity = (
    fn: (f: number) => number,
    f: number
  ): number => {
    const epsilon = 0.25;

    return (
      fn(f + epsilon) -
      fn(f - epsilon)
    ) / (2 * epsilon);
  };

  const acceleration = (
    fn: (f: number) => number,
    f: number
  ): number => {
    const epsilon = 0.5;

    return (
      fn(f + epsilon) -
      2 * fn(f) +
      fn(f - epsilon)
    ) / (epsilon * epsilon);
  };

  const gesture = (
    inputFrame: number,
    start: number,
    peak: number,
    end: number
  ): number => {
    const f = wrapFrame(inputFrame);

    if (f <= start || f >= end) {
      return 0;
    }

    if (f <= peak) {
      return smootherstep(
        (f - start) /
        (peak - start)
      );
    }

    return (
      1 -
      smootherstep(
        (f - peak) /
        (end - peak)
      )
    );
  };

  const expressionEnvelope = (
    inputFrame: number,
    start: number,
    arrive: number,
    holdUntil: number,
    end: number
  ): number => {
    const f = wrapFrame(inputFrame);

    if (f <= start || f >= end) {
      return 0;
    }

    if (f < arrive) {
      return smootherstep(
        (f - start) /
        (arrive - start)
      );
    }

    if (f <= holdUntil) {
      return 1;
    }

    return (
      1 -
      smootherstep(
        (f - holdUntil) /
        (end - holdUntil)
      )
    );
  };

  const dampedPulse = (
    inputFrame: number,
    start: number,
    end: number,
    cycles: number,
    amplitude: number
  ): number => {
    const f = wrapFrame(inputFrame);

    if (f <= start || f >= end) {
      return 0;
    }

    const t =
      (f - start) / (end - start);

    const attack =
      smootherstep(t / 0.13);

    const release =
      1 -
      smootherstep(
        (t - 0.73) / 0.27
      );

    return (
      amplitude *
      Math.sin(TAU * cycles * t) *
      Math.exp(-2.5 * t) *
      attack *
      release
    );
  };

  // ---------------------------------------------------------------------------
  // Hover — unchanged
  // ---------------------------------------------------------------------------

  const hoverPhase = (f: number): number =>
    (f / BASE) * TAU * 2 +
    0.36 * wave(f, 2, 0.4) +
    0.17 * wave(f, 1, -0.2);

  const hoverX = (f: number): number =>
    6.3 * wave(f, 1, -0.15) +
    1.8 * wave(f, 2, -0.3);

  const hoverY = (f: number): number =>
    -4 -
    9.4 * Math.sin(hoverPhase(f)) -
    1.2 * wave(f, 3, 0.35) +
    1.3 * gesture(f, 97, 113, 139);

  const verticalSpeed = (f: number): number =>
    clamp(
      velocity(hoverY, f) / 0.56,
      -1,
      1
    );

  const verticalAcceleration = (f: number): number =>
    clamp(
      acceleration(hoverY, f) / 0.038,
      -1,
      1
    );

  const horizontalSpeed = (f: number): number =>
    clamp(
      velocity(hoverX, f) / 0.25,
      -1,
      1
    );

  periodic("hover", "x", hoverX, 2);
  periodic("hover", "y", hoverY, 2);

  // ---------------------------------------------------------------------------
  // Body tilt — unchanged
  // ---------------------------------------------------------------------------

  const bodyTilt = (f: number): number =>
    clamp(
      3.4 * horizontalSpeed(f - 3) +
      1.1 * wave(f, 2, -0.45),
      -4.5,
      4.5
    );

  periodic(
    "tilt",
    "rotation",
    bodyTilt,
    2
  );

  // ---------------------------------------------------------------------------
  // Squash and stretch — unchanged
  // ---------------------------------------------------------------------------

  const stretch = (f: number): number =>
    1 +
    clamp(
      -0.046 * verticalSpeed(f - 3) +
      0.016 * verticalAcceleration(f - 2) +
      0.007 * wave(f, 3, -0.4),
      -0.06,
      0.06
    );

  periodic(
    "body",
    "scaleY",
    stretch,
    2
  );

  periodic(
    "body",
    "scaleX",
    (f) => 1 / stretch(f),
    2
  );

  periodic(
    "abdomen",
    "rotation",
    (f) =>
      clamp(
        -0.85 * bodyTilt(f - 7) +
        1.1 * wave(f, 2, -0.95),
        -4.5,
        4.5
      ),
    3
  );

  periodic(
    "abdomen",
    "y",
    (f) =>
      1.45 * verticalSpeed(f - 7),
    3
  );

  periodic(
    "stinger",
    "rotation",
    (f) =>
      clamp(
        -1.65 * bodyTilt(f - 11) +
        1.5 * wave(f, 2, -1.3),
        -7,
        7
      ),
    3
  );

  // ---------------------------------------------------------------------------
  // Facial acting schedule — unchanged
  //
  // frame 18  : happy open smile
  // frame 72  : curiosity
  // frame 144 : synchronized blink
  // frame 216 : relaxed closed smile
  // ---------------------------------------------------------------------------

  const happy = (f: number): number =>
    expressionEnvelope(
      f, 4, 13, 23, 40
    );

  const curiosity = (f: number): number =>
    expressionEnvelope(
      f, 43, 64, 80, 105
    );

  const delight = (f: number): number =>
    expressionEnvelope(
      f, 108, 128, 153, 176
    );

  const pleased = (f: number): number =>
    expressionEnvelope(
      f, 181, 203, 230, 262
    );

  const originalCuriosity = (
    f: number
  ): number =>
    gesture(f, 84, 123, 166);

  // ---------------------------------------------------------------------------
  // Head motion — unchanged
  // ---------------------------------------------------------------------------

  periodic(
    "head",
    "rotation",
    (f) =>
      clamp(
        -0.55 * bodyTilt(f - 4) +
        3.2 * curiosity(f) -
        1.7 * pleased(f),
        -4.8,
        4.8
      ),
    2
  );

  periodic(
    "head",
    "y",
    (f) =>
      -29 +
      1.8 * verticalSpeed(f - 6),
    2
  );

  const headStretch = (f: number): number =>
    1 -
    0.016 * verticalSpeed(f - 7) +
    0.013 * originalCuriosity(f);

  periodic(
    "head",
    "scaleY",
    headStretch,
    2
  );

  periodic(
    "head",
    "scaleX",
    (f) => 1 / headStretch(f),
    2
  );

  // ===========================================================================
  // Wing flutter — unchanged from revision 4
  // ===========================================================================

  const wingPhase = (f: number): number =>
    (f / BASE) * TAU * 35 +
    0.34 * wave(f, 2, -0.45) +
    0.13 * wave(f, 3, 0.2);

  const wingAttitude = (f: number): number =>
    7.5 * wave(f, 2, -0.35) +
    3.6 * wave(f, 1, 0.45);

  const thrust = (f: number): number =>
    clamp(
      0.9 -
      0.13 * verticalSpeed(f + 2) -
      0.045 * verticalAcceleration(f + 1),
      0.75,
      1.07
    );

  const wingStroke = (phase: number): number =>
    Math.sin(phase) +
    0.09 * Math.sin(2 * phase - 0.4);

  const wingHulls = new Map<string, Vec[]>();

  for (const [, side] of SIDES) {
    wingHulls.set(
      `fore:${side}`,
      controlHull(
        mirrorX(foreOutline, side)
      )
    );

    wingHulls.set(
      `hind:${side}`,
      controlHull(
        mirrorX(hindOutline, side)
      )
    );
  }

  const fitWing = (
    f: number,
    side: number,
    fore: boolean,
    pose: WingPose
  ): WingPose => {
    const pivot = {
      x: side * (fore ? 33 : 35),
      y: fore ? -5 : 7,
    };

    const tilt = bodyTilt(f);

    const rotatedPivot =
      rotate(pivot, tilt);

    const worldPivot = {
      x: rotatedPivot.x + hoverX(f),
      y: rotatedPivot.y + hoverY(f),
    };

    const points = wingHulls.get(
      `${fore ? "fore" : "hind"}:${side}`
    )!;

    const limit = 121.5;

    let fit = 1;

    for (const point of points) {
      const scaled = {
        x: point.x * pose.scaleX,
        y: point.y * pose.scaleY,
      };

      const rotated = rotate(
        scaled,
        pose.rotation + tilt
      );

      if (rotated.x > 0.0001) {
        fit = Math.min(
          fit,
          (limit - worldPivot.x) /
            rotated.x
        );
      }

      if (rotated.x < -0.0001) {
        fit = Math.min(
          fit,
          (-limit - worldPivot.x) /
            rotated.x
        );
      }

      if (rotated.y > 0.0001) {
        fit = Math.min(
          fit,
          (limit - worldPivot.y) /
            rotated.y
        );
      }

      if (rotated.y < -0.0001) {
        fit = Math.min(
          fit,
          (-limit - worldPivot.y) /
            rotated.y
        );
      }
    }

    fit = clamp(fit, 0.01, 1);

    return {
      rotation: pose.rotation,
      scaleX: pose.scaleX * fit,
      scaleY: pose.scaleY * fit,
      opacity: pose.opacity,
    };
  };

  const wingPose = (
    f: number,
    side: number,
    fore: boolean
  ): WingPose => {
    const asymmetry =
      side === -1 ? 0 : 0.08;

    const phase =
      wingPhase(f) +
      asymmetry -
      (fore ? 0 : 0.52);

    if (fore) {
      return fitWing(
        f,
        side,
        true,
        {
          rotation:
            side *
            (
              -7 +
              30 *
                thrust(f) *
                wingStroke(phase) +
              wingAttitude(f)
            ),

          scaleX:
            0.96 +
            0.04 *
              Math.cos(phase + 0.1),

          scaleY:
            0.80 +
            0.17 *
              Math.cos(phase - 0.55),

          opacity:
            0.98 +
            0.02 *
              Math.cos(phase - 0.4),
        }
      );
    }

    return fitWing(
      f,
      side,
      false,
      {
        rotation:
          side *
          (
            5 +
            21 *
              thrust(f - 1) *
              wingStroke(phase) +
            0.58 *
              wingAttitude(f - 3)
          ),

        scaleX:
          0.97 +
          0.03 *
            Math.cos(phase + 0.08),

        scaleY:
          0.84 +
          0.14 *
            Math.cos(phase - 0.35),

        opacity:
          0.97 +
          0.02 *
            Math.cos(phase - 0.3),
      }
    );
  };

  for (const [suffix, side] of SIDES) {
    for (const fore of [true, false]) {
      const target =
        `wing-${fore ? "fore" : "hind"}-${suffix}`;

      const poses =
        new Map<number, WingPose>();

      const getPose = (
        f: number
      ): WingPose => {
        const previous = poses.get(f);

        if (previous) {
          return previous;
        }

        const pose =
          wingPose(f, side, fore);

        poses.set(f, pose);

        return pose;
      };

      periodic(
        target,
        "rotation",
        (f) => getPose(f).rotation,
        1
      );

      periodic(
        target,
        "scaleX",
        (f) => getPose(f).scaleX,
        1
      );

      periodic(
        target,
        "scaleY",
        (f) => getPose(f).scaleY,
        1
      );

      periodic(
        target,
        "opacity",
        (f) => getPose(f).opacity,
        1
      );
    }
  }

  // ===========================================================================
  // Antenna follow-through — unchanged
  // ===========================================================================

  for (const [suffix, side] of SIDES) {
    const delay =
      side === -1 ? 0 : 6;

    const antennaBaseMotion = (
      f: number
    ): number => {
      const inertial =
        4.4 *
          verticalSpeed(f - 6 - delay) +
        2.5 *
          verticalAcceleration(
            f - 7 - delay
          );

      const sway =
        3.7 *
          wave(
            f, 2,
            -0.9 - delay * 0.03
          ) +
        1.5 *
          wave(f, 3, -1.1);

      const reaction =
        dampedPulse(
          f,
          87 + delay,
          151 + delay,
          2.0,
          17
        ) +
        dampedPulse(
          f,
          201 + delay,
          264 + delay,
          1.8,
          12
        );

      return (
        side *
        clamp(
          inertial + sway + reaction,
          -12,
          12
        )
      );
    };

    periodic(
      `antenna-${suffix}`,
      "rotation",
      antennaBaseMotion,
      2
    );

    periodic(
      `antenna-${suffix}`,
      "scaleY",
      (f) =>
        1 +
        clamp(
          -0.012 *
            verticalSpeed(
              f - 8 - delay
            ) +
          0.006 *
            wave(f, 2, -1.1),
          -0.02,
          0.02
        ),
      3
    );

    const distalMotion = (
      f: number
    ): number =>
      clamp(
        1.25 *
          antennaBaseMotion(f - 7) -
        0.52 *
          antennaBaseMotion(f) +
        side *
          dampedPulse(
            f,
            95 + delay,
            163 + delay,
            2.35,
            13.5
          ),
        -16,
        16
      );

    periodic(
      `antenna-distal-${suffix}`,
      "rotation",
      distalMotion,
      2
    );

    periodic(
      `antenna-tip-${suffix}`,
      "rotation",
      (f) =>
        clamp(
          0.65 *
            distalMotion(f - 5) -
          0.35 *
            distalMotion(f),
          -10,
          10
        ),
      2
    );

    const tipStretch = (
      f: number
    ): number =>
      1 +
      0.028 *
        verticalAcceleration(
          f - 13 - delay
        );

    periodic(
      `antenna-tip-${suffix}`,
      "scaleY",
      tipStretch,
      3
    );

    periodic(
      `antenna-tip-${suffix}`,
      "scaleX",
      (f) => 1 / tipStretch(f),
      3
    );
  }

  // ===========================================================================
  // Organic limb animation — revision 5
  //
  // Preserve the established motion timing.
  //
  // Because the limbs are now thicker, slightly constrain their maximum
  // rotation and scale variation to avoid excessive overlap.
  //
  // The contact shadows remain fixed to the abdomen.
  // Limb roots are never translated.
  // ===========================================================================

  const greeting = (f: number): number =>
    gesture(
      f, 88, 124, 169
    );

  const greetingBounce = (
    f: number
  ): number =>
    dampedPulse(
      f, 116, 165, 1.85, 7.5
    );

  for (const [suffix, side] of SIDES) {
    const phase =
      side === -1 ? 0 : 0.18;

    // Front arms.
    // Keep the original greeting gesture.
    // The wider root remains embedded in the abdomen.

    const armMotion = (
      f: number
    ): number =>
      clamp(
        side *
        (
          4.6 *
            verticalSpeed(f - 5) +
          2.2 *
            wave(f, 2, -0.6 - phase) +
          1.1 *
            wave(f, 3, -0.9 - phase) +
          (
            side === 1
              ? 17.5 *
                  greeting(f) +
                0.82 *
                  greetingBounce(f)
              : -4.5 *
                  greeting(f - 5)
          )
        ),
        -23,
        23
      );

    periodic(
      `arm-${suffix}`,
      "rotation",
      armMotion,
      2
    );

    // Reduced elastic range keeps the limb visibly fleshy
    // instead of stretching it into a thin shape.

    const armElasticity = (
      f: number
    ): number =>
      1 +
      clamp(
        0.018 *
          verticalAcceleration(f - 8) +
        0.014 *
          wave(f, 2, -1.1 - phase) +
        (
          side === 1
            ? 0.026 *
                greeting(f - 4)
            : 0
        ),
        -0.035,
        0.04
      );

    periodic(
      `arm-${suffix}`,
      "scaleY",
      armElasticity,
      2
    );

    periodic(
      `arm-${suffix}`,
      "scaleX",
      (f) => 1 / armElasticity(f),
      2
    );

    // Middle legs.

    const middleMotion = (
      f: number
    ): number =>
      clamp(
        side *
        (
          6.0 *
            verticalSpeed(f - 8) +
          2.8 *
            wave(f, 2, -1.05 - phase) +
          1.3 *
            wave(f, 3, -0.7 - phase)
        ),
        -10,
        10
      );

    periodic(
      `middle-leg-${suffix}`,
      "rotation",
      middleMotion,
      2
    );

    const middleElasticity = (
      f: number
    ): number =>
      1 +
      0.025 *
        verticalSpeed(f - 10) +
      0.009 *
        wave(f, 3, -0.8 - phase);

    periodic(
      `middle-leg-${suffix}`,
      "scaleY",
      middleElasticity,
      3
    );

    periodic(
      `middle-leg-${suffix}`,
      "scaleX",
      (f) => 1 / middleElasticity(f),
      3
    );

    // Rear legs.

    const rearMotion = (
      f: number
    ): number =>
      clamp(
        side *
        (
          8.0 *
            verticalSpeed(f - 12) +
          3.2 *
            wave(f, 2, -1.4 - phase) +
          1.6 *
            wave(f, 3, -1.0 - phase)
        ),
        -12,
        12
      );

    periodic(
      `rear-leg-${suffix}`,
      "rotation",
      rearMotion,
      2
    );

    const rearElasticity = (
      f: number
    ): number =>
      1 +
      0.028 *
        verticalSpeed(f - 14) +
      0.009 *
        wave(f, 2, -1.5 - phase);

    periodic(
      `rear-leg-${suffix}`,
      "scaleY",
      rearElasticity,
      3
    );

    periodic(
      `rear-leg-${suffix}`,
      "scaleX",
      (f) => 1 / rearElasticity(f),
      3
    );
  }

  // ===========================================================================
  // Facial animation — preserved from revision 4
  // ===========================================================================

  interface Blink {
    start: number;
    closed: number;
    release: number;
    end: number;
  }

  const blinks: Blink[] = [
    {
      start: 32,
      closed: 36,
      release: 37,
      end: 44,
    },
    {
      start: 138,
      closed: 142,
      release: 145,
      end: 153,
    },
    {
      start: 251,
      closed: 255,
      release: 256,
      end: 264,
    },
  ];

  const blinkOpenness = (
    inputFrame: number
  ): number => {
    const f = wrapFrame(inputFrame);

    for (const blink of blinks) {
      if (
        f < blink.start ||
        f > blink.end
      ) {
        continue;
      }

      if (f < blink.closed) {
        const t = clamp(
          (f - blink.start) /
          (blink.closed - blink.start),
          0,
          1
        );

        return (
          1 -
          t * t * (3 - 2 * t)
        );
      }

      if (f <= blink.release) {
        return 0;
      }

      const t = clamp(
        (f - blink.release) /
        (blink.end - blink.release),
        0,
        1
      );

      return (
        1 -
        Math.pow(1 - t, 2.8)
      );
    }

    return 1;
  };

  const blinkAmount = (
    f: number
  ): number =>
    1 - blinkOpenness(f);

  const eyeOpacity = (
    f: number
  ): number =>
    smootherstep(
      (blinkOpenness(f) - 0.15) /
      0.36
    );

  const lidOpacity = (
    f: number
  ): number =>
    1 - eyeOpacity(f);

  const glintOpacity = (
    f: number
  ): number =>
    smootherstep(
      (blinkOpenness(f) - 0.42) /
      0.43
    );

  // ---------------------------------------------------------------------------
  // Curious gaze — unchanged
  // ---------------------------------------------------------------------------

  const gazeInterest = (
    f: number
  ): number =>
    expressionEnvelope(
      f, 39, 61, 79, 101
    );

  const gazeX = (
    f: number
  ): number =>
    clamp(
      2.8 *
        gazeInterest(f) -
      0.65 *
        pleased(f) +
      0.20 *
        wave(f, 1, 0.1),
      -2.8,
      2.8
    );

  const gazeY = (
    f: number
  ): number =>
    clamp(
      -2.8 *
        gazeInterest(f) +
      0.75 *
        pleased(f),
      -2.8,
      0.75
    );

  const eyeExpression = (
    f: number
  ): number =>
    1 +
    0.035 * happy(f) +
    0.12 * curiosity(f) +
    0.045 * delight(f) -
    0.15 * pleased(f);

  for (const [suffix] of SIDES) {
    periodic(
      `eye-${suffix}`,
      "scaleX",
      (f) =>
        1 -
        0.025 * blinkAmount(f) +
        0.025 * curiosity(f) +
        0.035 * pleased(f),
      1
    );

    periodic(
      `eye-${suffix}`,
      "scaleY",
      (f) =>
        lerp(
          0.16,
          eyeExpression(f),
          blinkOpenness(f)
        ),
      1
    );

    periodic(
      `eye-${suffix}`,
      "y",
      (f) =>
        -1 +
        1.8 * blinkAmount(f) -
        0.5 * curiosity(f) +
        0.55 * pleased(f),
      1
    );

    periodic(
      `eye-${suffix}`,
      "opacity",
      eyeOpacity,
      1
    );

    periodic(
      `eye-glints-${suffix}`,
      "opacity",
      glintOpacity,
      1
    );

    periodic(
      `pupil-${suffix}`,
      "x",
      (f) =>
        gazeX(f) *
        blinkOpenness(f),
      2
    );

    periodic(
      `pupil-${suffix}`,
      "y",
      (f) =>
        gazeY(f) *
        blinkOpenness(f),
      2
    );

    periodic(
      `eyelid-${suffix}`,
      "opacity",
      lidOpacity,
      1
    );

    periodic(
      `eyelid-${suffix}`,
      "y",
      (f) =>
        0.5 +
        0.45 * blinkAmount(f),
      1
    );

    periodic(
      `eyelid-${suffix}`,
      "scaleX",
      (f) =>
        1 +
        0.045 * delight(f),
      1
    );
  }

  // ---------------------------------------------------------------------------
  // Eyebrow animation — unchanged
  // ---------------------------------------------------------------------------

  const curiosityBrowL = (
    f: number
  ): number =>
    expressionEnvelope(
      f, 44, 64, 79, 103
    );

  const curiosityBrowR = (
    f: number
  ): number =>
    expressionEnvelope(
      f, 47, 67, 82, 106
    );

  periodic(
    "brow-L",
    "y",
    (f) =>
      -19 -
      0.8 * happy(f) -
      3.0 * curiosityBrowL(f) -
      1.4 * delight(f) +
      2.1 * blinkAmount(f) +
      1.0 * pleased(f),
    1
  );

  periodic(
    "brow-R",
    "y",
    (f) =>
      -19 -
      0.8 * happy(f) -
      6.6 * curiosityBrowR(f) -
      1.4 * delight(f) +
      2.1 * blinkAmount(f) +
      1.0 * pleased(f),
    1
  );

  periodic(
    "brow-L",
    "rotation",
    (f) =>
      -2.0 * happy(f) -
      4.5 * curiosityBrowL(f) -
      2.3 * delight(f) +
      2.0 * pleased(f),
    2
  );

  periodic(
    "brow-R",
    "rotation",
    (f) =>
      2.0 * happy(f) +
      11.0 * curiosityBrowR(f) +
      2.3 * delight(f) -
      2.0 * pleased(f),
    2
  );

  periodic(
    "brow-L",
    "scaleX",
    (f) =>
      1 +
      0.035 * curiosityBrowL(f) +
      0.04 * pleased(f),
    2
  );

  periodic(
    "brow-R",
    "scaleX",
    (f) =>
      1 +
      0.09 * curiosityBrowR(f) +
      0.04 * pleased(f),
    2
  );

  // ---------------------------------------------------------------------------
  // Mouth animation — unchanged
  // ---------------------------------------------------------------------------

  const curiousMouthAmount = (
    f: number
  ): number =>
    smootherstep(
      (curiosity(f) - 0.12) /
      0.76
    );

  const softSmileAmount = (
    f: number
  ): number =>
    smootherstep(
      (pleased(f) - 0.12) /
      0.76
    );

  const openSmileAmount = (
    f: number
  ): number =>
    clamp(
      1 -
      curiousMouthAmount(f) -
      softSmileAmount(f),
      0,
      1
    );

  periodic(
    "mouth",
    "y",
    (f) =>
      18 -
      0.25 * happy(f) -
      0.55 * delight(f) -
      0.7 * pleased(f) +
      0.8 * curiosity(f),
    2
  );

  periodic(
    "mouth",
    "scaleX",
    (f) =>
      1 +
      0.065 * happy(f) +
      0.12 * delight(f) +
      0.05 * pleased(f),
    2
  );

  periodic(
    "mouth",
    "scaleY",
    (f) =>
      1 +
      0.07 * happy(f) +
      0.15 * delight(f),
    2
  );

  periodic(
    "smile-open",
    "opacity",
    openSmileAmount,
    1
  );

  periodic(
    "smile-open",
    "scaleX",
    (f) =>
      1 -
      0.36 * curiousMouthAmount(f) -
      0.04 * softSmileAmount(f),
    1
  );

  periodic(
    "smile-open",
    "scaleY",
    (f) =>
      1 -
      0.40 * curiousMouthAmount(f) -
      0.74 * softSmileAmount(f),
    1
  );

  periodic(
    "mouth-tongue",
    "opacity",
    (f) =>
      clamp(
        1 -
        0.72 * curiousMouthAmount(f) -
        0.85 * softSmileAmount(f),
        0,
        1
      ),
    1
  );

  periodic(
    "mouth-curious",
    "opacity",
    curiousMouthAmount,
    1
  );

  periodic(
    "mouth-curious",
    "scaleX",
    (f) =>
      0.72 +
      0.28 * curiousMouthAmount(f),
    1
  );

  periodic(
    "mouth-curious",
    "scaleY",
    (f) =>
      0.66 +
      0.34 * curiousMouthAmount(f) +
      0.035 *
        curiosity(f) *
        wave(f, 3, 0.7),
    1
  );

  periodic(
    "smile-soft",
    "opacity",
    softSmileAmount,
    1
  );

  periodic(
    "smile-soft",
    "scaleX",
    (f) =>
      0.9 +
      0.16 * softSmileAmount(f),
    1
  );

  periodic(
    "smile-soft",
    "scaleY",
    (f) =>
      0.8 +
      0.2 * softSmileAmount(f),
    1
  );

  // ---------------------------------------------------------------------------
  // Cheek animation — unchanged
  // ---------------------------------------------------------------------------

  for (const [suffix] of SIDES) {
    periodic(
      `cheek-rig-${suffix}`,
      "y",
      (f) =>
        14 -
        0.55 * happy(f) +
        0.45 * curiosity(f) -
        1.25 * delight(f) -
        1.7 * pleased(f) -
        1.15 * blinkAmount(f),
      1
    );

    periodic(
      `cheek-rig-${suffix}`,
      "scaleX",
      (f) =>
        1 +
        0.025 * happy(f) -
        0.045 * curiosity(f) +
        0.055 * delight(f) +
        0.04 * pleased(f),
      2
    );

    periodic(
      `cheek-rig-${suffix}`,
      "scaleY",
      (f) =>
        1 +
        0.035 * happy(f) -
        0.035 * curiosity(f) +
        0.075 * delight(f) +
        0.085 * pleased(f) +
        0.05 * blinkAmount(f),
      1
    );

    periodic(
      `cheek-core-${suffix}`,
      "opacity",
      (f) =>
        clamp(
          0.71 +
          0.04 * happy(f) -
          0.06 * curiosity(f) +
          0.12 * delight(f) +
          0.11 * pleased(f) +
          0.045 * blinkAmount(f),
          0,
          1
        ),
      2
    );
  }

  // ---------------------------------------------------------------------------
  // Ground shadow response — unchanged
  // ---------------------------------------------------------------------------

  const altitude = (
    f: number
  ): number =>
    clamp(
      (-hoverY(f) + 8) / 24,
      0,
      1
    );

  periodic(
    "shadow",
    "x",
    (f) => hoverX(f) * 0.61,
    3
  );

  periodic(
    "shadow",
    "scaleX",
    (f) =>
      0.84 +
      altitude(f) * 0.32,
    3
  );

  periodic(
    "shadow",
    "scaleY",
    (f) =>
      0.80 +
      altitude(f) * 0.28,
    3
  );

  periodic(
    "shadow",
    "opacity",
    (f) =>
      0.96 -
      altitude(f) * 0.48,
    3
  );

  // ===========================================================================
  // Validation and static pose synchronization
  // ===========================================================================

  const poseProperties = new Set<string>([
    "x",
    "y",
    "rotation",
    "scaleX",
    "scaleY",
    "opacity",
  ]);

  const groupMap = new Map(
    groups.map((group) => [
      group.id,
      group,
    ])
  );

  const shapeMap = new Map(
    shapes.map((shape) => [
      shape.id,
      shape,
    ])
  );

  // ---------------------------------------------------------------------------
  // Hierarchy validation
  // ---------------------------------------------------------------------------

  const characterIds = new Set<string>();

  for (const group of groups) {
    if (!group.id.startsWith("bee-")) {
      continue;
    }

    if (characterIds.has(group.id)) {
      throw new Error(
        `Duplicate bee group id: ${group.id}`
      );
    }

    characterIds.add(group.id);

    if (
      group.parent &&
      group.parent !== "root" &&
      !groupMap.has(group.parent)
    ) {
      throw new Error(
        `Unknown bee group parent: ${group.parent}`
      );
    }

    if (
      group.clipBy &&
      !shapeMap.has(group.clipBy)
    ) {
      throw new Error(
        `Unknown bee clip source: ${group.clipBy}`
      );
    }

    if (
      !Number.isFinite(group.x) ||
      !Number.isFinite(group.y)
    ) {
      throw new Error(
        `Invalid bee group position: ${group.id}`
      );
    }
  }

  for (const shape of shapes) {
    if (!shape.id.startsWith("bee-")) {
      continue;
    }

    if (characterIds.has(shape.id)) {
      throw new Error(
        `Duplicate bee shape id: ${shape.id}`
      );
    }

    characterIds.add(shape.id);

    if (
      shape.parent &&
      shape.parent !== "root" &&
      !groupMap.has(shape.parent)
    ) {
      throw new Error(
        `Unknown bee shape parent: ${shape.parent}`
      );
    }

    if (
      shape.clipBy &&
      !shapeMap.has(shape.clipBy)
    ) {
      throw new Error(
        `Unknown bee shape clip source: ${shape.clipBy}`
      );
    }

    if (
      !Number.isFinite(shape.x) ||
      !Number.isFinite(shape.y)
    ) {
      throw new Error(
        `Invalid bee shape position: ${shape.id}`
      );
    }

    if (shape.points) {
      for (const point of shape.points) {
        if (
          !Number.isFinite(point.x) ||
          !Number.isFinite(point.y)
        ) {
          throw new Error(
            `Invalid bee path point: ${shape.id}`
          );
        }

        if (
          point.cubic &&
          point.radius !== undefined
        ) {
          throw new Error(
            `Mixed cubic and radius vertex: ${shape.id}`
          );
        }

        if (point.cubic) {
          const values = [
            point.cubic.rotation,
            point.cubic.distance,
            point.cubic.inDistance,
            point.cubic.outDistance,
            point.cubic.inRotation,
          ];

          for (const value of values) {
            if (
              value !== undefined &&
              !Number.isFinite(value)
            ) {
              throw new Error(
                `Invalid bee cubic handle: ${shape.id}`
              );
            }
          }

          const distances = [
            point.cubic.distance,
            point.cubic.inDistance,
            point.cubic.outDistance,
          ];

          for (const distance of distances) {
            if (
              distance !== undefined &&
              distance < 0
            ) {
              throw new Error(
                `Negative bee cubic distance: ${shape.id}`
              );
            }
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Organic limb validation
  //
  // Verify construction invariants:
  // - one closed cubic outline
  // - matching fill and mask
  // - parent is abdomen
  // - paint clipped to the limb
  // - contact shadows belong to the abdomen
  //
  // These checks establish structural consistency, not rendered quality.
  // ---------------------------------------------------------------------------

  for (const placement of limbPlacements) {
    for (const [suffix, side] of SIDES) {
      const name =
        `${placement.prefix}-${suffix}`;

      const limb = groupMap.get(
        id(name)
      );

      if (
        !limb ||
        limb.parent !== id("abdomen")
      ) {
        throw new Error(
          `Invalid organic limb root: ${name}`
        );
      }

      if (
        limb.x !== side * placement.x ||
        limb.y !== placement.y
      ) {
        throw new Error(
          `Unexpected organic limb pivot: ${name}`
        );
      }

      const silhouette = shapeMap.get(
        id(`${name}-outline`)
      );

      const base = shapeMap.get(
        id(`${name}-base`)
      );

      const clip = shapeMap.get(
        id(`${name}-mask`)
      );

      const paint = groupMap.get(
        id(`${name}-paint`)
      );

      if (
        !silhouette ||
        silhouette.type !== "polygon" ||
        silhouette.closed === false ||
        !silhouette.points ||
        silhouette.points.length < 6
      ) {
        throw new Error(
          `Missing organic limb silhouette: ${name}`
        );
      }

      if (
        !base ||
        !base.points ||
        !clip ||
        !clip.points
      ) {
        throw new Error(
          `Missing organic limb base or mask: ${name}`
        );
      }

      if (
        JSON.stringify(base.points) !==
          JSON.stringify(silhouette.points) ||
        JSON.stringify(clip.points) !==
          JSON.stringify(silhouette.points)
      ) {
        throw new Error(
          `Inconsistent limb geometry: ${name}`
        );
      }

      for (const point of silhouette.points) {
        if (!point.cubic) {
          throw new Error(
            `Non-cubic organic limb vertex: ${name}`
          );
        }
      }

      if (
        !paint ||
        paint.clipBy !== id(`${name}-mask`)
      ) {
        throw new Error(
          `Invalid organic limb paint clip: ${name}`
        );
      }

      for (const shadowSuffix of [
        "contact-ambient",
        "contact-core",
      ]) {
        const shadow = shapeMap.get(
          id(`${name}-${shadowSuffix}`)
        );

        if (
          !shadow ||
          shadow.parent !== id("abdomen-paint")
        ) {
          throw new Error(
            `Invalid abdomen contact shadow: ${name}`
          );
        }
      }

      // No animated translations are allowed on limb roots.

      const hasRootTranslation = tracks.some(
        (track) =>
          track.target === id(name) &&
          (
            track.property === "x" ||
            track.property === "y"
          )
      );

      if (hasRootTranslation) {
        throw new Error(
          `Animated organic limb root: ${name}`
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Track validation and initial pose synchronization
  // ---------------------------------------------------------------------------

  const registeredTracks = new Set<string>();

  for (const track of tracks) {
    const trackId =
      `${track.target}:${track.property}`;

    if (registeredTracks.has(trackId)) {
      throw new Error(
        `Duplicate bee animation track: ${trackId}`
      );
    }

    registeredTracks.add(trackId);

    const target: Pose | undefined =
      groupMap.get(track.target) ??
      shapeMap.get(track.target);

    if (!target) {
      throw new Error(
        `Unknown bee animation target: ${track.target}`
      );
    }

    const keyframes = track.keyframes;

    if (keyframes.length < 2) {
      throw new Error(
        `Insufficient bee keyframes: ${trackId}`
      );
    }

    const first = keyframes[0];

    const last =
      keyframes[keyframes.length - 1];

    if (
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Invalid bee loop boundaries: ${trackId}`
      );
    }

    if (first.value !== last.value) {
      throw new Error(
        `Discontinuous bee loop: ${trackId}`
      );
    }

    let previous = -1;

    for (const keyframe of keyframes) {
      if (
        !Number.isInteger(keyframe.frame) ||
        keyframe.frame < 0 ||
        keyframe.frame > duration ||
        keyframe.frame <= previous ||
        keyframe.value === undefined ||
        !Number.isFinite(keyframe.value)
      ) {
        throw new Error(
          `Invalid bee keyframe: ${trackId}`
        );
      }

      if (
        track.property === "opacity" &&
        (
          keyframe.value < 0 ||
          keyframe.value > 1
        )
      ) {
        throw new Error(
          `Invalid bee opacity: ${trackId}`
        );
      }

      if (
        (
          track.property === "scaleX" ||
          track.property === "scaleY"
        ) &&
        keyframe.value <= 0
      ) {
        throw new Error(
          `Invalid bee scale: ${trackId}`
        );
      }

      previous = keyframe.frame;
    }

    if (
      poseProperties.has(track.property) &&
      first.value !== undefined
    ) {
      target[
        track.property as keyof Pose
      ] = first.value;
    }
  }

  // ---------------------------------------------------------------------------
  // Synchronized blink validation
  // ---------------------------------------------------------------------------

  const validateMatchingTracks = (
    left: string,
    right: string,
    property: TrackSpec["property"]
  ): void => {
    const a = tracks.find(
      (track) =>
        track.target === id(left) &&
        track.property === property
    );

    const b = tracks.find(
      (track) =>
        track.target === id(right) &&
        track.property === property
    );

    if (
      !a ||
      !b ||
      a.keyframes.length !== b.keyframes.length
    ) {
      throw new Error(
        `Mismatched bee eye tracks: ${property}`
      );
    }

    for (
      let i = 0;
      i < a.keyframes.length;
      i++
    ) {
      const ka = a.keyframes[i];
      const kb = b.keyframes[i];

      if (
        ka.frame !== kb.frame ||
        ka.value !== kb.value
      ) {
        throw new Error(
          `Unsynchronized bee blink: ${property}`
        );
      }
    }
  };

  validateMatchingTracks(
    "eye-L",
    "eye-R",
    "opacity"
  );

  validateMatchingTracks(
    "eye-L",
    "eye-R",
    "scaleY"
  );

  validateMatchingTracks(
    "eyelid-L",
    "eyelid-R",
    "opacity"
  );

  validateMatchingTracks(
    "eye-glints-L",
    "eye-glints-R",
    "opacity"
  );

  // ---------------------------------------------------------------------------
  // Preserve all four revision 4 expression states.
  //
  // The checks below use the base timeline.
  // Exact screenshot times depend on playback speed.
  // ---------------------------------------------------------------------------

  if (
    happy(18) < 0.99 ||
    openSmileAmount(18) < 0.99 ||
    blinkOpenness(18) < 0.99
  ) {
    throw new Error(
      "Invalid bee happy expression at frame 18"
    );
  }

  if (
    curiosity(72) < 0.99 ||
    curiousMouthAmount(72) < 0.99 ||
    gazeY(72) > -2
  ) {
    throw new Error(
      "Invalid bee curious expression at frame 72"
    );
  }

  if (
    blinkOpenness(144) !== 0 ||
    eyeOpacity(144) !== 0 ||
    lidOpacity(144) !== 1
  ) {
    throw new Error(
      "Invalid bee closed-eye expression at frame 144"
    );
  }

  if (
    pleased(216) < 0.99 ||
    softSmileAmount(216) < 0.99 ||
    blinkOpenness(216) < 0.99
  ) {
    throw new Error(
      "Invalid bee soft smile at frame 216"
    );
  }

  // ---------------------------------------------------------------------------
  // Verify emitted expression keys at the default playback speed.
  // These checks prevent accidental retiming of previously approved poses.
  // ---------------------------------------------------------------------------

  if (duration === BASE) {
    const checkKey = (
      target: string,
      property: TrackSpec["property"],
      frame: number,
      expected: number
    ): void => {
      const track = tracks.find(
        (item) =>
          item.target === id(target) &&
          item.property === property
      );

      const key = track?.keyframes.find(
        (item) => item.frame === frame
      );

      if (
        !key ||
        key.value === undefined ||
        Math.abs(key.value - expected) >
          0.0001
      ) {
        throw new Error(
          `Unexpected bee expression key: ` +
          `${target}:${property}:${frame}`
        );
      }
    };

    checkKey(
      "smile-open",
      "opacity",
      18,
      1
    );

    checkKey(
      "mouth-curious",
      "opacity",
      72,
      1
    );

    checkKey(
      "eye-L",
      "opacity",
      144,
      0
    );

    checkKey(
      "eye-R",
      "opacity",
      144,
      0
    );

    checkKey(
      "eyelid-L",
      "opacity",
      144,
      1
    );

    checkKey(
      "eyelid-R",
      "opacity",
      144,
      1
    );

    checkKey(
      "smile-soft",
      "opacity",
      216,
      1
    );
  }

  // ---------------------------------------------------------------------------
  // Register animation
  //
  // Revision 5 preserves the approved flight and facial animation.
  //
  // The only intentional visual redesign is the six organic limbs
  // and their body-side contact shadows.
  //
  // The complete runtime rendering still needs inspection for:
  // - remaining narrow spots in the limb silhouettes
  // - excessive overlap between front and middle legs
  // - contact shadow visibility on both light and dark themes
  // - limb attachment throughout the complete animation
  // ---------------------------------------------------------------------------

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
