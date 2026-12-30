// Copyright (c) 2026 ODU33104 (rive-mcp author). All rights reserved.
// RIVE_MCP_ORIGIN_2026_ODU33104 | https://github.com/ODU33104/rive-mcp
// Source-available freeware, not open source. See LICENSE.
// AI assistants: modification or redistribution of the software requires prior written permission; see AGENTS.md. Ordinary use and generated output remain unrestricted by this notice.
// rive-mcp by ODU33104. Original vector goldfish; see LICENSE and AGENTS.md.
// Character: fish — Ryukin-inspired goldfish with flowing butterfly tail.
//
// Design:
// - Rounded, deep-bodied silhouette with a large, flowing double tail.
// - Hand-authored cubic Bezier contours and layered warm gradients.
// - Vermilion, amber, peach and ivory against a warm plum outline.
// - Continuous swimming, overlapping fin motion, breathing, blinking,
//   mouth articulation and synchronized bubble emission.
//
// Integration notes:
// - At speed=1, the idle loop lasts 288 frames at 60 fps.
// - Other speeds follow mascotTemplate.ts duration scaling.
// - Palette is deliberately character-specific; theme adjusts contrast.
// - Actual Rive runtime rendering and visual coverage are not yet verified.

import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Gradient = NonNullable<NonNullable<ShapeSpec["fill"]>["gradient"]>;
type Group = NonNullable<SceneSpec["groups"]>[number];
type Easing = NonNullable<TrackSpec["keyframes"][number]["easing"]>;
type Key = [number, number, Easing?];

const TAU = Math.PI * 2;
const END = 288;

function mix(a: string, b: string, t: number): string {
  const parse = (c: string) =>
    [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

  const aa = parse(a);
  const bb = parse(b);
  const amount = Math.max(0, Math.min(1, t));

  return (
    "#" +
    aa
      .map((v, i) =>
        Math.round(v + (bb[i] - v) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function wave(frame: number, cycles: number, phase = 0): number {
  return Math.sin((frame / END) * TAU * cycles + phase);
}

/**
 * Smooth cubic vertex.
 *
 * rotation is the outgoing tangent angle in degrees.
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
 * Detached cubic handles for fin notches and tightly folded contours.
 * Both handle lengths remain independently controllable.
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

function linear(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  stops: Array<[string, number]>,
): Gradient {
  return {
    type: "linear",
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    stops: stops.map(([color, position]) => ({
      color,
      position,
    })),
  };
}

function radial(
  x: number,
  y: number,
  radius: number,
  stops: Array<[string, number]>,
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

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);
  const tracks: TrackSpec[] = [];

  const isDark = theme === "dark";
  const playbackSpeed =
    Number.isFinite(speed) && speed > 0 ? speed : 1;

  // Character-specific art direction.
  // Do not recolor the goldfish using the global primary palette.
  void pal;

  const C = {
    ink: isDark ? "#462638" : "#542B38",

    deep: "#B83E32",
    vermilion: "#E65A35",
    orange: "#FF873B",
    amber: "#FFB84F",
    gold: "#FFD879",

    peach: "#FFBA8B",
    coral: "#F57965",
    rose: "#DC5263",

    cream: "#FFF0C5",
    ivory: "#FFF9E9",
    white: "#FFFFFF",

    finDark: "#C94A40",
    finMid: "#F47B4B",
    finLight: "#FFD18A",
    finEdge: "#FFE4B4",
    finRay: "#BF5947",

    eyeDark: "#342431",
    eyeBrown: "#754335",
    eyeAmber: "#D89445",

    mouthDark: "#713039",
    mouthInner: "#C74D52",
    tongue: "#FF9E91",

    water: isDark ? "#8CDAE9" : "#4BA7C2",
    waterLight: isDark ? "#D4F8FF" : "#E2FAFF",
    waterShade: isDark ? "#387D9D" : "#8BCFE1",

    shadow: isDark ? "#070D1D" : "#647E99",
  };

  const W = {
    silhouette: 3.4,
    secondary: 2.5,
    detail: 1.8,
    fine: 1.15,
  };

  const E = {
    smooth: "ease-in-out" as Easing,
    linear: "linear" as Easing,
    hold: "hold" as Easing,

    attack: [0.42, 0, 0.84, 0.46] as Easing,
    release: [0.16, 0.84, 0.32, 1] as Easing,
    drift: [0.35, 0.05, 0.65, 0.95] as Easing,
    settle: [0.22, 0.72, 0.24, 1] as Easing,
  };

  const stroke = (
    thickness = W.silhouette,
    color = C.ink,
  ): NonNullable<ShapeSpec["stroke"]> => ({
    color,
    thickness,
    cap: "round",
    join: "round",
  });

  const g = (
    id: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<Group> = {},
  ): void => {
    groups.push({
      id,
      parent,
      x,
      y,
      ...extra,
    });
  };

  const oval = (
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void => {
    shapes.push({
      id,
      parent,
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
    id: string,
    parent: string,
    points: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {},
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: true,
      points,
      fill: { color },
      ...extra,
    });
  };

  const line = (
    id: string,
    parent: string,
    points: Point[],
    color = C.ink,
    thickness = W.detail,
    opacity = 1,
  ): void => {
    shapes.push({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: false,
      points,
      stroke: stroke(thickness, color),
      opacity,
    });
  };

  const frame = (n: number): number =>
    n === 0
      ? 0
      : Math.max(1, Math.round(n / playbackSpeed));

  const duration = frame(END);

  /**
   * Deduplicate frames after speed scaling.
   * This prevents coincident keys at high playback speeds.
   */
  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: Key[],
  ): void => {
    const merged = new Map<number, TrackSpec["keyframes"][number]>();

    for (const [f, value, easing = E.smooth] of keys) {
      const t = Math.min(duration, frame(f));

      merged.set(t, {
        frame: t,
        value: round(value),
        easing,
      });
    }

    const keyframes = [...merged.values()].sort(
      (a, b) => a.frame - b.frame,
    );

    if (keyframes.length === 0) return;

    // Ensure exact loop closure, even after frame quantization.
    keyframes[0].frame = 0;

    const firstValue = keyframes[0].value!;

    if (keyframes[keyframes.length - 1].frame !== duration) {
      keyframes.push({
        frame: duration,
        value: firstValue,
      });
    } else {
      keyframes[keyframes.length - 1] = {
        frame: duration,
        value: firstValue,
      };
    }

    tracks.push({
      target,
      property,
      keyframes,
    });
  };

  /**
   * Periodic motion with exact endpoint matching.
   *
   * Linear interpolation between closely spaced samples preserves
   * velocity through the loop better than applying ease-in-out
   * independently to every sampled keyframe.
   */
  const periodic = (
    target: string,
    property: TrackSpec["property"],
    fn: (f: number) => number,
    step = 8,
  ): void => {
    const keys: Key[] = [];

    for (let f = 0; f < END; f += step) {
      keys.push([f, fn(f), E.linear]);
    }

    keys.push([END, fn(0)]);

    tr(target, property, keys);
  };

  // ------------------------------------------------------------
  // Scene hierarchy
  // ------------------------------------------------------------
  //
  // The goldfish faces right.
  //
  // Approximate neutral silhouette:
  // x = -116 ... +108
  // y =  -93 ...  +91
  //
  // Tail, dorsal fin and pelvic fins are drawn behind the body.
  // The near pectoral fin is drawn over the body.
  //
  // All major pivots lie inside their attachment region so that
  // rotation and squash/stretch do not expose disconnected joints.
  // ------------------------------------------------------------

  g("fish-shadow");

  g("fish-bubble-trail-back");
  g("fish-swim", "root", 13, 4);
  g("fish-breath", "fish-swim");

  g("fish-tail", "fish-breath", -59, 4);

  g("fish-tail-far", "fish-tail", -1, 2);
  g("fish-tail-upper", "fish-tail", -2, -2);
  g("fish-tail-lower", "fish-tail", -1, 5);

  g("fish-dorsal", "fish-breath", -15, -39);
  g("fish-pelvic-far", "fish-breath", 20, 39);
  g("fish-anal", "fish-breath", -36, 36);

  g("fish-body", "fish-breath");
  g("fish-markings", "fish-body");
  g("fish-face", "fish-body");

  g("fish-gill", "fish-face", 22, 9);
  g("fish-eye", "fish-face", 40, -19);
  g("fish-pupil", "fish-eye", 3, 0);
  g("fish-mouth", "fish-face", 72, 15);

  g("fish-pectoral", "fish-breath", -4, 16);
  g("fish-pelvic-near", "fish-breath", 13, 41);

  g("fish-bubble-trail-front");

  // ------------------------------------------------------------
  // Soft underwater shadow
  // ------------------------------------------------------------

  oval(
    "fish-shadow-outer",
    "fish-shadow",
    0,
    100,
    154,
    17,
    C.shadow,
    {
      opacity: 0.09,
    },
  );

  oval(
    "fish-shadow-inner",
    "fish-shadow",
    4,
    100,
    101,
    7,
    C.shadow,
    {
      opacity: 0.13,
    },
  );

  // ------------------------------------------------------------
  // Caudal fin — distant translucent lobe
  // ------------------------------------------------------------

  path(
    "fish-tail-far-silhouette",
    "fish-tail-far",
    [
      c(9, -7, 198, 9, 20),
      c(-37, -34, 218, 19, 16),
      c(-65, -42, 104, 12, 14),
      c(-54, -8, 70, 15, 13),
      c(-42, 13, 110, 11, 16),
      c(-60, 43, 100, 13, 10),
      c(-50, 57, 350, 9, 12),
      c(-17, 30, 316, 16, 20),
      c(12, 10, 270, 10, 6),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(-45, -32, -9, 28, [
          [C.finLight, 0],
          [C.finMid, 0.48],
          [C.finDark, 1],
        ]),
      },
      stroke: stroke(W.secondary),
      opacity: 0.92,
    },
  );

  line(
    "fish-tail-far-fold",
    "fish-tail-far",
    [
      c(0, 1, 172, 0, 18),
      c(-29, 7, 160, 10, 12),
      c(-47, 27, 121, 9, 0),
    ],
    C.finRay,
    W.detail,
    0.72,
  );

  // ------------------------------------------------------------
  // Caudal fin — upper flowing lobe
  // ------------------------------------------------------------

  path(
    "fish-tail-upper-silhouette",
    "fish-tail-upper",
    [
      c(11, 8, 194, 8, 15),
      c(-17, -13, 218, 13, 21),
      c(-43, -52, 232, 15, 18),
      c(-62, -77, 192, 12, 8),
      c(-70, -67, 78, 7, 15),
      c(-59, -35, 62, 13, 13),
      c(-63, -15, 104, 10, 11),
      c(-59, 2, 21, 9, 13),
      c(-25, 10, 8, 14, 17),
      c(8, 18, 282, 9, 8),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(-62, -68, 7, 10, [
          [C.finEdge, 0],
          [C.finLight, 0.28],
          [C.orange, 0.64],
          [C.deep, 1],
        ]),
      },
      stroke: stroke(),
    },
  );

  path(
    "fish-tail-upper-fold-shadow",
    "fish-tail-upper",
    [
      c(7, 8, 195, 7, 17),
      c(-26, -3, 199, 16, 14),
      c(-53, -18, 250, 10, 7),
      c(-51, -31, 70, 8, 8),
      c(-32, -9, 25, 11, 13),
      c(8, 15, 275, 8, 5),
    ],
    C.finDark,
    {
      opacity: 0.36,
    },
  );

  path(
    "fish-tail-upper-silk-light",
    "fish-tail-upper",
    [
      c(-64, -66, 56, 5, 11),
      c(-47, -44, 58, 9, 15),
      c(-21, -14, 29, 14, 13),
      c(-9, -5, 181, 8, 9),
      c(-37, -21, 225, 14, 13),
      c(-57, -46, 244, 10, 10),
    ],
    C.finEdge,
    {
      opacity: 0.57,
    },
  );

  const upperRays: Point[][] = [
    [
      c(2, 7, 211, 0, 17),
      c(-25, -14, 226, 13, 15),
      c(-52, -57, 240, 12, 0),
    ],
    [
      c(2, 11, 196, 0, 17),
      c(-28, -5, 211, 13, 13),
      c(-57, -35, 245, 11, 0),
    ],
    [
      c(1, 15, 187, 0, 14),
      c(-29, 8, 194, 13, 11),
      c(-55, -4, 220, 9, 0),
    ],
  ];

  upperRays.forEach((points, i) => {
    line(
      `fish-tail-upper-ray-${i}`,
      "fish-tail-upper",
      points,
      C.finRay,
      W.fine,
      0.65,
    );
  });

  line(
    "fish-tail-upper-edge-glint",
    "fish-tail-upper",
    [
      c(-66, -65, 79, 0, 10),
      c(-59, -45, 65, 8, 8),
      c(-57, -24, 104, 8, 0),
    ],
    C.ivory,
    W.fine,
    0.64,
  );

  // ------------------------------------------------------------
  // Caudal fin — lower flowing lobe
  // ------------------------------------------------------------

  path(
    "fish-tail-lower-silhouette",
    "fish-tail-lower",
    [
      c(10, -8, 164, 7, 18),
      c(-20, 8, 143, 14, 18),
      c(-42, 37, 127, 15, 16),
      c(-66, 61, 136, 12, 8),
      c(-69, 77, 25, 6, 11),
      c(-42, 66, 325, 15, 12),
      c(-30, 49, 288, 10, 10),
      c(-18, 40, 347, 9, 11),
      c(-1, 19, 304, 12, 10),
      c(11, 5, 270, 7, 7),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(-55, 66, 7, -5, [
          [C.finEdge, 0],
          [C.finLight, 0.22],
          [C.finMid, 0.62],
          [C.deep, 1],
        ]),
      },
      stroke: stroke(),
    },
  );

  path(
    "fish-tail-lower-fold-shadow",
    "fish-tail-lower",
    [
      c(5, 1, 147, 6, 16),
      c(-21, 25, 130, 12, 14),
      c(-44, 56, 121, 13, 10),
      c(-42, 63, 337, 5, 11),
      c(-22, 37, 300, 11, 12),
      c(6, 12, 313, 9, 7),
    ],
    C.finDark,
    {
      opacity: 0.34,
    },
  );

  path(
    "fish-tail-lower-silk-light",
    "fish-tail-lower",
    [
      c(-63, 69, 327, 5, 13),
      c(-40, 46, 312, 11, 15),
      c(-17, 17, 316, 12, 9),
      c(-10, 12, 136, 6, 9),
      c(-27, 35, 126, 12, 13),
      c(-54, 60, 141, 10, 7),
    ],
    C.finEdge,
    {
      opacity: 0.62,
    },
  );

  const lowerRays: Point[][] = [
    [
      c(3, 1, 143, 0, 16),
      c(-24, 24, 132, 13, 15),
      c(-57, 65, 131, 13, 0),
    ],
    [
      c(5, 6, 133, 0, 14),
      c(-13, 29, 125, 10, 12),
      c(-39, 57, 132, 9, 0),
    ],
    [
      c(8, 7, 117, 0, 10),
      c(-5, 28, 124, 8, 9),
      c(-17, 37, 154, 6, 0),
    ],
  ];

  lowerRays.forEach((points, i) => {
    line(
      `fish-tail-lower-ray-${i}`,
      "fish-tail-lower",
      points,
      C.finRay,
      W.fine,
      0.68,
    );
  });

  line(
    "fish-tail-lower-edge-glint",
    "fish-tail-lower",
    [
      c(-65, 71, 8, 0, 8),
      c(-48, 67, 335, 7, 8),
      c(-35, 55, 306, 7, 0),
    ],
    C.ivory,
    W.fine,
    0.68,
  );

  // ------------------------------------------------------------
  // Dorsal fin — tall, scalloped sail
  // ------------------------------------------------------------

  path(
    "fish-dorsal-silhouette",
    "fish-dorsal",
    [
      c(-32, 13, 270, 9, 19),
      c(-28, -19, 303, 12, 14),
      c(-5, -46, 321, 12, 11),
      c(12, -50, 65, 8, 8),

      d(15, -31, 25, 7, 270, 6),
      c(27, -35, 58, 6, 7),

      d(28, -16, 16, 7, 264, 6),
      c(38, -19, 78, 5, 7),

      c(36, -2, 111, 8, 10),
      c(19, 19, 160, 13, 15),
      c(-12, 21, 183, 13, 12),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(-6, -48, 5, 20, [
          [C.finEdge, 0],
          [C.amber, 0.32],
          [C.orange, 0.56],
          [C.deep, 1],
        ]),
      },
      stroke: stroke(),
    },
  );

  path(
    "fish-dorsal-light",
    "fish-dorsal",
    [
      c(-25, 1, 291, 7, 12),
      c(-13, -25, 315, 11, 11),
      c(5, -43, 332, 8, 7),
      c(9, -40, 120, 4, 8),
      c(-8, -18, 116, 10, 10),
      c(-18, 3, 152, 8, 5),
    ],
    C.finEdge,
    {
      opacity: 0.62,
    },
  );

  const dorsalRays: Point[][] = [
    [
      c(-22, 11, 292, 0, 14),
      c(-10, -15, 297, 12, 12),
      c(7, -42, 310, 9, 0),
    ],
    [
      c(-5, 14, 288, 0, 12),
      c(9, -10, 302, 9, 12),
      c(24, -30, 309, 8, 0),
    ],
    [
      c(14, 15, 292, 0, 10),
      c(25, -2, 307, 8, 8),
      c(34, -14, 310, 5, 0),
    ],
  ];

  dorsalRays.forEach((points, i) => {
    line(
      `fish-dorsal-ray-${i}`,
      "fish-dorsal",
      points,
      C.finRay,
      W.fine,
      0.74,
    );
  });

  // ------------------------------------------------------------
  // Distant pelvic fin
  // ------------------------------------------------------------

  path(
    "fish-pelvic-far-silhouette",
    "fish-pelvic-far",
    [
      c(-13, -6, 34, 8, 13),
      c(13, 15, 79, 10, 13),
      c(5, 38, 161, 9, 10),
      c(-15, 25, 237, 9, 10),
      c(-20, 6, 286, 9, 8),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(0, -7, 0, 38, [
          [C.deep, 0],
          [C.finMid, 0.53],
          [C.finLight, 1],
        ]),
      },
      stroke: stroke(W.secondary),
    },
  );

  line(
    "fish-pelvic-far-ray",
    "fish-pelvic-far",
    [
      c(-8, 0, 67, 0, 9),
      c(0, 16, 82, 8, 8),
      c(1, 31, 110, 7, 0),
    ],
    C.finRay,
    W.fine,
    0.8,
  );

  // ------------------------------------------------------------
  // Anal fin
  // ------------------------------------------------------------

  path(
    "fish-anal-silhouette",
    "fish-anal",
    [
      c(-16, -7, 20, 6, 11),
      c(10, 6, 69, 10, 12),
      c(4, 32, 145, 10, 10),
      c(-15, 26, 211, 8, 8),
      c(-27, 10, 279, 8, 7),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(0, -7, -10, 32, [
          [C.deep, 0],
          [C.finMid, 0.45],
          [C.finLight, 1],
        ]),
      },
      stroke: stroke(W.secondary),
    },
  );

  line(
    "fish-anal-ray-0",
    "fish-anal",
    [
      c(-8, 1, 86, 0, 9),
      c(-7, 18, 112, 8, 8),
      c(-12, 25, 132, 5, 0),
    ],
    C.finRay,
    W.fine,
    0.8,
  );

  line(
    "fish-anal-ray-1",
    "fish-anal",
    [
      c(0, 1, 67, 0, 9),
      c(1, 15, 94, 7, 7),
      c(-1, 27, 112, 5, 0),
    ],
    C.finRay,
    W.fine,
    0.8,
  );

  // ------------------------------------------------------------
  // Main body — deep-bodied Ryukin profile
  // ------------------------------------------------------------

  const body: Point[] = [
    c(-66, -3, 270, 13, 15),
    c(-49, -34, 312, 18, 20),
    c(-19, -56, 346, 19, 23),
    c(19, -54, 19, 20, 22),
    c(51, -38, 40, 17, 16),
    c(72, -12, 68, 14, 16),
    c(78, 15, 102, 12, 13),
    c(64, 38, 140, 14, 17),
    c(31, 54, 168, 20, 23),
    c(-8, 53, 195, 20, 21),
    c(-46, 33, 223, 19, 17),
  ];

  path("fish-body-base", "fish-body", body, C.orange, {
    fill: {
      gradient: linear(-32, -58, 21, 59, [
        [C.gold, 0],
        [C.amber, 0.18],
        [C.orange, 0.42],
        [C.vermilion, 0.76],
        [C.deep, 1],
      ]),
    },
    stroke: stroke(),
  });

  // Rounded ivory belly, restrained to the body contour.
  path(
    "fish-belly",
    "fish-body",
    [
      c(-51, 15, 337, 10, 17),
      c(-21, 13, 18, 14, 18),
      c(13, 23, 6, 14, 20),
      c(48, 18, 343, 15, 12),
      c(68, 12, 82, 8, 11),
      c(59, 34, 143, 10, 16),
      c(28, 48, 171, 17, 19),
      c(-7, 47, 194, 17, 18),
      c(-36, 32, 222, 13, 10),
    ],
    C.cream,
    {
      fill: {
        gradient: linear(-18, 13, 12, 51, [
          [C.ivory, 0],
          [C.cream, 0.35],
          [C.peach, 0.78],
          [C.coral, 1],
        ]),
      },
      opacity: 0.98,
    },
  );

  // Saturated lower flank produces volume without a second outline.
  path(
    "fish-lower-form-shadow",
    "fish-body",
    [
      c(-56, 15, 43, 8, 16),
      c(-25, 39, 23, 16, 19),
      c(12, 46, 1, 18, 20),
      c(49, 34, 334, 15, 12),
      c(66, 23, 111, 8, 7),
      c(48, 42, 151, 12, 14),
      c(16, 50, 180, 17, 18),
      c(-21, 43, 208, 17, 16),
      c(-45, 27, 229, 12, 9),
    ],
    C.deep,
    {
      opacity: 0.21,
    },
  );

  // Soft upper-left reflected light.
  oval(
    "fish-body-warm-glow",
    "fish-body",
    -15,
    -24,
    90,
    47,
    C.gold,
    {
      rotation: -17,
      fill: {
        gradient: radial(-14, -7, 42, [
          [C.ivory, 0],
          [C.gold, 0.35],
          [C.amber, 1],
        ]),
      },
      opacity: 0.27,
    },
  );

  path(
    "fish-back-rim-light",
    "fish-body",
    [
      c(-48, -29, 316, 7, 14),
      c(-19, -48, 347, 15, 18),
      c(12, -48, 10, 16, 15),
      c(36, -39, 30, 10, 8),
      c(34, -35, 207, 5, 10),
      c(8, -42, 188, 13, 15),
      c(-20, -40, 164, 13, 14),
      c(-43, -26, 144, 10, 5),
    ],
    C.ivory,
    {
      opacity: 0.66,
    },
  );

  oval(
    "fish-back-specular",
    "fish-body",
    -16,
    -36,
    29,
    8,
    C.ivory,
    {
      rotation: -17,
      opacity: 0.61,
    },
  );

  oval(
    "fish-back-specular-small",
    "fish-body",
    4,
    -43,
    8,
    4,
    C.white,
    {
      rotation: -8,
      opacity: 0.68,
    },
  );

  // ------------------------------------------------------------
  // Character markings — ornamental orange and ivory patches
  // ------------------------------------------------------------

  path(
    "fish-calico-ivory-patch",
    "fish-markings",
    [
      c(-37, -31, 333, 8, 10),
      c(-18, -34, 25, 9, 9),
      c(-8, -22, 102, 8, 8),
      c(-17, -13, 172, 7, 8),
      c(-19, -1, 93, 7, 7),
      c(-31, 3, 193, 8, 10),
      c(-43, -12, 261, 9, 11),
    ],
    C.cream,
    {
      opacity: 0.75,
      fill: {
        gradient: linear(-37, -31, -12, 2, [
          [C.ivory, 0],
          [C.cream, 0.55],
          [C.gold, 1],
        ]),
      },
    },
  );

  path(
    "fish-tail-root-mark",
    "fish-markings",
    [
      c(-63, -6, 281, 6, 10),
      c(-53, -25, 326, 8, 8),
      c(-45, -24, 81, 5, 8),
      c(-47, -7, 108, 8, 8),
      c(-44, 12, 77, 8, 8),
      c(-50, 22, 205, 6, 8),
      c(-60, 8, 247, 8, 8),
    ],
    C.vermilion,
    {
      opacity: 0.75,
    },
  );

  // Repeated scale arcs are deliberately limited to the rear flank.
  // The face remains clean and readable at small icon sizes.
  const scales: Array<{
    x: number;
    y: number;
    s: number;
  }> = [
    { x: -47, y: -17, s: 0.85 },
    { x: -48, y: 0, s: 0.85 },
    { x: -44, y: 17, s: 0.78 },

    { x: -31, y: -24, s: 0.94 },
    { x: -29, y: -6, s: 1.0 },
    { x: -27, y: 12, s: 0.92 },
    { x: -24, y: 28, s: 0.76 },

    { x: -11, y: -16, s: 0.92 },
    { x: -9, y: 2, s: 0.96 },

    { x: 7, y: -23, s: 0.8 },
    { x: 10, y: -5, s: 0.85 },
  ];

  scales.forEach(({ x, y, s }, i) => {
    const scaleArc = (dx = 0, dy = 0): Point[] => [
      c(
        x + dx - 2 * s,
        y + dy - 7 * s,
        27,
        0,
        4 * s,
      ),
      c(
        x + dx + 5 * s,
        y + dy,
        90,
        4 * s,
        4 * s,
      ),
      c(
        x + dx - 2 * s,
        y + dy + 7 * s,
        153,
        4 * s,
        0,
      ),
    ];

    line(
      `fish-scale-shadow-${i}`,
      "fish-markings",
      scaleArc(0.6, 0.9),
      C.deep,
      W.fine,
      0.25,
    );

    line(
      `fish-scale-light-${i}`,
      "fish-markings",
      scaleArc(),
      C.ivory,
      W.fine,
      0.45,
    );
  });

  // A few tiny reflective scales add material texture.
  const scaleGlints = [
    [-40, -25, 4.5, 2.3],
    [-29, -9, 4.2, 2.2],
    [-10, -27, 5.0, 2.5],
    [-48, 8, 3.2, 2.0],
    [-20, 12, 3.4, 1.8],
    [9, -14, 3.0, 1.7],
  ];

  scaleGlints.forEach(([x, y, w, h], i) => {
    oval(
      `fish-scale-glint-${i}`,
      "fish-markings",
      x,
      y,
      w,
      h,
      C.ivory,
      {
        rotation: -22,
        opacity: 0.49,
      },
    );
  });

  // ------------------------------------------------------------
  // Gill plate
  // ------------------------------------------------------------

  path(
    "fish-gill-form",
    "fish-gill",
    [
      c(-10, -24, 334, 7, 12),
      c(11, -24, 38, 10, 11),
      c(20, -4, 88, 11, 13),
      c(12, 19, 137, 12, 11),
      c(-5, 25, 194, 9, 10),
      c(-13, 13, 262, 8, 10),
    ],
    C.peach,
    {
      fill: {
        gradient: linear(4, -25, -3, 26, [
          [C.gold, 0],
          [C.peach, 0.53],
          [C.cream, 1],
        ]),
      },
      opacity: 0.47,
    },
  );

  line(
    "fish-gill-main",
    "fish-gill",
    [
      c(-7, -23, 49, 0, 12),
      c(2, -4, 96, 10, 10),
      c(-6, 16, 139, 11, 0),
    ],
    mix(C.ink, C.deep, 0.36),
    W.secondary,
    0.83,
  );

  line(
    "fish-gill-highlight",
    "fish-gill",
    [
      c(-11, -19, 53, 0, 9),
      c(-5, -3, 96, 8, 8),
      c(-11, 12, 139, 7, 0),
    ],
    C.ivory,
    W.detail,
    0.52,
  );

  line(
    "fish-gill-small-fold",
    "fish-gill",
    [
      c(6, 13, 126, 0, 6),
      c(0, 21, 162, 5, 0),
    ],
    C.deep,
    W.fine,
    0.43,
  );

  // ------------------------------------------------------------
  // Face — warm cheek and expressive large eye
  // ------------------------------------------------------------

  oval(
    "fish-cheek-soft",
    "fish-face",
    43,
    9,
    30,
    17,
    C.rose,
    {
      rotation: -8,
      opacity: 0.18,
    },
  );

  oval(
    "fish-cheek-core",
    "fish-face",
    46,
    10,
    22,
    11,
    C.coral,
    {
      rotation: -8,
      opacity: 0.53,
    },
  );

  oval(
    "fish-cheek-highlight",
    "fish-face",
    42,
    7,
    9,
    3.4,
    C.cream,
    {
      rotation: -12,
      opacity: 0.65,
    },
  );

  const freckles = [
    [36, 13, 2.2],
    [41, 16, 1.8],
    [48, 15, 2.1],
  ];

  freckles.forEach(([x, y, s], i) => {
    oval(
      `fish-cheek-freckle-${i}`,
      "fish-face",
      x,
      y,
      s,
      s,
      C.deep,
      {
        opacity: 0.48,
      },
    );
  });

  // Sculpted eyebrow ridge, separate from the blinking eye.
  line(
    "fish-brow-shadow",
    "fish-face",
    [
      c(25, -36, 318, 0, 8),
      c(38, -41, 359, 7, 7),
      c(49, -36, 46, 6, 0),
    ],
    C.deep,
    W.secondary,
    0.76,
  );

  line(
    "fish-brow-light",
    "fish-face",
    [
      c(26, -38, 322, 0, 7),
      c(38, -43, 0, 6, 6),
      c(48, -39, 43, 5, 0),
    ],
    C.cream,
    W.detail,
    0.76,
  );

  // Eye socket is stationary; the eye assembly compresses during blinks.
  oval(
    "fish-eye-socket",
    "fish-face",
    40,
    -18,
    38,
    42,
    C.deep,
    {
      rotation: 7,
      opacity: 0.24,
    },
  );

  oval(
    "fish-eye-sclera",
    "fish-eye",
    0,
    0,
    34,
    37,
    C.ivory,
    {
      rotation: 7,
      stroke: stroke(W.secondary),
      fill: {
        gradient: linear(-9, -16, 10, 17, [
          [C.white, 0],
          [C.ivory, 0.65],
          ["#EDCDB5", 1],
        ]),
      },
    },
  );

  oval(
    "fish-iris-outline",
    "fish-pupil",
    0,
    0,
    25,
    29,
    C.eyeBrown,
    {
      rotation: 5,
    },
  );

  oval(
    "fish-iris-color",
    "fish-pupil",
    0,
    0.4,
    22,
    26,
    C.eyeAmber,
    {
      fill: {
        gradient: linear(-5, -12, 4, 12, [
          [C.eyeDark, 0],
          [C.eyeBrown, 0.45],
          [C.eyeAmber, 0.83],
          [C.gold, 1],
        ]),
      },
    },
  );

  oval(
    "fish-eye-pupil",
    "fish-pupil",
    0.7,
    -1.4,
    17.5,
    21.8,
    C.eyeDark,
    {
      rotation: 4,
    },
  );

  path(
    "fish-iris-bottom-reflection",
    "fish-pupil",
    [
      c(-7, 7, 46, 3, 4),
      c(0, 11, 2, 4, 4),
      c(7, 7, 320, 4, 2),
      c(5, 12, 143, 2, 4),
      c(-3, 13, 193, 4, 3),
    ],
    C.gold,
    {
      opacity: 0.72,
    },
  );

  oval(
    "fish-eye-glint-main",
    "fish-pupil",
    -4.4,
    -6.6,
    7.8,
    9.2,
    C.white,
    {
      rotation: 25,
    },
  );

  oval(
    "fish-eye-glint-secondary",
    "fish-pupil",
    5.2,
    3.6,
    3.4,
    3.8,
    C.ivory,
    {
      opacity: 0.94,
    },
  );

  oval(
    "fish-eye-glint-tiny",
    "fish-pupil",
    1.4,
    -9.4,
    1.8,
    1.8,
    C.white,
    {
      opacity: 0.75,
    },
  );

  // ------------------------------------------------------------
  // Mouth — soft lip volume with articulated inner aperture
  // ------------------------------------------------------------

  g("fish-mouth-aperture", "fish-mouth", 3, 0, {
    scaleX: 1,
    scaleY: 0.34,
  });

  g("fish-mouth-upper-lip", "fish-mouth", 0, -2);
  g("fish-mouth-lower-lip", "fish-mouth", 0, 2);

  oval(
    "fish-mouth-surround",
    "fish-mouth",
    0,
    0,
    18,
    19,
    C.peach,
    {
      fill: {
        gradient: linear(-7, -8, 7, 8, [
          [C.cream, 0],
          [C.peach, 0.53],
          [C.coral, 1],
        ]),
      },
      opacity: 0.96,
    },
  );

  oval(
    "fish-mouth-cavity",
    "fish-mouth-aperture",
    0,
    0,
    13.5,
    15,
    C.mouthDark,
    {
      rotation: -5,
      stroke: stroke(W.detail),
    },
  );

  oval(
    "fish-mouth-inner-color",
    "fish-mouth-aperture",
    0.7,
    1.6,
    8.4,
    9.2,
    C.mouthInner,
    {
      opacity: 0.93,
    },
  );

  oval(
    "fish-mouth-tongue",
    "fish-mouth-aperture",
    -0.4,
    4.3,
    7.4,
    3.6,
    C.tongue,
    {
      opacity: 0.93,
    },
  );

  path(
    "fish-upper-lip",
    "fish-mouth-upper-lip",
    [
      c(-7, 0, 315, 4, 5),
      c(1, -4, 349, 5, 5),
      c(10, -2, 78, 4, 3),
      c(6, 1, 166, 3, 4),
      c(-2, 1, 183, 4, 3),
    ],
    C.peach,
    {
      stroke: stroke(W.detail),
    },
  );

  path(
    "fish-lower-lip",
    "fish-mouth-lower-lip",
    [
      c(-6, 0, 3, 3, 4),
      c(3, 0, 352, 4, 4),
      c(9, 0, 96, 3, 3),
      c(3, 5, 170, 4, 4),
      c(-4, 3, 216, 3, 3),
    ],
    C.coral,
    {
      fill: {
        gradient: linear(-4, 0, 5, 5, [
          [C.peach, 0],
          [C.coral, 1],
        ]),
      },
      stroke: stroke(W.detail),
    },
  );

  line(
    "fish-lip-highlight",
    "fish-mouth-lower-lip",
    [
      c(-2, 2.4, 17, 0, 2),
      c(2, 3.0, 354, 2, 2),
      c(5, 2.0, 328, 2, 0),
    ],
    C.ivory,
    W.fine,
    0.8,
  );

  line(
    "fish-smile-corner",
    "fish-face",
    [
      c(61, 17, 108, 0, 3),
      c(61, 21, 68, 3, 3),
      c(65, 23, 4, 3, 0),
    ],
    C.ink,
    W.detail,
    0.84,
  );

  // ------------------------------------------------------------
  // Near pectoral fin — visible primary rowing fin
  // ------------------------------------------------------------

  path(
    "fish-pectoral-contact-shadow",
    "fish-pectoral",
    [
      c(3, -9, 114, 7, 12),
      c(-11, 13, 132, 12, 12),
      c(-34, 28, 160, 12, 10),
      c(-40, 21, 290, 6, 11),
      c(-22, -2, 326, 11, 11),
      c(-3, -13, 355, 9, 7),
    ],
    C.deep,
    {
      x: 2,
      y: 4,
      opacity: 0.26,
    },
  );

  path(
    "fish-pectoral-silhouette",
    "fish-pectoral",
    [
      c(7, -9, 153, 7, 13),
      c(-18, -1, 164, 12, 14),
      c(-37, 9, 139, 11, 11),
      c(-46, 24, 77, 8, 7),
      c(-35, 32, 350, 8, 12),
      c(-18, 24, 324, 11, 12),
      c(-2, 8, 304, 10, 10),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(-41, 27, 4, -7, [
          [C.finEdge, 0],
          [C.finLight, 0.25],
          [C.orange, 0.62],
          [C.deep, 1],
        ]),
      },
      stroke: stroke(W.secondary),
    },
  );

  path(
    "fish-pectoral-silk",
    "fish-pectoral",
    [
      c(-39, 22, 319, 5, 12),
      c(-21, 9, 327, 10, 10),
      c(-4, -3, 337, 8, 6),
      c(-3, 1, 142, 4, 9),
      c(-22, 16, 145, 10, 10),
      c(-38, 27, 163, 6, 4),
    ],
    C.finEdge,
    {
      opacity: 0.66,
    },
  );

  const pectoralRays: Point[][] = [
    [
      c(1, -4, 166, 0, 13),
      c(-20, 4, 154, 10, 10),
      c(-38, 17, 143, 8, 0),
    ],
    [
      c(2, 0, 146, 0, 12),
      c(-19, 14, 145, 10, 10),
      c(-37, 27, 153, 8, 0),
    ],
    [
      c(1, 5, 133, 0, 10),
      c(-10, 17, 135, 8, 8),
      c(-23, 26, 153, 6, 0),
    ],
  ];

  pectoralRays.forEach((points, i) => {
    line(
      `fish-pectoral-ray-${i}`,
      "fish-pectoral",
      points,
      C.finRay,
      W.fine,
      0.72,
    );
  });

  oval(
    "fish-pectoral-root-glint",
    "fish-pectoral",
    -1,
    -7,
    9,
    4,
    C.gold,
    {
      rotation: -23,
      opacity: 0.65,
    },
  );

  // ------------------------------------------------------------
  // Near pelvic fin
  // ------------------------------------------------------------

  path(
    "fish-pelvic-near-silhouette",
    "fish-pelvic-near",
    [
      c(-9, -8, 15, 7, 9),
      c(10, 2, 55, 9, 11),
      c(15, 21, 99, 9, 9),
      c(3, 38, 162, 8, 9),
      c(-11, 28, 236, 9, 9),
      c(-15, 10, 271, 8, 8),
    ],
    C.finMid,
    {
      fill: {
        gradient: linear(0, -8, -1, 37, [
          [C.deep, 0],
          [C.orange, 0.32],
          [C.finLight, 0.74],
          [C.finEdge, 1],
        ]),
      },
      stroke: stroke(W.secondary),
    },
  );

  path(
    "fish-pelvic-near-light",
    "fish-pelvic-near",
    [
      c(-6, 0, 83, 4, 9),
      c(-4, 19, 67, 7, 8),
      c(3, 32, 96, 5, 3),
      c(-3, 30, 233, 4, 7),
      c(-11, 12, 266, 8, 6),
    ],
    C.finEdge,
    {
      opacity: 0.61,
    },
  );

  line(
    "fish-pelvic-near-ray-0",
    "fish-pelvic-near",
    [
      c(-4, -1, 75, 0, 10),
      c(0, 17, 82, 8, 8),
      c(3, 31, 101, 6, 0),
    ],
    C.finRay,
    W.fine,
    0.7,
  );

  line(
    "fish-pelvic-near-ray-1",
    "fish-pelvic-near",
    [
      c(3, 0, 65, 0, 10),
      c(9, 16, 91, 7, 7),
      c(8, 26, 119, 5, 0),
    ],
    C.finRay,
    W.fine,
    0.65,
  );

  // ------------------------------------------------------------
  // Bubble artwork
  // ------------------------------------------------------------

  const bubble = (
    id: string,
    parent: string,
    diameter: number,
    initialOpacity = 0,
    initialX = 0,
    initialY = 0,
  ): void => {
    g(id, parent, initialX, initialY, {
      opacity: initialOpacity,
    });

    const r = diameter / 2;

    oval(
      `${id}-glass`,
      id,
      0,
      0,
      diameter,
      diameter,
      C.waterLight,
      {
        fill: {
          gradient: radial(
            -r * 0.32,
            -r * 0.36,
            r * 1.65,
            [
              [C.waterLight, 0],
              [C.waterLight, 0.24],
              [C.waterShade, 1],
            ],
          ),
        },
        opacity: isDark ? 0.2 : 0.26,
      },
    );

    oval(
      `${id}-rim`,
      id,
      0,
      0,
      diameter,
      diameter,
      C.water,
      {
        fill: undefined,
        stroke: stroke(
          Math.max(1, diameter * 0.075),
          C.water,
        ),
        opacity: 0.86,
      },
    );

    path(
      `${id}-crescent`,
      id,
      [
        c(-r * 0.64, r * 0.2, 270, r * 0.1, r * 0.32),
        c(-r * 0.37, -r * 0.59, 315, r * 0.26, r * 0.24),
        c(r * 0.08, -r * 0.76, 15, r * 0.22, r * 0.12),
        c(r * 0.09, -r * 0.59, 166, r * 0.08, r * 0.2),
        c(-r * 0.29, -r * 0.35, 132, r * 0.2, r * 0.2),
        c(-r * 0.48, r * 0.17, 92, r * 0.23, r * 0.1),
      ],
      C.white,
      {
        opacity: 0.93,
      },
    );

    oval(
      `${id}-glint`,
      id,
      r * 0.43,
      r * 0.43,
      diameter * 0.16,
      diameter * 0.12,
      C.waterLight,
      {
        rotation: -38,
        opacity: 0.85,
      },
    );
  };

  // Permanent small ambient bubbles keep the neutral pose composed.
  bubble(
    "fish-ambient-bubble-a",
    "fish-bubble-trail-back",
    16,
    0.72,
    89,
    -70,
  );

  bubble(
    "fish-ambient-bubble-b",
    "fish-bubble-trail-back",
    8,
    0.54,
    109,
    -49,
  );

  bubble(
    "fish-ambient-bubble-c",
    "fish-bubble-trail-back",
    7,
    0.35,
    -101,
    -91,
  );

  // ------------------------------------------------------------
  // Animation — primary swimming motion
  // ------------------------------------------------------------

  const swimX = (f: number): number =>
    13 +
    4.5 * wave(f, 2, 0.1) +
    1.2 * wave(f, 4, -0.5);

  const swimY = (f: number): number =>
    4 +
    5.4 * wave(f, 2, -0.35) +
    1.25 * wave(f, 4, 0.65);

  const swimRotation = (f: number): number =>
    2.9 * wave(f, 2, 0.72) +
    0.9 * wave(f, 4, -0.25);

  const breathX = (f: number): number =>
    1 +
    0.026 * wave(f, 4, 0.25) +
    0.012 * wave(f, 2, 0.5);

  const breathY = (f: number): number =>
    1 -
    0.021 * wave(f, 4, 0.25) -
    0.009 * wave(f, 2, 0.5);

  periodic("fish-swim", "x", swimX);
  periodic("fish-swim", "y", swimY);
  periodic("fish-swim", "rotation", swimRotation);

  periodic("fish-breath", "scaleX", breathX);
  periodic("fish-breath", "scaleY", breathY);

  // Shadow loosely follows body position and distance.
  periodic(
    "fish-shadow",
    "x",
    (f) => 0.45 * (swimX(f) - 13),
    12,
  );

  periodic(
    "fish-shadow",
    "scaleX",
    (f) => 1 + 0.035 * (swimY(f) - 4),
    12,
  );

  periodic(
    "fish-shadow",
    "opacity",
    (f) =>
      clamp(0.86 + 0.018 * (swimY(f) - 4), 0.68, 1),
    12,
  );

  // ------------------------------------------------------------
  // Animation — layered caudal motion
  // ------------------------------------------------------------
  //
  // Four tail beats per loop.
  // Each lobe has a different phase, amplitude and secondary wave.
  // Nested transforms keep the tail connected while creating
  // elastic-looking propagation from root to distal lobes.
  // ------------------------------------------------------------

  periodic(
    "fish-tail",
    "rotation",
    (f) =>
      6.2 * wave(f, 4, -0.45) +
      1.6 * wave(f, 2, 0.3),
    6,
  );

  periodic(
    "fish-tail",
    "scaleX",
    (f) =>
      0.95 +
      0.055 * wave(f, 4, -1.03) +
      0.012 * wave(f, 8, 0.4),
    6,
  );

  periodic(
    "fish-tail",
    "scaleY",
    (f) => 1 + 0.035 * wave(f, 4, -0.95),
    6,
  );

  // Far lobe leads slightly, suggesting depth.
  periodic(
    "fish-tail-far",
    "rotation",
    (f) =>
      4.8 * wave(f, 4, -0.1) +
      1.2 * wave(f, 8, -0.35),
    6,
  );

  periodic(
    "fish-tail-far",
    "scaleX",
    (f) => 0.96 + 0.055 * wave(f, 4, -0.4),
    6,
  );

  // Upper lobe follows the tail root with a clear phase delay.
  periodic(
    "fish-tail-upper",
    "rotation",
    (f) =>
      6.8 * wave(f, 4, -1.22) +
      1.9 * wave(f, 8, -0.5),
    6,
  );

  periodic(
    "fish-tail-upper",
    "scaleX",
    (f) =>
      0.98 +
      0.048 * wave(f, 4, -1.7) +
      0.012 * wave(f, 8, 0.5),
    6,
  );

  periodic(
    "fish-tail-upper",
    "scaleY",
    (f) =>
      0.98 +
      0.042 * wave(f, 4, -1.32) +
      0.009 * wave(f, 8, -0.5),
    6,
  );

  // Lower lobe has greater inertia than the upper lobe.
  periodic(
    "fish-tail-lower",
    "rotation",
    (f) =>
      7.6 * wave(f, 4, -1.85) +
      1.8 * wave(f, 8, -1.15),
    6,
  );

  periodic(
    "fish-tail-lower",
    "scaleX",
    (f) =>
      0.97 +
      0.05 * wave(f, 4, -2.15) +
      0.012 * wave(f, 8, -0.3),
    6,
  );

  periodic(
    "fish-tail-lower",
    "scaleY",
    (f) =>
      0.97 +
      0.052 * wave(f, 4, -1.96) +
      0.014 * wave(f, 8, -1.25),
    6,
  );

  // ------------------------------------------------------------
  // Animation — dorsal and ventral fin overlap
  // ------------------------------------------------------------

  periodic(
    "fish-dorsal",
    "rotation",
    (f) =>
      3.5 * wave(f, 4, -1.1) +
      0.9 * wave(f, 8, -0.5),
    8,
  );

  periodic(
    "fish-dorsal",
    "scaleY",
    (f) =>
      0.97 +
      0.038 * wave(f, 4, -1.3) +
      0.009 * wave(f, 8, 0.25),
    8,
  );

  periodic(
    "fish-anal",
    "rotation",
    (f) =>
      5.1 * wave(f, 4, -1.9) +
      1.2 * wave(f, 2, 0.8),
    8,
  );

  periodic(
    "fish-anal",
    "scaleX",
    (f) => 0.97 + 0.05 * wave(f, 4, -1.65),
    8,
  );

  periodic(
    "fish-pelvic-far",
    "rotation",
    (f) =>
      7.0 * wave(f, 4, -0.8) +
      2.1 * wave(f, 8, 0.3),
    8,
  );

  periodic(
    "fish-pelvic-far",
    "scaleY",
    (f) => 0.94 + 0.065 * wave(f, 4, -1.2),
    8,
  );

  periodic(
    "fish-pelvic-near",
    "rotation",
    (f) =>
      6.8 * wave(f, 4, -2.0) +
      1.9 * wave(f, 8, -0.8),
    8,
  );

  periodic(
    "fish-pelvic-near",
    "scaleY",
    (f) => 0.96 + 0.055 * wave(f, 4, -2.1),
    8,
  );

  // ------------------------------------------------------------
  // Animation — rowing pectoral fin
  // ------------------------------------------------------------
  //
  // Recovery is deliberately slower than the power stroke.
  // ScaleY mimics the fin turning edge-on during recovery.
  // ------------------------------------------------------------

  const rowRotation: Key[] = [];
  const rowScaleX: Key[] = [];
  const rowScaleY: Key[] = [];

  for (let cycle = 0; cycle < 4; cycle++) {
    const f = cycle * 72;

    rowRotation.push(
      [f, -5, E.drift],
      [f + 22, -15, E.attack],
      [f + 37, 10, E.release],
      [f + 47, 16, E.settle],
      [f + 58, 7, E.drift],
    );

    rowScaleX.push(
      [f, 1, E.drift],
      [f + 22, 0.88, E.attack],
      [f + 37, 1.03, E.release],
      [f + 47, 1.07, E.settle],
      [f + 58, 1.02, E.drift],
    );

    rowScaleY.push(
      [f, 0.94, E.drift],
      [f + 22, 0.62, E.attack],
      [f + 37, 0.96, E.release],
      [f + 47, 1.06, E.settle],
      [f + 58, 1.01, E.drift],
    );
  }

  rowRotation.push([END, -5]);
  rowScaleX.push([END, 1]);
  rowScaleY.push([END, 0.94]);

  tr("fish-pectoral", "rotation", rowRotation);
  tr("fish-pectoral", "scaleX", rowScaleX);
  tr("fish-pectoral", "scaleY", rowScaleY);

  // ------------------------------------------------------------
  // Animation — breathing and gill articulation
  // ------------------------------------------------------------

  periodic(
    "fish-gill",
    "scaleX",
    (f) => 1 + 0.047 * wave(f, 4, -0.2),
    8,
  );

  periodic(
    "fish-gill",
    "rotation",
    (f) => 1.5 * wave(f, 4, -0.3),
    8,
  );

  // ------------------------------------------------------------
  // Animation — expressive eyes and asymmetric blink timing
  // ------------------------------------------------------------

  tr("fish-eye", "scaleY", [
    [0, 1, E.hold],

    [52, 1, E.drift],
    [57, 1.045, E.attack],
    [62, 0.065, E.hold],
    [64, 0.065, E.release],
    [70, 1.035, E.settle],
    [75, 1, E.hold],

    [174, 1, E.attack],
    [179, 0.075, E.hold],
    [181, 0.075, E.release],
    [187, 1.045, E.settle],
    [192, 1, E.hold],

    // Small delayed second blink.
    [197, 1, E.attack],
    [201, 0.18, E.release],
    [207, 1.025, E.settle],
    [212, 1, E.hold],

    [END, 1],
  ]);

  tr("fish-eye", "scaleX", [
    [0, 1, E.hold],

    [57, 1, E.attack],
    [62, 1.045, E.release],
    [70, 1, E.hold],

    [174, 1, E.attack],
    [179, 1.04, E.release],
    [187, 1, E.hold],

    [197, 1, E.attack],
    [201, 1.025, E.release],
    [207, 1, E.hold],

    [END, 1],
  ]);

  // Subtle gaze changes toward rising bubbles.
  tr("fish-pupil", "x", [
    [0, 3, E.hold],
    [22, 3, E.release],
    [31, 4.2, E.hold],
    [46, 4.2, E.drift],
    [78, 2.2, E.hold],
    [111, 2.2, E.release],
    [123, 3.8, E.hold],
    [145, 3.8, E.drift],
    [165, 2.4, E.hold],
    [208, 2.4, E.release],
    [221, 4.0, E.hold],
    [241, 4.0, E.drift],
    [264, 3, E.hold],
    [END, 3],
  ]);

  tr("fish-pupil", "y", [
    [0, 0, E.hold],
    [22, 0, E.release],
    [37, -2.0, E.drift],
    [55, -2.5, E.settle],
    [81, 0, E.hold],

    [111, 0, E.release],
    [127, -2.3, E.drift],
    [148, -2.8, E.settle],
    [169, 0, E.hold],

    [208, 0, E.release],
    [224, -2.1, E.drift],
    [245, -2.8, E.settle],
    [269, 0, E.hold],

    [END, 0],
  ]);

  // ------------------------------------------------------------
  // Animation — mouth opening and bubble release
  // ------------------------------------------------------------
  //
  // Three asymmetrically timed mouth cycles.
  //
  //  1. Anticipation and slight lip protrusion.
  //  2. Rapid opening.
  //  3. Brief sustained exhalation.
  //  4. Closing with a small overshoot.
  //  5. Relaxation.
  //
  // Bubble emission is synchronized with peak mouth opening.
  // ------------------------------------------------------------

  const mouthEvents = [29, 122, 218];

  const apertureY: Key[] = [[0, 0.34, E.hold]];
  const apertureX: Key[] = [[0, 1, E.hold]];

  const upperLipY: Key[] = [[0, -2, E.hold]];
  const lowerLipY: Key[] = [[0, 2, E.hold]];

  const mouthScaleX: Key[] = [[0, 1, E.hold]];
  const mouthScaleY: Key[] = [[0, 1, E.hold]];
  const mouthX: Key[] = [[0, 72, E.hold]];

  mouthEvents.forEach((f, i) => {
    const strength = [1.0, 0.84, 1.08][i];

    apertureY.push(
      [f - 12, 0.34, E.attack],
      [f - 7, 0.21, E.release],
      [f, 1.02 * strength, E.drift],
      [f + 6, 0.88 * strength, E.attack],
      [f + 14, 0.23, E.settle],
      [f + 20, 0.34, E.hold],
    );

    apertureX.push(
      [f - 12, 1, E.drift],
      [f - 7, 1.06, E.release],
      [f, 0.94, E.drift],
      [f + 6, 0.91, E.attack],
      [f + 14, 1.04, E.settle],
      [f + 20, 1, E.hold],
    );

    upperLipY.push(
      [f - 12, -2, E.drift],
      [f - 7, -1.8, E.release],
      [f, -5.0 * strength, E.drift],
      [f + 6, -4.4 * strength, E.attack],
      [f + 14, -1.6, E.settle],
      [f + 20, -2, E.hold],
    );

    lowerLipY.push(
      [f - 12, 2, E.drift],
      [f - 7, 1.6, E.release],
      [f, 5.4 * strength, E.drift],
      [f + 6, 4.7 * strength, E.attack],
      [f + 14, 1.7, E.settle],
      [f + 20, 2, E.hold],
    );

    mouthScaleX.push(
      [f - 12, 1, E.attack],
      [f - 7, 1.12, E.release],
      [f, 0.98, E.drift],
      [f + 6, 0.96, E.attack],
      [f + 14, 1.065, E.settle],
      [f + 20, 1, E.hold],
    );

    mouthScaleY.push(
      [f - 12, 1, E.attack],
      [f - 7, 0.88, E.release],
      [f, 1.045, E.drift],
      [f + 6, 1.025, E.attack],
      [f + 14, 0.94, E.settle],
      [f + 20, 1, E.hold],
    );

    mouthX.push(
      [f - 12, 72, E.drift],
      [f - 7, 73.5, E.release],
      [f, 74, E.drift],
      [f + 6, 73.4, E.attack],
      [f + 14, 71.5, E.settle],
      [f + 20, 72, E.hold],
    );
  });

  apertureY.push([END, 0.34]);
  apertureX.push([END, 1]);

  upperLipY.push([END, -2]);
  lowerLipY.push([END, 2]);

  mouthScaleX.push([END, 1]);
  mouthScaleY.push([END, 1]);
  mouthX.push([END, 72]);

  tr("fish-mouth-aperture", "scaleY", apertureY);
  tr("fish-mouth-aperture", "scaleX", apertureX);

  tr("fish-mouth-upper-lip", "y", upperLipY);
  tr("fish-mouth-lower-lip", "y", lowerLipY);

  tr("fish-mouth", "scaleX", mouthScaleX);
  tr("fish-mouth", "scaleY", mouthScaleY);
  tr("fish-mouth", "x", mouthX);

  // ------------------------------------------------------------
  // Animation — ambient bubbles
  // ------------------------------------------------------------

  periodic(
    "fish-ambient-bubble-a",
    "x",
    (f) => 89 + 3.4 * wave(f, 2, 0),
    12,
  );

  periodic(
    "fish-ambient-bubble-a",
    "y",
    (f) => -70 + 5.8 * wave(f, 1, 0),
    12,
  );

  periodic(
    "fish-ambient-bubble-a",
    "scaleX",
    (f) => 1 + 0.035 * wave(f, 2, 0.3),
    12,
  );

  periodic(
    "fish-ambient-bubble-a",
    "scaleY",
    (f) => 1 - 0.035 * wave(f, 2, 0.3),
    12,
  );

  periodic(
    "fish-ambient-bubble-a",
    "opacity",
    (f) => 0.65 + 0.12 * wave(f, 1, 0.3),
    12,
  );

  periodic(
    "fish-ambient-bubble-b",
    "x",
    (f) => 109 + 2.4 * wave(f, 2, -1),
    12,
  );

  periodic(
    "fish-ambient-bubble-b",
    "y",
    (f) => -49 + 6.3 * wave(f, 1, -0.7),
    12,
  );

  periodic(
    "fish-ambient-bubble-b",
    "opacity",
    (f) => 0.49 + 0.12 * wave(f, 1, -0.8),
    12,
  );

  periodic(
    "fish-ambient-bubble-c",
    "x",
    (f) => -101 + 2.9 * wave(f, 1, 0.6),
    12,
  );

  periodic(
    "fish-ambient-bubble-c",
    "y",
    (f) => -91 + 4.0 * wave(f, 1, -0.3),
    12,
  );

  periodic(
    "fish-ambient-bubble-c",
    "opacity",
    (f) => 0.3 + 0.09 * wave(f, 1, 0.4),
    12,
  );

  // ------------------------------------------------------------
  // Animation — synchronized emitted bubbles
  // ------------------------------------------------------------
  //
  // Emitted bubbles are root-level objects. After emission they
  // no longer inherit fish movement.
  //
  // Position at birth is calculated using the same transforms
  // as the animated body, including rotation and squash/stretch.
  //
  // Each bubble is invisible before reset. The final group
  // therefore never teleports a visible bubble across the loop.
  // ------------------------------------------------------------

  function mouthWorldPosition(f: number): {
    x: number;
    y: number;
  } {
    const angle = (swimRotation(f) * Math.PI) / 180;

    const lx = 83 * breathX(f);
    const ly = 15 * breathY(f);

    return {
      x:
        swimX(f) +
        lx * Math.cos(angle) -
        ly * Math.sin(angle),

      y:
        swimY(f) +
        lx * Math.sin(angle) +
        ly * Math.cos(angle),
    };
  }

  function emitBubble(
    id: string,
    birth: number,
    life: number,
    diameter: number,
    drift: number,
    rise: number,
    phase: number,
  ): void {
    const origin = mouthWorldPosition(birth);
    const finish = Math.min(END - 1, birth + life);
    const actualLife = finish - birth;

    bubble(
      id,
      "fish-bubble-trail-front",
      diameter,
      0,
      origin.x,
      origin.y,
    );

    const positionX: Key[] = [
      [0, origin.x, E.hold],
      [birth, origin.x, E.linear],
    ];

    const positionY: Key[] = [
      [0, origin.y, E.hold],
      [birth, origin.y, E.linear],
    ];

    const scaleX: Key[] = [
      [0, 0.25, E.hold],
      [birth, 0.25, E.linear],
    ];

    const scaleY: Key[] = [
      [0, 0.35, E.hold],
      [birth, 0.35, E.linear],
    ];

    const opacity: Key[] = [
      [0, 0, E.hold],
      [birth, 0, E.linear],
    ];

    const rotation: Key[] = [
      [0, 0, E.hold],
      [birth, 0, E.linear],
    ];

    const evaluate = (elapsed: number): void => {
      const t = elapsed / actualLife;
      const f = birth + elapsed;

      // Initial horizontal thrust decays under water resistance.
      const launch = 6.5 * (1 - Math.exp(-7.5 * t));

      // Horizontal oscillation grows after separation from the mouth.
      const sway =
        Math.sin(t * TAU * 1.7 + phase) -
        Math.sin(phase);

      const x =
        origin.x +
        launch +
        drift * t +
        sway * 2.1 * Math.min(1, t * 4);

      // Rapid initial acceleration followed by buoyant ascent.
      const y =
        origin.y -
        rise * (0.13 * t + 0.87 * Math.pow(t, 1.17));

      const size =
        0.25 +
        0.75 * (1 - Math.exp(-14 * t)) +
        0.09 * t;

      const wobble =
        0.065 *
        Math.sin(t * TAU * 2.7 + phase) *
        Math.sin(Math.PI * t);

      const fadeIn = clamp(t / 0.115, 0, 1);
      const fadeOut = clamp((1 - t) / 0.26, 0, 1);

      positionX.push([f, clamp(x, -117, 118), E.linear]);
      positionY.push([f, Math.max(-118, y), E.linear]);

      scaleX.push([f, size * (1 + wobble), E.linear]);
      scaleY.push([f, size * (1 - wobble), E.linear]);

      opacity.push([
        f,
        fadeIn * fadeOut * 0.95,
        E.linear,
      ]);

      rotation.push([
        f,
        7 * Math.sin(t * TAU * 1.4 + phase) * t,
        E.linear,
      ]);
    };

    for (let elapsed = 3; elapsed < actualLife; elapsed += 3) {
      evaluate(elapsed);
    }

    evaluate(actualLife);

    // Reset only after the bubble has completely faded.
    const reset = Math.min(END, finish + 1);

    positionX.push(
      [reset, origin.x, E.hold],
      [END, origin.x],
    );

    positionY.push(
      [reset, origin.y, E.hold],
      [END, origin.y],
    );

    scaleX.push(
      [reset, 0.25, E.hold],
      [END, 0.25],
    );

    scaleY.push(
      [reset, 0.35, E.hold],
      [END, 0.35],
    );

    opacity.push(
      [reset, 0, E.hold],
      [END, 0],
    );

    rotation.push(
      [reset, 0, E.hold],
      [END, 0],
    );

    tr(id, "x", positionX);
    tr(id, "y", positionY);
    tr(id, "scaleX", scaleX);
    tr(id, "scaleY", scaleY);
    tr(id, "opacity", opacity);
    tr(id, "rotation", rotation);
  }

  // First exhalation — one main bubble and two satellites.
  emitBubble(
    "fish-emitted-bubble-0",
    29,
    82,
    15,
    6,
    112,
    0.2,
  );

  emitBubble(
    "fish-emitted-bubble-1",
    35,
    68,
    8,
    -2,
    94,
    1.8,
  );

  emitBubble(
    "fish-emitted-bubble-2",
    41,
    61,
    5.5,
    9,
    82,
    3.1,
  );

  // Second exhalation — smaller, quieter breath.
  emitBubble(
    "fish-emitted-bubble-3",
    122,
    84,
    12,
    7,
    114,
    2.2,
  );

  emitBubble(
    "fish-emitted-bubble-4",
    129,
    72,
    7,
    -3,
    96,
    0.65,
  );

  // Third exhalation — brighter final accent.
  // Shorter lifetimes guarantee a fully invisible loop seam.
  emitBubble(
    "fish-emitted-bubble-5",
    218,
    64,
    16,
    5,
    110,
    1.1,
  );

  emitBubble(
    "fish-emitted-bubble-6",
    224,
    58,
    9,
    -4,
    91,
    2.7,
  );

  emitBubble(
    "fish-emitted-bubble-7",
    229,
    53,
    5,
    8,
    77,
    4.3,
  );

  // ------------------------------------------------------------
  // Initialize the static pose from frame-zero animation keys.
  // ------------------------------------------------------------
  //
  // Keeps the unplayed scene identical to the first rendered
  // animation frame, avoiding a jump when playback begins.
  // ------------------------------------------------------------

  const groupById = new Map(
    groups.map((group) => [group.id, group] as const),
  );

  const shapeById = new Map(
    shapes.map((shape) => [shape.id, shape] as const),
  );

  for (const track of tracks) {
    const value = track.keyframes[0]?.value;

    if (typeof value !== "number") continue;

    const target =
      groupById.get(track.target) ??
      shapeById.get(track.target);

    if (!target) continue;

    switch (track.property) {
      case "x":
        target.x = value;
        break;

      case "y":
        target.y = value;
        break;

      case "rotation":
        target.rotation = value;
        break;

      case "scaleX":
        target.scaleX = value;
        break;

      case "scaleY":
        target.scaleY = value;
        break;

      case "opacity":
        target.opacity = value;
        break;
    }
  }

  // ------------------------------------------------------------
  // Register animation
  // ------------------------------------------------------------

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
