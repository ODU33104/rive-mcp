import type { SceneSpec, ShapeSpec, TrackSpec } from "../rivWriter.js";

// rive-mcp — owl / Revision 5.1
// Original vector character. See LICENSE and AGENTS.md.
//
// Fix:
// All animated path vertices use the canonical reference:
//   <shapeId>#p<subpathIndex>_<pointIndex>
//
// Vertex targets are generated from registered ShapeSpec objects,
// not from manually maintained point indices.
//
// Both implicit single paths (points) and explicit subpaths
// are supported by the vertex-animation helper.
//
// Retained from r5:
// - Large resting silhouette.
// - Soft continuous wing contours.
// - Actual delayed wing-tip deformation.
// - Coordinated iris and pupil movement.
// - Asymmetric eyebrow acting.
// - Independent upper and lower eyelids.
// - Natural blinking and contented closed-eye expression.
//
// Validation:
// Vertex reference format has been corrected to match the
// reported rivWriter error. All vertex targets are checked
// against the actual shape geometry before registration.
// Actual Rive runtime generation and rendering remain unverified.

type Point = NonNullable<ShapeSpec["points"]>[number];
type Fill = NonNullable<ShapeSpec["fill"]>;
type Stroke = NonNullable<ShapeSpec["stroke"]>;
type Gradient = NonNullable<Fill["gradient"]>;
type Keyframe = TrackSpec["keyframes"][number];
type Easing = NonNullable<Keyframe["easing"]>;

type Vec = [number, number];

type Segment = [
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  endX: number,
  endY: number,
];

type MotionKey = [
  frame: number,
  value: number,
  easing?: Easing,
];

type PathReference = {
  shapeId: string;
  subpathIndex: number;
  pointIndex: number;
  point: Point;
};

const END = 288;

const E = {
  smooth: [0.42, 0, 0.58, 1] as Easing,
  breathe: [0.37, 0, 0.63, 1] as Easing,
  anticipate: [0.45, 0, 0.78, 0.38] as Easing,
  release: [0.18, 0.76, 0.30, 1] as Easing,
  settle: [0.24, 0.58, 0.42, 1] as Easing,
  close: [0.48, 0.04, 0.78, 0.68] as Easing,
  open: [0.14, 0.74, 0.30, 1] as Easing,
  saccade: [0.16, 0.78, 0.25, 1] as Easing,
  hold: "hold" as Easing,
  linear: "linear" as Easing,
};

function clamp(
  value: number,
  min: number,
  max: number,
): number {
  return Math.max(min, Math.min(max, value));
}

function angle(x: number, y: number): number {
  return Math.atan2(y, x) * 180 / Math.PI;
}

// ============================================================
// Explicit cubic Bézier construction
// ============================================================

function cubicVertex(
  p: Vec,
  incoming: Vec,
  outgoing: Vec,
): Point {
  const ix = incoming[0] - p[0];
  const iy = incoming[1] - p[1];

  const ox = outgoing[0] - p[0];
  const oy = outgoing[1] - p[1];

  const il = Math.hypot(ix, iy);
  const ol = Math.hypot(ox, oy);

  const outRotation =
    ol > 1e-8
      ? angle(ox, oy)
      : angle(-ix, -iy);

  const inRotation =
    il > 1e-8
      ? angle(ix, iy)
      : outRotation + 180;

  const cross = ix * oy - iy * ox;
  const dot = ix * ox + iy * oy;

  const aligned =
    il < 1e-8 ||
    ol < 1e-8 ||
    (
      Math.abs(cross) <= 1e-6 * il * ol &&
      dot <= 0
    );

  return {
    x: p[0],
    y: p[1],
    cubic: {
      rotation: outRotation,
      inDistance: il,
      outDistance: ol,
      ...(aligned ? {} : { inRotation }),
    },
  };
}

function bezier(
  start: Vec,
  segments: Segment[],
  closed = true,
): Point[] {
  if (segments.length === 0) {
    return [];
  }

  const nodes: Array<{
    p: Vec;
    incoming: Vec;
    outgoing: Vec;
  }> = [
    {
      p: [start[0], start[1]],
      incoming: [start[0], start[1]],
      outgoing: [start[0], start[1]],
    },
  ];

  let current = nodes[0];

  segments.forEach((segment, i) => {
    const [
      c1x, c1y,
      c2x, c2y,
      ex, ey,
    ] = segment;

    current.outgoing = [c1x, c1y];

    const isLast =
      i === segments.length - 1;

    const returnsToStart =
      Math.abs(ex - start[0]) < 1e-8 &&
      Math.abs(ey - start[1]) < 1e-8;

    if (closed && isLast && returnsToStart) {
      nodes[0].incoming = [c2x, c2y];
      return;
    }

    current = {
      p: [ex, ey],
      incoming: [c2x, c2y],
      outgoing: [ex, ey],
    };

    nodes.push(current);
  });

  return nodes.map((node) =>
    cubicVertex(
      node.p,
      node.incoming,
      node.outgoing,
    ),
  );
}

function mirror(points: Point[]): Point[] {
  return points.map((p) => ({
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
                    180 - p.cubic.inRotation,
                }
              : {}),
          },
        }
      : {}),
  }));
}

function clonePoints(points: Point[]): Point[] {
  return points.map((p) => ({
    ...p,
    ...(p.cubic
      ? { cubic: { ...p.cubic } }
      : {}),
  }));
}

function gradient(
  top: string,
  bottom: string,
  width: number,
  height: number,
  middle?: string,
  cx = 0,
  cy = 0,
): Gradient {
  return {
    type: "linear",
    start: {
      x: cx - width * 0.30,
      y: cy - height * 0.48,
    },
    end: {
      x: cx + width * 0.32,
      y: cy + height * 0.48,
    },
    stops:
      middle === undefined
        ? [
            { color: top, position: 0 },
            { color: bottom, position: 1 },
          ]
        : [
            { color: top, position: 0 },
            { color: middle, position: 0.46 },
            { color: bottom, position: 1 },
          ],
  };
}

function radial(
  center: string,
  edge: string,
  radius: number,
  x = 0,
  y = 0,
): Gradient {
  return {
    type: "radial",
    start: { x, y },
    end: { x: x + radius, y },
    stops: [
      { color: center, position: 0 },
      { color: edge, position: 1 },
    ],
  };
}

// ============================================================
// Canonical path-vertex references
//
// A shape defined with points has exactly one implicit
// subpath, whose index is zero.
//
// A shape defined with subpaths uses the actual array indices.
//
// No caller constructs a path target from guessed indices.
// ============================================================

function getPathSubpaths(
  shape: ShapeSpec,
): Point[][] {
  if (shape.type !== "polygon") {
    return [];
  }

  if (shape.subpaths !== undefined) {
    return shape.subpaths.map(
      (subpath) => subpath.points,
    );
  }

  if (shape.points !== undefined) {
    return [shape.points];
  }

  return [];
}

function enumeratePathVertices(
  shape: ShapeSpec,
): PathReference[] {
  const result: PathReference[] = [];

  getPathSubpaths(shape).forEach(
    (points, subpathIndex) => {
      points.forEach((point, pointIndex) => {
        result.push({
          shapeId: shape.id,
          subpathIndex,
          pointIndex,
          point,
        });
      });
    },
  );

  return result;
}

function vertexTarget(
  reference: PathReference,
): string {
  return (
    `${reference.shapeId}` +
    `#p${reference.subpathIndex}` +
    `_${reference.pointIndex}`
  );
}

function resolveVertexTarget(
  target: string,
  shapeById: Map<string, ShapeSpec>,
): Point {
  const match =
    /^(.+)#p(\d+)_(\d+)$/.exec(target);

  if (!match) {
    throw new Error(
      `Invalid path vertex target '${target}'. ` +
      "Expected <shapeId>#p<subpathIndex>_<pointIndex>.",
    );
  }

  const shapeId = match[1];
  const subpathIndex = Number(match[2]);
  const pointIndex = Number(match[3]);

  const shape = shapeById.get(shapeId);

  if (!shape) {
    throw new Error(
      `Path vertex target '${target}' references ` +
      `a missing shape '${shapeId}'.`,
    );
  }

  if (shape.type !== "polygon") {
    throw new Error(
      `Path vertex target '${target}' references ` +
      `a non-polygon shape '${shapeId}'.`,
    );
  }

  const subpaths = getPathSubpaths(shape);

  const points = subpaths[subpathIndex];

  if (!points) {
    throw new Error(
      `Path vertex target '${target}' references ` +
      `missing subpath ${subpathIndex}.`,
    );
  }

  const point = points[pointIndex];

  if (!point) {
    throw new Error(
      `Path vertex target '${target}' references ` +
      `missing point ${pointIndex} in subpath ${subpathIndex}.`,
    );
  }

  return point;
}

function validateVertexProperty(
  target: string,
  property: TrackSpec["property"],
  point: Point,
): void {
  switch (property) {
    case "x":
    case "y":
      return;

    case "inDistance":
    case "outDistance":
      if (!point.cubic) {
        throw new Error(
          `Vertex '${target}' has no cubic handles.`,
        );
      }

      if (
        point.cubic.inDistance === undefined ||
        point.cubic.outDistance === undefined
      ) {
        throw new Error(
          `Vertex '${target}' does not use ` +
          "independent handle distances.",
        );
      }

      return;

    case "distance":
      if (
        !point.cubic ||
        point.cubic.distance === undefined
      ) {
        throw new Error(
          `Vertex '${target}' has no symmetric distance.`,
        );
      }

      return;

    case "outRotation":
      if (!point.cubic) {
        throw new Error(
          `Vertex '${target}' has no cubic rotation.`,
        );
      }

      return;

    case "inRotation":
      if (
        !point.cubic ||
        point.cubic.inRotation === undefined
      ) {
        throw new Error(
          `Vertex '${target}' has no detached incoming rotation.`,
        );
      }

      return;

    case "radius":
      if (point.cubic) {
        throw new Error(
          `Vertex '${target}' is cubic, not straight.`,
        );
      }

      return;

    default:
      throw new Error(
        `Property '${property}' is not supported ` +
        `for path vertex '${target}'.`,
      );
  }
}

// ============================================================
// Character builder
// ============================================================

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark",
): void {
  void pal;

  const groups = (scene.groups ??= []);
  const shapes = (scene.shapes ??= []);
  const animations = (scene.animations ??= []);
  const tracks: TrackSpec[] = [];

  const shapeById = new Map<string, ShapeSpec>();

  for (const shape of shapes) {
    shapeById.set(shape.id, shape);
  }

  const groupIds = new Set(
    groups.map((group) => group.id),
  );

  const B = bezier;

  const sides = [
    ["L", -1],
    ["R", 1],
  ] as const;

  // ==========================================================
  // 1. Palette and shared stroke tokens
  // ==========================================================

  const C = {
    ink: "#352B36",

    plumageLight: "#DDB994",
    plumage: "#B88A69",
    plumageMid: "#A47357",
    plumageDark: "#855640",
    plumageDeep: "#624245",

    featherLight: "#D0A47E",
    feather: "#B88A69",
    featherMid: "#AA795F",
    featherDark: "#92654F",
    featherDeep: "#77514B",
    featherSeam: "#825B4B",
    featherSheen: "#D9B38E",

    crownLight: "#E9CBA7",
    crownMark: "#AB7B5E",

    faceLight: "#FFFAEC",
    face: "#F5E8D0",
    faceShade: "#E4C9AA",
    faceRim: "#C49B7D",

    breastLight: "#FFF4DE",
    breast: "#F1DFC5",
    breastShade: "#D8B695",
    breastMark: "#BD9475",

    irisLight: "#FFE8A6",
    irisGold: "#F3C36D",
    irisAmber: "#D59443",
    irisDark: "#A15E30",

    pupilLight: "#494450",
    pupil: "#292530",
    pupilDark: "#191820",

    eyelidLight: "#F3E3CB",
    eyelidShade: "#E0C3A3",

    beakLight: "#FFE5A8",
    beak: "#E6A85A",
    beakDark: "#AD6936",

    footLight: "#EDBB83",
    foot: "#C99059",
    footDark: "#956344",
    footRoot: "#815640",

    cheekLight: "#F7C7B7",
    cheek: "#E69B99",

    highlight: "#FFFAF0",
    reflectedLight: "#B4A6BD",
    shadow: "#4C3540",
  };

  const W = {
    outer: 3.1,
    inner: 1.85,
    detail: 1.2,
    highlight: 1.45,
    feather: 1.45,
    marking: 2.85,
    toe: 2.0,
  };

  const outer: Stroke = {
    color: C.ink,
    thickness: W.outer,
    cap: "round",
    join: "round",
  };

  const inner: Stroke = {
    ...outer,
    thickness: W.inner,
  };

  const toeStroke: Stroke = {
    ...outer,
    thickness: W.toe,
  };

  // ==========================================================
  // 2. Registered scene construction helpers
  //
  // Every newly created shape is registered immediately.
  // Vertex animation always reads the registered shape.
  // ==========================================================

  const addShape = (
    shape: ShapeSpec,
  ): ShapeSpec => {
    if (
      shapeById.has(shape.id) ||
      groupIds.has(shape.id)
    ) {
      throw new Error(
        `Duplicate scene item '${shape.id}'.`,
      );
    }

    shapes.push(shape);
    shapeById.set(shape.id, shape);

    return shape;
  };

  const addGroup = (
    group: NonNullable<SceneSpec["groups"]>[number],
  ): void => {
    if (
      groupIds.has(group.id) ||
      shapeById.has(group.id)
    ) {
      throw new Error(
        `Duplicate scene item '${group.id}'.`,
      );
    }

    groups.push(group);
    groupIds.add(group.id);
  };

  const g = (
    id: string,
    parent = "root",
    x = 0,
    y = 0,
  ): void => {
    addGroup({
      id,
      parent,
      x,
      y,
    });
  };

  const asFill = (
    paint: string | Gradient,
  ): Fill =>
    typeof paint === "string"
      ? { color: paint }
      : { gradient: paint };

  const oval = (
    id: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    paint: string | Gradient,
    extra: Partial<ShapeSpec> = {},
  ): ShapeSpec =>
    addShape({
      id,
      parent,
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: asFill(paint),
      ...extra,
    });

  const path = (
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    paint: string | Gradient,
    extra: Partial<ShapeSpec> = {},
  ): ShapeSpec =>
    addShape({
      id,
      parent,
      type: "polygon",
      x,
      y,
      points: clonePoints(points),
      closed: true,
      fill: asFill(paint),
      ...extra,
    });

  const line = (
    id: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color = C.ink,
    thickness = W.detail,
    opacity = 1,
  ): ShapeSpec =>
    addShape({
      id,
      parent,
      type: "polygon",
      x,
      y,
      points: clonePoints(points),
      closed: false,
      opacity,
      stroke: {
        color,
        thickness,
        cap: "round",
        join: "round",
      },
    });

  // ==========================================================
  // 3. Animation infrastructure
  // ==========================================================

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = clamp(
    Math.round(END / safeSpeed),
    240,
    300,
  );

  const frame = (n: number): number =>
    clamp(
      Math.round(n * duration / END),
      0,
      duration,
    );

  const trackIds = new Set<string>();

  const tr = (
    target: string,
    property: TrackSpec["property"],
    keys: MotionKey[],
  ): void => {
    // Reject malformed or nonexistent vertex references
    // before they can reach rivWriter.emitArtboard.

    if (target.includes("#p")) {
      const point = resolveVertexTarget(
        target,
        shapeById,
      );

      validateVertexProperty(
        target,
        property,
        point,
      );
    } else {
      if (
        !shapeById.has(target) &&
        !groupIds.has(target)
      ) {
        throw new Error(
          `Animation target '${target}' does not exist.`,
        );
      }
    }

    const trackId =
      `${target}:${property}`;

    if (trackIds.has(trackId)) {
      throw new Error(
        `Duplicate animation track '${trackId}'.`,
      );
    }

    const sorted = [...keys].sort(
      (a, b) => a[0] - b[0],
    );

    const mapped =
      new Map<number, Keyframe>();

    for (const [f, value, easing] of sorted) {
      if (
        !Number.isFinite(f) ||
        !Number.isFinite(value)
      ) {
        throw new Error(
          `Non-finite keyframe in '${trackId}'.`,
        );
      }

      const k = frame(f);

      mapped.set(k, {
        frame: k,
        value,
        easing: easing ?? E.smooth,
      });
    }

    const keyframes =
      [...mapped.values()].sort(
        (a, b) => a.frame - b.frame,
      );

    if (keyframes.length === 0) {
      return;
    }

    delete keyframes[
      keyframes.length - 1
    ].easing;

    tracks.push({
      target,
      property,
      keyframes,
    });

    trackIds.add(trackId);
  };

  const offsetKeys = (
    keys: MotionKey[],
    base: number,
    amplitude = 1,
  ): MotionKey[] =>
    keys.map(([f, v, e]) => [
      f,
      base + v * amplitude,
      e,
    ]);

  const delayedKeys = (
    keys: MotionKey[],
    delay: number,
  ): MotionKey[] =>
    keys.map(([f, v, e]) => [
      f === 0 || f === END
        ? f
        : clamp(f + delay, 1, END - 1),
      v,
      e,
    ]);

  // ==========================================================
  // 4. Transform hierarchy
  // ==========================================================

  g("owl-shadow");
  g("owl");

  g("owl-tail", "owl", 0, 63);

  g("owl-foot-L", "owl", -34, 99);
  g("owl-foot-R", "owl", 34, 99);

  g("owl-body", "owl", 0, 87);

  g("owl-wing-L", "owl-body", -67, -94);
  g("owl-wing-R", "owl-body", 67, -94);

  g("owl-flight-L", "owl-wing-L", -5, 19);
  g("owl-flight-R", "owl-wing-R", 5, 19);

  g("owl-neck", "owl", 0, -30);
  g("owl-head", "owl-neck", 0, -12);

  g("owl-tuft-L", "owl-head", -60, -36);
  g("owl-tuft-R", "owl-head", 60, -36);

  g("owl-brow-L", "owl-head", -38, -32);
  g("owl-brow-R", "owl-head", 38, -32);

  g("owl-beak", "owl-head", 0, 17);

  // ==========================================================
  // 5. Ground shadow
  // ==========================================================

  const ground =
    theme === "dark"
      ? "#090910"
      : "#654A50";

  const ambientOpacity =
    theme === "dark" ? 0.19 : 0.065;

  const softOpacity =
    theme === "dark" ? 0.28 : 0.11;

  const contactOpacity =
    theme === "dark" ? 0.36 : 0.18;

  oval(
    "owl-shadow-ambient",
    "owl-shadow",
    0, 116,
    224, 20,
    ground,
    { opacity: ambientOpacity },
  );

  oval(
    "owl-shadow-soft",
    "owl-shadow",
    0, 115,
    180, 12,
    ground,
    { opacity: softOpacity },
  );

  oval(
    "owl-shadow-contact",
    "owl-shadow",
    0, 115,
    134, 6,
    ground,
    { opacity: contactOpacity },
  );

  for (const [suffix, side] of sides) {
    oval(
      `owl-foot-contact-${suffix}`,
      "owl-shadow",
      side * 34, 117,
      45, 5,
      ground,
      {
        opacity:
          theme === "dark" ? 0.30 : 0.15,
      },
    );
  }

  // ==========================================================
  // 6. Concealed tail feathers
  // ==========================================================

  const tailShape = B(
    [0, -20],
    [
      [10, -20, 18, -11, 18, 0],
      [18, 11, 11, 22, 0, 22],
      [-11, 22, -18, 11, -18, 0],
      [-18, -11, -10, -20, 0, -20],
    ],
  );

  for (const [suffix, side] of sides) {
    path(
      `owl-tail-feather-${suffix}`,
      "owl-tail",
      side * 15, -3,
      tailShape,
      gradient(
        C.feather,
        C.featherDeep,
        36, 43,
      ),
      {
        rotation: side * -12,
        stroke: outer,
      },
    );
  }

  path(
    "owl-tail-center",
    "owl-tail",
    0, -4,
    tailShape,
    gradient(
      C.featherLight,
      C.featherDark,
      36, 43,
    ),
    { stroke: outer },
  );

  // ==========================================================
  // 7. Organic feet
  // ==========================================================

  const footRoot = B(
    [0, -17],
    [
      [12, -17, 22, -12, 22, -2],
      [22, 6, 13, 10, 0, 10],
      [-13, 10, -22, 6, -22, -2],
      [-22, -12, -12, -17, 0, -17],
    ],
  );

  const toeShape = B(
    [0, -13],
    [
      [4.9, -13, 7.6, -8, 7.6, -1],
      [7.6, 6.5, 4.7, 12.8, 0, 12.8],
      [-4.7, 12.8, -7.6, 6.5, -7.6, -1],
      [-7.6, -8, -4.9, -13, 0, -13],
    ],
  );

  for (const [suffix] of sides) {
    const foot = `owl-foot-${suffix}`;

    path(
      `owl-foot-root-${suffix}`,
      foot,
      0, -6,
      footRoot,
      gradient(
        C.foot,
        C.footRoot,
        44, 27,
      ),
    );

    const toes = [
      {
        index: 0,
        x: -14.3,
        y: 3.6,
        sx: 0.88,
        sy: 0.86,
        r: 3,
      },
      {
        index: 2,
        x: 14.3,
        y: 3.6,
        sx: 0.88,
        sy: 0.86,
        r: -3,
      },
      {
        index: 1,
        x: 0,
        y: 5,
        sx: 0.99,
        sy: 0.97,
        r: 0,
      },
    ];

    for (const toe of toes) {
      const toeGroup =
        `owl-toe-group-${suffix}-${toe.index}`;

      addGroup({
        id: toeGroup,
        parent: foot,
        x: toe.x,
        y: toe.y,
        rotation: toe.r,
      });

      path(
        `owl-toe-${suffix}-${toe.index}`,
        toeGroup,
        0, 0,
        toeShape,
        gradient(
          C.footLight,
          C.footDark,
          16, 27,
          C.foot,
        ),
        {
          scaleX: toe.sx,
          scaleY: toe.sy,
          stroke: toeStroke,
        },
      );

      oval(
        `owl-toe-light-${suffix}-${toe.index}`,
        toeGroup,
        -2, -0.2,
        4.5, 7.0,
        radial(
          C.beakLight,
          C.footLight,
          5,
          -1, -2,
        ),
        {
          rotation: -9,
          opacity: 0.47,
        },
      );

      line(
        `owl-toe-claw-${suffix}-${toe.index}`,
        toeGroup,
        0, 7.6 * toe.sy,
        B(
          [-2.1, 0],
          [
            [-1, -1.3, 1, -1.3, 2.1, 0],
          ],
          false,
        ),
        C.footDark,
        W.detail,
        0.48,
      );
    }
  }

  // ==========================================================
  // 8. Body silhouette
  // ==========================================================

  const bodyShape = B(
    [0, -145],
    [
      [42, -145, 72, -128, 87, -99],
      [98, -78, 103, -56, 96, -35],
      [90, -17, 73, -4, 51, 5],
      [34, 12, 18, 14, 0, 14],
      [-18, 14, -34, 12, -51, 5],
      [-73, -4, -90, -17, -96, -35],
      [-103, -56, -98, -78, -87, -99],
      [-72, -128, -42, -145, 0, -145],
    ],
  );

  path(
    "owl-body-base",
    "owl-body",
    0, 0,
    bodyShape,
    gradient(
      C.plumageLight,
      C.plumageDark,
      202, 159,
      C.plumage,
      0, -65,
    ),
    { stroke: outer },
  );

  path(
    "owl-body-volume-shadow",
    "owl-body",
    0, 0,
    B(
      [47, -126],
      [
        [79, -110, 94, -82, 94, -55],
        [94, -29, 74, -8, 51, 2],
        [32, 10, 16, 10, -1, 8],
        [22, -5, 45, -28, 51, -61],
        [56, -91, 50, -111, 47, -126],
      ],
    ),
    C.plumageDeep,
    { opacity: 0.16 },
  );

  line(
    "owl-body-rim-light",
    "owl-body",
    0, 0,
    B(
      [-77, -24],
      [
        [-62, -4, -33, 7, 0, 7],
        [33, 7, 61, -4, 77, -24],
      ],
      false,
    ),
    C.crownLight,
    W.highlight,
    0.58,
  );

  // ==========================================================
  // 9. Ivory breast
  // ==========================================================

  const breastShape = B(
    [0, -119],
    [
      [34, -119, 57, -103, 68, -76],
      [81, -46, 68, -19, 45, -6],
      [31, 2, 15, 5, 0, 5],
      [-15, 5, -31, 2, -45, -6],
      [-68, -19, -81, -46, -68, -76],
      [-57, -103, -34, -119, 0, -119],
    ],
  );

  path(
    "owl-breast-base",
    "owl-body",
    0, 0,
    breastShape,
    gradient(
      C.breastLight,
      C.breastShade,
      152, 125,
      C.breast,
      0, -57,
    ),
  );

  oval(
    "owl-breast-bounce",
    "owl-body",
    -9, -51,
    105, 88,
    radial(
      C.highlight,
      C.breast,
      58,
      -8, -15,
    ),
    { opacity: 0.22 },
  );

  const breastRows = [
    {
      y: -77,
      xs: [-28, 0, 28],
      scale: 1.05,
      opacity: 0.81,
    },
    {
      y: -55,
      xs: [-39, -13, 13, 39],
      scale: 0.92,
      opacity: 0.75,
    },
    {
      y: -33,
      xs: [-28, 0, 28],
      scale: 0.76,
      opacity: 0.67,
    },
    {
      y: -15,
      xs: [-15, 15],
      scale: 0.58,
      opacity: 0.55,
    },
  ];

  breastRows.forEach((row, r) => {
    row.xs.forEach((x, i) => {
      const s = row.scale;

      line(
        `owl-breast-mark-${r}-${i}`,
        "owl-body",
        x,
        row.y + Math.abs(x) * 0.025,
        B(
          [-6.5 * s, -4 * s],
          [
            [
              -4.8 * s, -0.8 * s,
              -2.2 * s, 4.5 * s,
              0, 4.5 * s,
            ],
            [
              2.2 * s, 4.5 * s,
              4.8 * s, -0.8 * s,
              6.5 * s, -4 * s,
            ],
          ],
          false,
        ),
        C.breastMark,
        W.marking * s,
        row.opacity,
      );
    });
  });

  // ==========================================================
  // 10. Deformable wings
  //
  // Each animated shape is registered with explicit subpaths.
  //
  // Base:         subpath 0, points 0–5
  // Volume:       subpath 0, points 0–4
  // Inner shade:  subpath 0, points 0–4
  //
  // These counts follow from the Bézier construction.
  // Actual animation references are generated dynamically
  // from the registered shapes, not from these comments.
  // ==========================================================

  const wingShape = B(
    [-5, -27],
    [
      [14, -27, 28, -10, 28, 12],
      [28, 31, 17, 51, 6, 65],
      [1, 72, -4, 75, -10, 73],
      [-23, 71, -34, 54, -40, 37],
      [-46, 20, -47, 3, -39, -11],
      [-32, -23, -19, -27, -5, -27],
    ],
  );

  const wingVolume = B(
    [-32, -8],
    [
      [-21, -21, -1, -24, 12, -14],
      [25, -4, 23, 18, 14, 34],
      [4, 52, -7, 62, -14, 63],
      [-26, 54, -34, 35, -36, 18],
      [-38, 7, -37, -2, -32, -8],
    ],
  );

  const wingInnerShade = B(
    [15, -11],
    [
      [23, 0, 24, 17, 17, 32],
      [11, 46, 2, 61, -9, 68],
      [-17, 66, -20, 59, -21, 52],
      [-7, 42, 4, 28, 8, 13],
      [12, 3, 12, -4, 15, -11],
    ],
  );

  const shoulderGlow = B(
    [-32, -4],
    [
      [-27, -16, -12, -23, 1, -20],
      [13, -17, 19, -8, 16, 4],
      [12, 17, 0, 23, -12, 21],
      [-26, 19, -37, 9, -32, -4],
    ],
  );

  const featherTrace = B(
    [0, 0],
    [
      [-1.7, 8, -0.7, 18, 4.4, 27],
      [6.7, 31, 8.3, 34, 8.5, 36],
      [5.1, 34, 1.6, 30, -0.9, 25],
      [-5, 16, -4.4, 7, 0, 0],
    ],
  );

  type DeformablePath = {
    shapeId: string;
    suffix: "L" | "R";
    side: number;
    strength: number;
  };

  const deformablePaths: DeformablePath[] = [];

  // Explicit single-subpath registration.
  //
  // The resulting shape has subpaths[0].points.
  // There is no simultaneous top-level points property.
  //
  // This makes the subpath index unambiguous in rivWriter.

  const deformablePath = (
    id: string,
    parent: string,
    points: Point[],
    paint: string | Gradient,
    suffix: "L" | "R",
    side: number,
    strength: number,
    extra: Partial<ShapeSpec> = {},
  ): ShapeSpec => {
    const shape = addShape({
      id,
      parent,
      type: "polygon",
      x: 0,
      y: 0,
      closed: true,
      fill: asFill(paint),
      ...extra,
      subpaths: [
        {
          closed: true,
          points: clonePoints(points),
        },
      ],
    });

    // Ensure there are not two competing geometry sources.
    delete shape.points;

    deformablePaths.push({
      shapeId: shape.id,
      suffix,
      side,
      strength,
    });

    return shape;
  };

  for (const [suffix, side] of sides) {
    const wing = `owl-wing-${suffix}`;
    const flight = `owl-flight-${suffix}`;

    const reflect = (p: Point[]): Point[] =>
      side === -1 ? p : mirror(p);

    const lx = (x: number): number =>
      side === -1 ? x : -x;

    oval(
      `owl-wing-root-shadow-${suffix}`,
      "owl-body",
      side * 66, -64,
      36, 77,
      C.plumageDeep,
      {
        rotation: -side * 8,
        opacity: 0.12,
      },
    );

    deformablePath(
      `owl-wing-base-${suffix}`,
      wing,
      reflect(wingShape),
      gradient(
        C.featherLight,
        C.featherDeep,
        76, 102,
        C.feather,
        0, 23,
      ),
      suffix,
      side,
      1,
      { stroke: outer },
    );

    deformablePath(
      `owl-wing-volume-${suffix}`,
      wing,
      reflect(wingVolume),
      gradient(
        C.featherLight,
        C.featherDark,
        64, 88,
        C.featherMid,
        0, 20,
      ),
      suffix,
      side,
      1,
      { opacity: 0.35 },
    );

    deformablePath(
      `owl-wing-inner-shade-${suffix}`,
      wing,
      reflect(wingInnerShade),
      gradient(
        C.feather,
        C.featherDeep,
        44, 82,
        C.featherDark,
        0, 29,
      ),
      suffix,
      side,
      1,
      { opacity: 0.21 },
    );

    const traces = [
      {
        x: -25,
        y: 0,
        sx: 0.65,
        sy: 0.89,
        r: -8,
        opacity: 0.24,
      },
      {
        x: -14,
        y: 6,
        sx: 0.73,
        sy: 0.94,
        r: -1,
        opacity: 0.28,
      },
      {
        x: -2,
        y: 10,
        sx: 0.63,
        sy: 0.79,
        r: 8,
        opacity: 0.20,
      },
    ];

    traces.forEach((trace, i) => {
      path(
        `owl-flight-trace-${suffix}-${i}`,
        flight,
        lx(trace.x),
        trace.y,
        reflect(featherTrace),
        gradient(
          C.featherMid,
          C.featherDeep,
          10, 36,
          C.featherDark,
          0, 17,
        ),
        {
          scaleX: trace.sx,
          scaleY: trace.sy,
          rotation:
            side === -1
              ? trace.r
              : -trace.r,
          opacity: trace.opacity,
        },
      );
    });

    const lightTraces = [
      {
        x: -26,
        y: 7,
        length: 24,
        opacity: 0.32,
      },
      {
        x: -15,
        y: 13,
        length: 20,
        opacity: 0.27,
      },
      {
        x: -3,
        y: 16,
        length: 15,
        opacity: 0.20,
      },
    ];

    lightTraces.forEach((trace, i) => {
      const h = trace.length;

      line(
        `owl-flight-light-${suffix}-${i}`,
        flight,
        lx(trace.x),
        trace.y,
        reflect(
          B(
            [0, 0],
            [
              [-1, h * 0.3, 1, h * 0.72, 5, h],
            ],
            false,
          ),
        ),
        C.featherSheen,
        i === 0 ? W.feather : W.detail,
        trace.opacity,
      );
    });

    path(
      `owl-shoulder-glow-${suffix}`,
      wing,
      0, 0,
      reflect(shoulderGlow),
      radial(
        C.crownLight,
        C.feather,
        42,
        lx(-18),
        -12,
      ),
      { opacity: 0.29 },
    );

    const covertMarks = [
      {
        x: -22,
        y: 22,
        scale: 0.90,
        opacity: 0.43,
      },
      {
        x: -9,
        y: 27,
        scale: 0.77,
        opacity: 0.35,
      },
    ];

    covertMarks.forEach((mark, i) => {
      const s = mark.scale;

      line(
        `owl-covert-mark-${suffix}-${i}`,
        wing,
        lx(mark.x),
        mark.y,
        reflect(
          B(
            [-5.5 * s, -2.8 * s],
            [
              [
                -3.5 * s, 0.4 * s,
                -1.5 * s, 2.5 * s,
                0, 2.5 * s,
              ],
              [
                2.4 * s, 2.5 * s,
                4.1 * s, 0.3 * s,
                5.8 * s, -2.8 * s,
              ],
            ],
            false,
          ),
        ),
        C.featherSeam,
        W.detail,
        mark.opacity,
      );
    });

    line(
      `owl-covert-small-${suffix}`,
      wing,
      lx(-29), 17,
      reflect(
        B(
          [-2.6, -1.2],
          [
            [-1.5, 1.1, 0.2, 2.2, 2.5, 0.8],
          ],
          false,
        ),
      ),
      C.featherSeam,
      W.detail,
      0.26,
    );

    line(
      `owl-wing-rim-light-${suffix}`,
      wing,
      0, 0,
      reflect(
        B(
          [-39, 5],
          [
            [-39, -7, -32, -17, -22, -21],
          ],
          false,
        ),
      ),
      C.crownLight,
      W.highlight,
      0.48,
    );
  }

  // ==========================================================
  // 11. Neck contact shadow
  // ==========================================================

  oval(
    "owl-neck-contact-shadow",
    "owl-body",
    0, -105,
    172, 32,
    C.shadow,
    { opacity: 0.15 },
  );

  // ==========================================================
  // 12. Ear-feather tufts
  // ==========================================================

  const tuftShape = B(
    [17, 15],
    [
      [4, 23, -18, 19, -28, 4],
      [-36, -8, -39, -24, -37, -27],
      [-35, -30, -26, -22, -16, -18],
      [-2, -11, 13, -9, 21, 0],
      [26, 6, 24, 11, 17, 15],
    ],
  );

  const tuftInset = B(
    [-30, -20],
    [
      [-23, -17, -15, -10, -4, -6],
      [6, -2, 12, 5, 9, 10],
      [5, 16, -8, 12, -17, 3],
      [-23, -3, -27, -12, -30, -20],
    ],
  );

  for (const [suffix, side] of sides) {
    const tuft = `owl-tuft-${suffix}`;

    const reflect = (p: Point[]): Point[] =>
      side === -1 ? p : mirror(p);

    path(
      `owl-tuft-base-${suffix}`,
      tuft,
      0, 0,
      reflect(tuftShape),
      gradient(
        C.plumageLight,
        C.plumageDark,
        65, 51,
        C.plumage,
      ),
      { stroke: outer },
    );

    path(
      `owl-tuft-inner-${suffix}`,
      tuft,
      0, 0,
      reflect(tuftInset),
      gradient(
        C.featherLight,
        C.featherDark,
        44, 35,
      ),
      { opacity: 0.68 },
    );

    line(
      `owl-tuft-light-${suffix}`,
      tuft,
      0, 0,
      reflect(
        B(
          [-30, -20],
          [
            [-24, -10, -15, -5, -6, -1],
          ],
          false,
        ),
      ),
      C.crownLight,
      W.highlight,
      0.73,
    );
  }

  // ==========================================================
  // 13. Head silhouette
  // ==========================================================

  const headShape = B(
    [0, -62],
    [
      [42, -62, 70, -47, 86, -23],
      [100, -2, 103, 22, 87, 40],
      [71, 58, 36, 65, 0, 65],
      [-36, 65, -71, 58, -87, 40],
      [-103, 22, -100, -2, -86, -23],
      [-70, -47, -42, -62, 0, -62],
    ],
  );

  path(
    "owl-head-base",
    "owl-head",
    0, 0,
    headShape,
    gradient(
      C.plumageLight,
      C.plumageDark,
      198, 128,
      C.plumage,
    ),
    { stroke: outer },
  );

  path(
    "owl-head-lower-shadow",
    "owl-head",
    0, 0,
    B(
      [-87, 29],
      [
        [-65, 43, -33, 49, 0, 49],
        [33, 49, 65, 43, 87, 29],
        [78, 49, 43, 60, 0, 60],
        [-43, 60, -78, 49, -87, 29],
      ],
    ),
    C.plumageDeep,
    { opacity: 0.18 },
  );

  path(
    "owl-crown-light",
    "owl-head",
    0, 0,
    B(
      [-78, -24],
      [
        [-65, -43, -35, -56, 0, -56],
        [34, -56, 57, -45, 68, -35],
        [43, -44, 18, -45, -9, -43],
        [-39, -41, -59, -30, -78, -24],
      ],
    ),
    gradient(
      C.crownLight,
      C.plumageLight,
      148, 38,
    ),
    { opacity: 0.59 },
  );

  for (const [i, x, y, r, h] of [
    [0, -13, -47, -24, 13],
    [1, 0, -51, 0, 14],
    [2, 13, -47, 24, 13],
  ] as const) {
    oval(
      `owl-crown-mark-${i}`,
      "owl-head",
      x, y,
      7.5, h,
      C.crownMark,
      {
        rotation: r,
        opacity: 0.46,
      },
    );
  }

  // ==========================================================
  // 14. Facial discs
  // ==========================================================

  const maskShape = B(
    [0, -19],
    [
      [9, -30, 22, -43, 39, -43],
      [65, -43, 83, -22, 86, 2],
      [90, 28, 72, 47, 47, 51],
      [29, 54, 13, 47, 0, 43],
      [-13, 47, -29, 54, -47, 51],
      [-72, 47, -90, 28, -86, 2],
      [-83, -22, -65, -43, -39, -43],
      [-22, -43, -9, -30, 0, -19],
    ],
  );

  path(
    "owl-face-mask",
    "owl-head",
    0, 0,
    maskShape,
    gradient(
      C.face,
      C.faceRim,
      174, 98,
      C.faceShade,
      0, 5,
    ),
  );

  const faceDisc = B(
    [-39, -38],
    [
      [-14, -38, 5, -17, 5, 5],
      [5, 26, -12, 45, -37, 45],
      [-62, 45, -80, 28, -80, 4],
      [-80, -20, -64, -38, -39, -38],
    ],
  );

  for (const [suffix, side] of sides) {
    const reflect = (p: Point[]): Point[] =>
      side === -1 ? p : mirror(p);

    path(
      `owl-face-disc-${suffix}`,
      "owl-head",
      0, 0,
      reflect(faceDisc),
      gradient(
        C.faceLight,
        C.faceShade,
        86, 84,
        C.face,
        side * 40, 3,
      ),
    );

    oval(
      `owl-face-light-${suffix}`,
      "owl-head",
      side * 40 - 3, -3,
      60, 64,
      radial(
        C.highlight,
        C.faceLight,
        34,
        -7, -8,
      ),
      { opacity: 0.30 },
    );

    line(
      `owl-face-rim-light-${suffix}`,
      "owl-head",
      0, 0,
      reflect(
        B(
          [-75, 9],
          [
            [-78, -11, -67, -27, -52, -33],
          ],
          false,
        ),
      ),
      C.highlight,
      W.highlight,
      0.68,
    );

    for (let i = 0; i < 2; i++) {
      line(
        `owl-face-feather-${suffix}-${i}`,
        "owl-head",
        side * (70 - i * 4),
        17 + i * 7,
        reflect(
          B(
            [-3, -1.5],
            [
              [-1, -1, 1, 0, 3, 1.5],
            ],
            false,
          ),
        ),
        C.faceRim,
        W.detail,
        0.33,
      );
    }
  }

  // ==========================================================
  // 15. Animated cheeks
  // ==========================================================

  for (const [suffix, side] of sides) {
    const cheek = `owl-cheek-${suffix}`;

    g(
      cheek,
      "owl-head",
      side * 65,
      25,
    );

    oval(
      `owl-cheek-soft-${suffix}`,
      cheek,
      0, 0,
      25, 13,
      radial(
        C.cheek,
        C.cheekLight,
        15,
      ),
      {
        rotation: -side * 13,
        opacity: 0.64,
      },
    );

    oval(
      `owl-cheek-core-${suffix}`,
      cheek,
      0, 0,
      17, 7.5,
      C.cheek,
      {
        rotation: -side * 13,
        opacity: 0.50,
      },
    );

    for (let i = 0; i < 3; i++) {
      oval(
        `owl-cheek-freckle-${suffix}-${i}`,
        cheek,
        side * (-6 + i * 5),
        -1 + (i % 2) * 1.8,
        i === 1 ? 2.1 : 1.7,
        1.8,
        C.plumageMid,
        { opacity: 0.43 },
      );
    }
  }

  // ==========================================================
  // 16. Eye rig
  // ==========================================================

  const irisFiber = B(
    [0, -3],
    [
      [0.9, -2, 1.1, 1, 0, 3],
      [-1.1, 1, -0.9, -2, 0, -3],
    ],
  );

  const upperLidShape = B(
    [-40, -100],
    [
      [-12, -100, 12, -100, 40, -100],
      [40, -60, 40, -25, 40, -2],
      [27, 1, 14, 6, 0, 6],
      [-14, 6, -27, 1, -40, -2],
      [-40, -25, -40, -60, -40, -100],
    ],
  );

  const lowerLidShape = B(
    [-40, 5],
    [
      [-28, 2, -14, -5, 0, -5],
      [14, -5, 28, 2, 40, 5],
      [40, 28, 40, 65, 40, 100],
      [14, 100, -14, 100, -40, 100],
      [-40, 65, -40, 28, -40, 5],
    ],
  );

  for (const [suffix, side] of sides) {
    const socket = `owl-socket-${suffix}`;
    const clip = `owl-eye-mask-${suffix}`;

    const eye = `owl-eye-${suffix}`;
    const gaze = `owl-gaze-${suffix}`;
    const pupil = `owl-pupil-${suffix}`;

    const upperClip = `owl-upper-clip-${suffix}`;
    const lowerClip = `owl-lower-clip-${suffix}`;

    const upper = `owl-lid-${suffix}`;
    const lower = `owl-lower-lid-${suffix}`;

    g(
      socket,
      "owl-head",
      side * 39,
      -1,
    );

    addShape({
      id: clip,
      parent: socket,
      type: "ellipse",
      x: 0,
      y: 0,
      width: 61,
      height: 63,
    });

    oval(
      `owl-socket-soft-${suffix}`,
      socket,
      0, 1,
      65, 67,
      C.faceRim,
      { opacity: 0.17 },
    );

    addGroup({
      id: eye,
      parent: socket,
      x: 0,
      y: 0,
      clipBy: clip,
    });

    oval(
      `owl-eye-ring-${suffix}`,
      eye,
      0, 0,
      61, 63,
      C.ink,
    );

    oval(
      `owl-orbit-backing-${suffix}`,
      eye,
      0, 0,
      53, 55,
      gradient(
        "#78523B",
        "#B77C38",
        53, 55,
        C.irisDark,
      ),
    );

    g(gaze, eye, 0, 0);

    oval(
      `owl-iris-${suffix}`,
      gaze,
      0, 0,
      51.5, 54,
      radial(
        C.irisLight,
        C.irisAmber,
        34,
        -7, -9,
      ),
    );

    oval(
      `owl-iris-inner-${suffix}`,
      gaze,
      0, 0.5,
      44, 46,
      gradient(
        C.irisGold,
        C.irisDark,
        44, 46,
        C.irisAmber,
      ),
      { opacity: 0.54 },
    );

    const fiberCount = 16;

    for (let i = 0; i < fiberCount; i++) {
      const a =
        i * Math.PI * 2 / fiberCount;

      path(
        `owl-iris-fiber-${suffix}-${i}`,
        gaze,
        Math.cos(a) * 22,
        Math.sin(a) * 23,
        irisFiber,
        i % 3 === 0
          ? C.irisLight
          : C.irisDark,
        {
          rotation:
            a * 180 / Math.PI - 90,
          scaleY:
            i % 3 === 0 ? 0.90 : 0.66,
          opacity:
            i % 3 === 0 ? 0.72 : 0.34,
        },
      );
    }

    line(
      `owl-iris-reflection-${suffix}`,
      gaze,
      0, 0,
      B(
        [-14, 19],
        [
          [-9, 24, -4, 25, 0, 25],
          [4, 25, 9, 24, 14, 19],
        ],
        false,
      ),
      C.irisLight,
      W.highlight,
      0.64,
    );

    g(pupil, gaze, 0, 0.6);

    oval(
      `owl-pupil-base-${suffix}`,
      pupil,
      0, 0,
      35.5, 39,
      gradient(
        C.pupilLight,
        C.pupilDark,
        36, 39,
        C.pupil,
      ),
      {
        stroke: {
          ...inner,
          thickness: W.detail,
        },
      },
    );

    oval(
      `owl-pupil-reflection-${suffix}`,
      pupil,
      4, 10,
      19, 11,
      C.reflectedLight,
      {
        opacity: 0.19,
        rotation: -16,
      },
    );

    oval(
      `owl-eye-glint-main-${suffix}`,
      pupil,
      -8.0, -9.6,
      11.8, 14,
      C.highlight,
      { rotation: -25 },
    );

    oval(
      `owl-eye-glint-secondary-${suffix}`,
      pupil,
      8.0, 9.2,
      5.1, 5.5,
      "#FFFFFF",
      { opacity: 0.87 },
    );

    oval(
      `owl-eye-glint-micro-${suffix}`,
      pupil,
      -2.2, -14.5,
      2.2, 2.2,
      "#FFFFFF",
      { opacity: 0.61 },
    );

    path(
      `owl-eye-upper-shadow-${suffix}`,
      eye,
      0, 0,
      B(
        [-27, -10],
        [
          [-23, -24, -11, -29, 0, -29],
          [11, -29, 23, -24, 27, -10],
          [17, -20, 9, -22, 0, -22],
          [-9, -22, -17, -20, -27, -10],
        ],
      ),
      C.ink,
      { opacity: 0.68 },
    );

    line(
      `owl-eye-ring-light-${suffix}`,
      eye,
      0, 0,
      B(
        [-21, -18],
        [
          [-17, -24, -10, -27, -4, -28],
        ],
        false,
      ),
      C.crownLight,
      W.detail,
      0.43,
    );

    // Upper eyelid.

    addGroup({
      id: upperClip,
      parent: socket,
      x: 0,
      y: 0,
      clipBy: clip,
    });

    g(upper, upperClip, 0, -42);

    path(
      `owl-upper-eyelid-surface-${suffix}`,
      upper,
      0, 0,
      upperLidShape,
      gradient(
        C.eyelidLight,
        C.eyelidShade,
        80, 80,
        C.face,
        0, -30,
      ),
    );

    line(
      `owl-moving-lash-${suffix}`,
      upper,
      0, 0,
      B(
        [-40, -2],
        [
          [-27, 1, -14, 6, 0, 6],
          [14, 6, 27, 1, 40, -2],
        ],
        false,
      ),
      C.ink,
      W.inner,
    );

    line(
      `owl-moving-lid-fold-${suffix}`,
      upper,
      0, -10,
      B(
        [-22, 0],
        [
          [-14, -2, -7, -3, 0, -3],
          [7, -3, 14, -2, 22, 0],
        ],
        false,
      ),
      C.faceRim,
      W.detail,
      0.32,
    );

    // Lower eyelid.

    addGroup({
      id: lowerClip,
      parent: socket,
      x: 0,
      y: 0,
      clipBy: clip,
    });

    g(lower, lowerClip, 0, 40);

    path(
      `owl-lower-eyelid-surface-${suffix}`,
      lower,
      0, 0,
      lowerLidShape,
      gradient(
        C.faceLight,
        C.eyelidShade,
        80, 54,
        C.face,
        0, 15,
      ),
    );

    line(
      `owl-lower-lash-${suffix}`,
      lower,
      0, 0,
      B(
        [-40, 5],
        [
          [-28, 2, -14, -5, 0, -5],
          [14, -5, 28, 2, 40, 5],
        ],
        false,
      ),
      C.ink,
      W.inner,
      0.82,
    );

    // Closed-eye finishing surface.

    oval(
      `owl-closed-surface-${suffix}`,
      socket,
      0, 0,
      63, 65,
      gradient(
        C.faceLight,
        C.faceShade,
        86, 84,
        C.face,
        0, 4,
      ),
      { opacity: 0 },
    );

    line(
      `owl-closed-crease-${suffix}`,
      socket,
      0, 6,
      B(
        [-25, 4],
        [
          [-17, -4, -9, -8, 0, -8],
          [9, -8, 17, -4, 25, 4],
        ],
        false,
      ),
      C.ink,
      W.outer,
      0,
    );

    line(
      `owl-closed-fold-${suffix}`,
      socket,
      0, -9,
      B(
        [-16, 2],
        [
          [-10, -2, -5, -3, 0, -3],
          [5, -3, 10, -2, 16, 2],
        ],
        false,
      ),
      C.faceRim,
      W.detail,
      0,
    );
  }

  // ==========================================================
  // 17. Expressive eyebrows
  // ==========================================================

  const browShape = B(
    [-24, 3],
    [
      [-21, -5, -10, -9, 1, -8],
      [12, -7, 22, -3, 23, 1],
      [24, 4, 18, 4, 11, 2],
      [4, 0, -4, -1, -12, 2],
      [-18, 5, -25, 6, -24, 3],
    ],
  );

  for (const [suffix, side] of sides) {
    const brow = `owl-brow-${suffix}`;

    const reflect = (p: Point[]): Point[] =>
      side === -1 ? p : mirror(p);

    path(
      `owl-brow-base-${suffix}`,
      brow,
      0, 0,
      reflect(browShape),
      gradient(
        C.plumageLight,
        C.plumageDark,
        50, 15,
        C.plumageMid,
      ),
    );

    line(
      `owl-brow-light-${suffix}`,
      brow,
      0, 0,
      reflect(
        B(
          [-19, -1],
          [
            [-15, -5, -6, -7, 3, -6],
          ],
          false,
        ),
      ),
      C.crownLight,
      W.highlight,
      0.54,
    );
  }

  // ==========================================================
  // 18. Compact hooked beak
  // ==========================================================

  oval(
    "owl-beak-contact",
    "owl-beak",
    0, 5,
    30, 29,
    C.faceRim,
    { opacity: 0.32 },
  );

  path(
    "owl-beak-lower",
    "owl-beak",
    0, 5,
    B(
      [0, -7],
      [
        [8, -7, 10, -3, 9, 3],
        [8, 10, 4, 15, 0, 15],
        [-4, 15, -8, 10, -9, 3],
        [-10, -3, -8, -7, 0, -7],
      ],
    ),
    gradient(
      C.beak,
      C.beakDark,
      20, 23,
    ),
    { stroke: inner },
  );

  path(
    "owl-beak-mouth-gap",
    "owl-beak",
    0, 8,
    B(
      [-7, 0],
      [
        [-4, -3, 4, -3, 7, 0],
        [5, 5, 2, 7, 0, 7],
        [-2, 7, -5, 5, -7, 0],
      ],
    ),
    C.ink,
    { opacity: 0 },
  );

  g("owl-beak-upper-group", "owl-beak");

  path(
    "owl-beak-upper",
    "owl-beak-upper-group",
    0, 0,
    B(
      [0, -11],
      [
        [8, -11, 14, -6, 14, 0],
        [14, 5, 9, 9, 5, 14],
        [3, 17, 1, 18, 0, 18],
        [-2, 18, -4, 15, -7, 11],
        [-11, 7, -14, 4, -14, 0],
        [-14, -6, -8, -11, 0, -11],
      ],
    ),
    gradient(
      C.beakLight,
      C.beakDark,
      28, 29,
      C.beak,
      0, 3,
    ),
    { stroke: inner },
  );

  path(
    "owl-beak-highlight",
    "owl-beak-upper-group",
    0, 0,
    B(
      [-9, -4],
      [
        [-8, -8, -3, -9, 1, -8],
        [5, -7, 6, -4, 3, -3],
        [-1, -2, -5, 1, -8, 0],
        [-10, -1, -10, -2, -9, -4],
      ],
    ),
    C.highlight,
    { opacity: 0.69 },
  );

  for (const side of [-1, 1] as const) {
    oval(
      `owl-beak-nostril-${side}`,
      "owl-beak-upper-group",
      side * 7, -1,
      2.2, 1.5,
      C.beakDark,
      {
        rotation: side * 18,
        opacity: 0.64,
      },
    );
  }

  // ==========================================================
  // 19. Acting timeline
  //
  //   0–18:   relaxed neutral expression
  //  18–36:   notice something
  //  36–53:   anticipation and blink
  //  53–84:   curious tilt and feather puff
  //  84–110:  sustained inquisitive expression
  // 110–132:  lower eyelids rise
  // 132–158:  contented closed-eye beat
  // 158–180:  return and wing-tip recovery
  // 180–198:  opposite gaze
  // 198–222:  smaller opposite tilt
  // 222–240:  relaxed recovery
  // 240–268:  natural double blink
  // 268–288:  neutral loop boundary
  // ==========================================================

  // ==========================================================
  // 20. Body breathing and feather puff
  // ==========================================================

  tr("owl-body", "scaleX", [
    [0, 1, E.breathe],
    [18, 1.008],
    [31, 1.016],
    [44, 1.005, E.anticipate],
    [58, 1.038, E.release],
    [76, 1.040, E.settle],
    [94, 1.031],
    [112, 1.025],
    [132, 1.018],
    [146, 1.025],
    [160, 1.011],
    [174, 1.023, E.settle],
    [188, 1.004],
    [205, 1.020],
    [222, 1.015],
    [242, 1.006],
    [270, 1],
    [END, 1],
  ]);

  tr("owl-body", "scaleY", [
    [0, 1, E.breathe],
    [18, 1.012],
    [31, 1.020],
    [44, 1.006, E.anticipate],
    [58, 0.948, E.release],
    [76, 1.030, E.settle],
    [94, 1.018],
    [112, 1.012],
    [132, 0.995],
    [146, 0.980],
    [160, 1.008],
    [174, 0.982],
    [188, 1.005],
    [205, 1.019],
    [222, 1.010],
    [242, 1.003],
    [270, 1],
    [END, 1],
  ]);

  tr("owl-body", "x", [
    [0, 0],
    [34, 0],
    [56, -0.5],
    [78, 0.5],
    [110, 0.3],
    [132, 0],
    [164, -0.4],
    [186, 0],
    [206, -0.3],
    [232, 0],
    [END, 0],
  ]);

  // ==========================================================
  // 21. Head tilt and expression-dependent positioning
  // ==========================================================

  tr("owl-neck", "x", [
    [0, 0],
    [20, 0],
    [36, 0.6],
    [48, 0.9, E.anticipate],
    [60, 0.2, E.release],
    [75, -2.1],
    [86, -2.5, E.settle],
    [106, -1.9],
    [126, -1.6],
    [143, -0.8],
    [160, 0.7],
    [177, 0],
    [190, 1.0],
    [204, 1.8],
    [222, 1.1],
    [245, 0],
    [END, 0],
  ]);

  tr("owl-neck", "y", [
    [0, -30],
    [18, -30.5],
    [33, -32],
    [46, -29, E.anticipate],
    [58, -26.5, E.release],
    [76, -26, E.settle],
    [94, -27],
    [112, -27.5],
    [132, -27],
    [145, -25.5],
    [160, -27.5],
    [174, -28],
    [187, -30],
    [201, -28],
    [221, -29],
    [250, -30],
    [END, -30],
  ]);

  tr("owl-neck", "rotation", [
    [0, 0],
    [22, 0],
    [38, -1.2],
    [50, -2.7, E.anticipate],
    [60, -2.0, E.release],
    [74, 8.5, E.release],
    [86, 10.2, E.settle],
    [102, 9.1],
    [120, 9.5],
    [137, 4.5],
    [146, 1.8],
    [160, -2.4, E.settle],
    [176, 0.4],
    [188, -0.8, E.release],
    [203, -7.2],
    [216, -6.2],
    [228, -3.3],
    [242, 0.7, E.settle],
    [260, 0],
    [END, 0],
  ]);

  tr("owl-head", "rotation", [
    [0, 0],
    [28, 0],
    [44, -0.7],
    [60, -0.9],
    [78, 1.1, E.settle],
    [94, 0.6],
    [120, 0.7],
    [139, 0.3],
    [160, -0.8],
    [179, 0.3],
    [205, -0.7],
    [224, -0.2],
    [251, 0],
    [END, 0],
  ]);

  tr("owl-head", "scaleX", [
    [0, 1],
    [20, 1],
    [34, 0.992],
    [58, 1.019, E.release],
    [76, 0.996, E.settle],
    [96, 1],
    [132, 1.009],
    [145, 1.019],
    [162, 1.005],
    [180, 1],
    [202, 0.994],
    [222, 1],
    [END, 1],
  ]);

  tr("owl-head", "scaleY", [
    [0, 1],
    [20, 1],
    [34, 1.018],
    [58, 0.974, E.release],
    [76, 1.007, E.settle],
    [96, 1],
    [132, 0.989],
    [145, 0.981],
    [162, 1.006],
    [180, 1],
    [202, 1.009],
    [222, 1],
    [END, 1],
  ]);

  // ==========================================================
  // 22. Shoulder motion
  // ==========================================================

  for (const [suffix, side] of sides) {
    const d =
      suffix === "L" ? 0 : 3;

    const wing =
      `owl-wing-${suffix}`;

    const flight =
      `owl-flight-${suffix}`;

    tr(wing, "x", [
      [0, side * 67],
      [30, side * 67],
      [45 + d, side * 66.5],
      [58 + d, side * 65.8, E.release],
      [74 + d, side * 67.2, E.settle],
      [90 + d, side * 67.1],
      [120 + d, side * 67.0],
      [145 + d, side * 66.4],
      [165 + d, side * 67.2],
      [185 + d, side * 67],
      [207 + d, side * 67.1],
      [235 + d, side * 67],
      [END, side * 67],
    ]);

    tr(wing, "y", [
      [0, -94],
      [30, -95],
      [45 + d, -94],
      [58 + d, -91.5, E.release],
      [74 + d, -96, E.settle],
      [90 + d, -95],
      [120 + d, -95],
      [145 + d, -92.5],
      [165 + d, -95],
      [185 + d, -94],
      [207 + d, -95],
      [235 + d, -94],
      [END, -94],
    ]);

    const shoulderRotation: MotionKey[] = [
      [0, 0],
      [30, 0.4],
      [45, -1.0, E.anticipate],
      [58, -2.4, E.release],
      [72, 5.4, E.settle],
      [84, 4.9],
      [102, 3.7],
      [122, 2.9],
      [143, -1.6],
      [156, -2.2, E.release],
      [169, 2.5, E.settle],
      [181, -0.7],
      [192, 0],
      [207, 1.8],
      [222, 1.2],
      [240, 0],
      [END, 0],
    ];

    tr(
      wing,
      "rotation",
      offsetKeys(
        delayedKeys(shoulderRotation, d),
        0,
        -side,
      ),
    );

    tr(wing, "scaleX", [
      [0, 1],
      [30, 1.007],
      [58 + d, 0.975, E.release],
      [74 + d, 1.025, E.settle],
      [90 + d, 1.019],
      [120 + d, 1.015],
      [146 + d, 0.995],
      [169 + d, 1.016],
      [186 + d, 1],
      [207 + d, 1.010],
      [240 + d, 1],
      [END, 1],
    ]);

    tr(wing, "scaleY", [
      [0, 1],
      [30, 1.006],
      [58 + d, 1.018, E.release],
      [74 + d, 0.984, E.settle],
      [90 + d, 1.007],
      [120 + d, 1.003],
      [146 + d, 1.010],
      [169 + d, 0.996],
      [188 + d, 1],
      [END, 1],
    ]);

    tr(flight, "rotation", [
      [0, 0],
      [34, 0],
      [62 + d, side * 1.5, E.release],
      [83 + d, -side * 4.0, E.settle],
      [100 + d, -side * 2.3],
      [122 + d, -side * 1.7],
      [158 + d, side * 2.6, E.release],
      [179 + d, -side * 1.8, E.settle],
      [193 + d, 0],
      [217 + d, -side * 1.1],
      [244 + d, 0],
      [END, 0],
    ]);

    tr(flight, "x", [
      [0, side * 5],
      [42, side * 5],
      [65 + d, side * 4.3],
      [85 + d, side * 8.2, E.release],
      [102 + d, side * 7.0],
      [126 + d, side * 6.2],
      [159 + d, side * 3.8],
      [179 + d, side * 6.7],
      [194 + d, side * 5],
      [218 + d, side * 5.8],
      [244 + d, side * 5],
      [END, side * 5],
    ]);

    tr(flight, "y", [
      [0, 19],
      [42, 19],
      [65 + d, 17.6],
      [85 + d, 21.5, E.release],
      [102 + d, 20.2, E.settle],
      [126 + d, 19.6],
      [159 + d, 17.5],
      [179 + d, 20.5],
      [194 + d, 19],
      [END, 19],
    ]);

    tr(flight, "scaleY", [
      [0, 1],
      [42, 1],
      [65 + d, 0.970],
      [85 + d, 1.042, E.release],
      [102 + d, 1.018, E.settle],
      [126 + d, 1.008],
      [159 + d, 0.978],
      [179 + d, 1.020],
      [194 + d, 1],
      [END, 1],
    ]);
  }

  // ==========================================================
  // 23. Actual wing-tip vertex deformation
  //
  // FIXED IN r5.1:
  //
  // Invalid legacy format:
  //   shapeId followed by #p and a single point index.
  //
  // Valid format:
  //   owl-wing-base-L#p0_1
  //   owl-wing-volume-L#p0_2
  //   owl-wing-inner-shade-L#p0_3
  //
  // Each reference is generated by enumeratePathVertices()
  // from the actual registered ShapeSpec.
  //
  // No hard-coded point counts or guessed point indices.
  // ==========================================================

  const tipMotion: MotionKey[] = [
    [0, 0],
    [34, 0],
    [50, 0.08, E.anticipate],
    [64, -0.34, E.release],
    [74, 0.25],
    [82, 1.00, E.settle],
    [95, 0.64],
    [112, 0.42],
    [129, 0.30],
    [144, 0.10],
    [158, -0.54, E.release],
    [171, -0.25],
    [179, 0.38, E.settle],
    [190, -0.10],
    [201, 0],
    [218, 0.25],
    [232, 0.08],
    [250, 0],
    [END, 0],
  ];

  function unwrapAngle(
    value: number,
    reference: number,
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

  function deformWingPoint(
    x: number,
    y: number,
    side: number,
    amount: number,
  ): Vec {
    const t = clamp(
      (y - 8) / 65,
      0,
      1,
    );

    const weight =
      t * t * (3 - 2 * t);

    return [
      x + side * 6.8 * amount * weight,
      y + 3.0 * amount * weight,
    ];
  }

  function deformWingVector(
    vx: number,
    vy: number,
    y: number,
    side: number,
    amount: number,
  ): Vec {
    const raw = (y - 8) / 65;
    const t = clamp(raw, 0, 1);

    const derivative =
      raw <= 0 || raw >= 1
        ? 0
        : (6 * t - 6 * t * t) / 65;

    const shear =
      side * 6.8 * amount * derivative;

    const stretch =
      1 + 3.0 * amount * derivative;

    return [
      vx + shear * vy,
      vy * stretch,
    ];
  }

  function changed(
    keys: MotionKey[],
  ): boolean {
    return (
      keys.length > 1 &&
      keys.some(
        (key) =>
          Math.abs(
            key[1] - keys[0][1],
          ) > 1e-6,
      )
    );
  }

  function addChangedTrack(
    target: string,
    property: TrackSpec["property"],
    keys: MotionKey[],
  ): void {
    if (changed(keys)) {
      tr(target, property, keys);
    }
  }

  function deformPath(
    shapeId: string,
    side: number,
    timing: MotionKey[],
    strength: number,
  ): void {
    const shape = shapeById.get(shapeId);

    if (!shape) {
      throw new Error(
        `Deformable shape '${shapeId}' does not exist.`,
      );
    }

    if (shape.type !== "polygon") {
      throw new Error(
        `Deformable shape '${shapeId}' is not a polygon.`,
      );
    }

    // Enumerate the actual emitted path geometry.
    //
    // For single-path geometry, all generated targets use
    // subpathIndex = 0. Explicit compound paths retain
    // their actual subpath indices.

    const references =
      enumeratePathVertices(shape);

    if (references.length === 0) {
      throw new Error(
        `Deformable shape '${shapeId}' has no vertices.`,
      );
    }

    for (const reference of references) {
      const target =
        vertexTarget(reference);

      // Resolve the canonical reference again before
      // constructing any keyframes.

      const point =
        resolveVertexTarget(
          target,
          shapeById,
        );

      const keysX: MotionKey[] = [];
      const keysY: MotionKey[] = [];

      const keysInDistance: MotionKey[] = [];
      const keysOutDistance: MotionKey[] = [];

      const keysInRotation: MotionKey[] = [];
      const keysOutRotation: MotionKey[] = [];

      const c = point.cubic;

      const originalOutRotation =
        c?.rotation ?? 0;

      const originalInRotation =
        c?.inRotation ??
        originalOutRotation + 180;

      const originalInDistance =
        c?.inDistance ??
        c?.distance ??
        0;

      const originalOutDistance =
        c?.outDistance ??
        c?.distance ??
        0;

      const inRad =
        originalInRotation * Math.PI / 180;

      const outRad =
        originalOutRotation * Math.PI / 180;

      const inVector: Vec = [
        Math.cos(inRad) * originalInDistance,
        Math.sin(inRad) * originalInDistance,
      ];

      const outVector: Vec = [
        Math.cos(outRad) * originalOutDistance,
        Math.sin(outRad) * originalOutDistance,
      ];

      let previousInRotation =
        originalInRotation;

      let previousOutRotation =
        originalOutRotation;

      for (const [f, value, easing] of timing) {
        const amount =
          value * strength;

        const [x, y] = deformWingPoint(
          point.x,
          point.y,
          side,
          amount,
        );

        const atBoundary =
          f === 0 || f === END;

        keysX.push([
          f,
          atBoundary ? point.x : x,
          easing,
        ]);

        keysY.push([
          f,
          atBoundary ? point.y : y,
          easing,
        ]);

        if (!c) {
          continue;
        }

        const incoming = deformWingVector(
          inVector[0],
          inVector[1],
          point.y,
          side,
          amount,
        );

        const outgoing = deformWingVector(
          outVector[0],
          outVector[1],
          point.y,
          side,
          amount,
        );

        const il = Math.hypot(
          incoming[0],
          incoming[1],
        );

        const ol = Math.hypot(
          outgoing[0],
          outgoing[1],
        );

        // Preserve a continuous tangent direction when
        // one of the two handle lengths is zero.

        const calculatedOutRotation =
          ol > 1e-8
            ? angle(
                outgoing[0],
                outgoing[1],
              )
            : il > 1e-8
              ? angle(
                  -incoming[0],
                  -incoming[1],
                )
              : originalOutRotation;

        const calculatedInRotation =
          il > 1e-8
            ? angle(
                incoming[0],
                incoming[1],
              )
            : calculatedOutRotation + 180;

        const ir =
          atBoundary
            ? originalInRotation
            : unwrapAngle(
                calculatedInRotation,
                previousInRotation,
              );

        const or =
          atBoundary
            ? originalOutRotation
            : unwrapAngle(
                calculatedOutRotation,
                previousOutRotation,
              );

        keysInDistance.push([
          f,
          atBoundary
            ? originalInDistance
            : il,
          easing,
        ]);

        keysOutDistance.push([
          f,
          atBoundary
            ? originalOutDistance
            : ol,
          easing,
        ]);

        keysInRotation.push([
          f,
          ir,
          easing,
        ]);

        keysOutRotation.push([
          f,
          or,
          easing,
        ]);

        previousInRotation = ir;
        previousOutRotation = or;
      }

      // Position tracks are valid for every actual vertex.

      addChangedTrack(
        target,
        "x",
        keysX,
      );

      addChangedTrack(
        target,
        "y",
        keysY,
      );

      if (!c) {
        continue;
      }

      // Handle-distance properties must match the actual
      // cubic vertex representation.

      if (
        c.inDistance !== undefined &&
        c.outDistance !== undefined
      ) {
        addChangedTrack(
          target,
          "inDistance",
          keysInDistance,
        );

        addChangedTrack(
          target,
          "outDistance",
          keysOutDistance,
        );
      } else if (c.distance !== undefined) {
        const distanceKeys: MotionKey[] =
          keysOutDistance.map(
            ([f, outDistance, easing], i) => [
              f,
              (
                outDistance +
                keysInDistance[i][1]
              ) * 0.5,
              easing,
            ],
          );

        addChangedTrack(
          target,
          "distance",
          distanceKeys,
        );
      }

      // Incoming rotation is only animated for vertices
      // that actually have a detached incoming handle.

      if (c.inRotation !== undefined) {
        addChangedTrack(
          target,
          "inRotation",
          keysInRotation,
        );
      }

      addChangedTrack(
        target,
        "outRotation",
        keysOutRotation,
      );
    }
  }

  // Every deformable path was registered during drawing.
  // The shape ID, subpath index and point index are never
  // reconstructed from unrelated arrays.

  for (const entry of deformablePaths) {
    const delay =
      entry.suffix === "L" ? 0 : 3;

    deformPath(
      entry.shapeId,
      entry.side,
      delayedKeys(tipMotion, delay),
      entry.strength,
    );
  }

  // ==========================================================
  // 24. Ear-feather follow-through
  // ==========================================================

  for (const [suffix, side] of sides) {
    const d =
      suffix === "L" ? 0 : 3;

    const tuft =
      `owl-tuft-${suffix}`;

    tr(tuft, "rotation", [
      [0, 0],
      [24, 0],
      [39 + d, side * 1.3],
      [59 + d, side * 2.1],
      [78 + d, -side * 2.6],
      [91 + d, side * 1.8, E.settle],
      [108 + d, -side * 0.8],
      [126 + d, -side * 0.4],
      [147 + d, side * 1.8],
      [164 + d, -side * 2.0],
      [181 + d, 0],
      [200 + d, -side * 1.8],
      [216 + d, side * 1.2],
      [239 + d, 0],
      [END, 0],
    ]);

    tr(tuft, "scaleY", [
      [0, 1],
      [24, 1],
      [39 + d, 1.012],
      [59 + d, 0.95],
      [82 + d, 1.015, E.release],
      [101 + d, 1.004],
      [126 + d, 1],
      [145 + d, 0.958],
      [168 + d, 1.012],
      [186 + d, 1],
      [END, 1],
    ]);
  }

  // ==========================================================
  // 25. Tail response
  // ==========================================================

  tr("owl-tail", "rotation", [
    [0, 0],
    [38, 0.4],
    [60, -2.0],
    [85, 2.5, E.release],
    [107, 1.0, E.settle],
    [130, 0.4],
    [160, -2.0],
    [181, 0.5],
    [217, -0.9],
    [246, 0],
    [END, 0],
  ]);

  tr("owl-tail", "scaleY", [
    [0, 1],
    [40, 1],
    [60, 0.95],
    [85, 1.025, E.release],
    [107, 1.008],
    [130, 1],
    [160, 0.978],
    [186, 1],
    [END, 1],
  ]);

  // ==========================================================
  // 26. Expressive gaze
  // ==========================================================

  const gazeX: MotionKey[] = [
    [0, 0],
    [13, 0, E.saccade],
    [18, 0.8, E.saccade],
    [24, 2.8, E.settle],
    [32, 3.0, E.hold],
    [43, 3.0],
    [56, 2.7],
    [72, 2.6],
    [86, 2.8],
    [104, 2.5],
    [112, 1.5],
    [126, 0.5],
    [138, 0],
    [158, 0],
    [179, 0, E.saccade],
    [185, -2.7, E.settle],
    [191, -3.0],
    [205, -2.8],
    [216, -2.9],
    [229, -1.3],
    [237, 0],
    [END, 0],
  ];

  const gazeY: MotionKey[] = [
    [0, 0],
    [13, 0],
    [24, -1.4, E.saccade],
    [36, -1.7],
    [56, -1.1],
    [72, -0.8],
    [96, -1.1],
    [112, 0],
    [132, 0.7],
    [146, 0.7],
    [162, 0],
    [179, 0],
    [186, -1.0],
    [205, -0.8],
    [216, -0.7],
    [237, 0],
    [END, 0],
  ];

  const pupilX: MotionKey[] = [
    [0, 0],
    [13, 0, E.saccade],
    [18, 1.0, E.saccade],
    [24, 4.8, E.settle],
    [32, 5.0, E.hold],
    [43, 5.0],
    [56, 4.8],
    [72, 5.0],
    [86, 4.8],
    [104, 4.3],
    [112, 2.4],
    [126, 0.6],
    [138, 0],
    [158, 0],
    [179, 0, E.saccade],
    [185, -4.8, E.settle],
    [191, -5.0],
    [205, -4.7],
    [216, -5.0],
    [229, -2.3],
    [237, 0],
    [END, 0],
  ];

  const pupilY: MotionKey[] = [
    [0, 0.6],
    [13, 0.6],
    [24, -2.7, E.saccade],
    [36, -2.9],
    [56, -1.7],
    [72, -1.0],
    [96, -1.4],
    [112, 0.3],
    [132, 1.4],
    [146, 1.4],
    [162, 0.6],
    [179, 0.6],
    [186, -1.9],
    [205, -1.4],
    [216, -1.1],
    [237, 0.6],
    [END, 0.6],
  ];

  const dilation: MotionKey[] = [
    [0, 1],
    [15, 1, E.anticipate],
    [24, 0.94, E.settle],
    [34, 0.96],
    [54, 0.97],
    [72, 0.97],
    [92, 0.985],
    [112, 1.045],
    [132, 1.055],
    [146, 1.04],
    [160, 1.02],
    [177, 1],
    [186, 0.94, E.settle],
    [205, 0.97],
    [216, 0.96],
    [235, 1],
    [END, 1],
  ];

  for (const [suffix] of sides) {
    const gaze =
      `owl-gaze-${suffix}`;

    const pupil =
      `owl-pupil-${suffix}`;

    tr(gaze, "x", gazeX);
    tr(gaze, "y", gazeY);

    tr(pupil, "x", pupilX);
    tr(pupil, "y", pupilY);

    tr(pupil, "scaleX", dilation);
    tr(pupil, "scaleY", dilation);
  }

  // ==========================================================
  // 27. Asymmetric eyebrows
  // ==========================================================

  tr("owl-brow-L", "y", [
    [0, -32],
    [13, -32],
    [19, -36, E.release],
    [29, -41, E.settle],
    [39, -39],
    [50, -34],
    [62, -39, E.release],
    [72, -40],
    [84, -39],
    [104, -38],
    [118, -35],
    [132, -32],
    [145, -31],
    [158, -32],
    [175, -32],
    [187, -34],
    [205, -33],
    [216, -33],
    [235, -32],
    [END, -32],
  ]);

  tr("owl-brow-R", "y", [
    [0, -32],
    [16, -32],
    [29, -35],
    [43, -33],
    [53, -31],
    [72, -32],
    [86, -33],
    [104, -32],
    [118, -33],
    [132, -32],
    [145, -31],
    [158, -32],
    [175, -32],
    [185, -39, E.release],
    [195, -41, E.settle],
    [205, -40],
    [216, -40],
    [229, -36],
    [240, -32],
    [END, -32],
  ]);

  tr("owl-brow-L", "x", [
    [0, -38],
    [15, -38],
    [30, -40],
    [43, -39.5],
    [72, -40],
    [102, -39],
    [132, -38],
    [145, -38.5],
    [162, -38],
    [216, -38],
    [240, -38],
    [END, -38],
  ]);

  tr("owl-brow-R", "x", [
    [0, 38],
    [30, 38],
    [72, 38],
    [132, 38],
    [145, 38.5],
    [162, 38],
    [185, 40],
    [205, 40],
    [216, 40],
    [240, 38],
    [END, 38],
  ]);

  tr("owl-brow-L", "rotation", [
    [0, 0],
    [13, 0],
    [24, -7.0, E.release],
    [36, -8.5, E.settle],
    [50, -2.0],
    [64, -7.0, E.release],
    [76, -9.0],
    [96, -7.5],
    [112, -5.0],
    [132, -1.5],
    [145, 1.5],
    [158, 0],
    [177, 0],
    [190, -2.5],
    [216, -1.5],
    [238, 0],
    [END, 0],
  ]);

  tr("owl-brow-R", "rotation", [
    [0, 0],
    [16, 0],
    [30, 2.5],
    [43, 1.5],
    [54, -0.5],
    [72, 0.5],
    [94, 1.0],
    [112, 2.5],
    [132, 1.5],
    [145, -1.5],
    [158, 0],
    [177, 0],
    [187, 7.5, E.release],
    [199, 9.0, E.settle],
    [216, 8.5],
    [229, 4.5],
    [241, 0],
    [END, 0],
  ]);

  tr("owl-brow-L", "scaleX", [
    [0, 1],
    [15, 1],
    [30, 0.94],
    [50, 1.025],
    [72, 0.95],
    [104, 0.97],
    [132, 1.045],
    [145, 1.06],
    [162, 1],
    [END, 1],
  ]);

  tr("owl-brow-R", "scaleX", [
    [0, 1],
    [30, 0.98],
    [72, 1.015],
    [104, 1],
    [132, 1.045],
    [145, 1.06],
    [162, 1],
    [188, 0.95],
    [216, 0.95],
    [240, 1],
    [END, 1],
  ]);

  tr("owl-brow-L", "scaleY", [
    [0, 1],
    [15, 1],
    [30, 1.12],
    [50, 0.94],
    [72, 1.10],
    [104, 1.04],
    [132, 0.90],
    [145, 0.88],
    [162, 1],
    [END, 1],
  ]);

  tr("owl-brow-R", "scaleY", [
    [0, 1],
    [30, 1.04],
    [72, 0.98],
    [104, 1],
    [132, 0.90],
    [145, 0.88],
    [162, 1],
    [188, 1.12],
    [216, 1.10],
    [240, 1],
    [END, 1],
  ]);

  // ==========================================================
  // 28. Upper and lower eyelid acting
  // ==========================================================

  type LidPose = {
    f: number;
    upper: number;
    lower: number;
    surface: number;
    crease: number;
    fold: number;
    lash: number;
    easing?: Easing;
  };

  const pose = (
    f: number,
    upper: number,
    lower: number,
    surface = 0,
    crease = 0,
    fold = 0,
    lash = 1,
    easing: Easing = E.smooth,
  ): LidPose => ({
    f,
    upper,
    lower,
    surface,
    crease,
    fold,
    lash,
    easing,
  });

  function addNaturalBlink(
    list: LidPose[],
    start: number,
    closeFrames: number,
    holdFrames: number,
    openFrames: number,
    baseUpper = -42,
    baseLower = 40,
  ): void {
    const shut =
      start + closeFrames;

    const reopen =
      shut + holdFrames;

    const mid =
      start + Math.max(
        1,
        Math.floor(closeFrames / 2),
      );

    const openMid =
      reopen + Math.max(
        2,
        Math.floor(openFrames * 0.4),
      );

    const end =
      reopen + openFrames;

    list.push(
      pose(
        start,
        baseUpper,
        baseLower,
        0, 0, 0, 1,
        E.close,
      ),

      pose(
        mid,
        -12,
        35,
        0, 0, 0, 1,
        E.release,
      ),

      pose(
        shut,
        36,
        28,
        1, 1, 0.46, 0,
        E.hold,
      ),

      pose(
        reopen,
        36,
        28,
        1, 1, 0.46, 0,
        E.open,
      ),

      pose(
        openMid,
        -23,
        37,
        0, 0, 0, 1,
        E.settle,
      ),

      pose(
        end,
        baseUpper,
        baseLower,
        0, 0, 0, 1,
        E.smooth,
      ),
    );
  }

  for (const [suffix, side] of sides) {
    const d =
      suffix === "L" ? 0 : 1;

    const upper =
      `owl-lid-${suffix}`;

    const lower =
      `owl-lower-lid-${suffix}`;

    const poses: LidPose[] = [
      pose(0, -42, 40),
      pose(12, -42, 40),
      pose(21, -44, 42),
      pose(34, -44, 42),
      pose(39, -42, 40),
    ];

    addNaturalBlink(
      poses,
      42 + d,
      5,
      2,
      9,
      -43,
      41,
    );

    // Curious asymmetric open-eye pose.

    poses.push(
      pose(
        64,
        side === -1 ? -44 : -34,
        41,
      ),

      pose(
        72,
        side === -1 ? -44 : -32,
        side === -1 ? 41 : 39,
      ),

      pose(
        88,
        side === -1 ? -43 : -34,
        40,
      ),

      pose(
        104,
        -42,
        40,
      ),
    );

    // Contented narrowing and closed-eye hold.

    poses.push(
      pose(
        110 + d,
        -42,
        39,
        0, 0, 0, 1,
        E.breathe,
      ),

      pose(
        118 + d,
        -39,
        31,
        0, 0, 0, 1,
        E.smooth,
      ),

      pose(
        128 + d,
        -29,
        23,
        0, 0, 0, 1,
        E.smooth,
      ),

      pose(
        135 + d,
        -15,
        20,
        0, 0, 0, 1,
        E.close,
      ),

      pose(
        140 + d,
        12,
        18,
        0, 0, 0, 1,
        E.release,
      ),

      pose(
        143 + d,
        36,
        18,
        1, 1, 0.58, 0,
        E.hold,
      ),

      pose(
        149 + d,
        36,
        18,
        1, 1, 0.58, 0,
        E.open,
      ),

      pose(
        154 + d,
        -14,
        24,
        0, 0, 0, 1,
        E.settle,
      ),

      pose(
        164 + d,
        -39,
        35,
        0, 0, 0, 1,
        E.smooth,
      ),

      pose(
        174,
        -42,
        40,
      ),
    );

    // Opposite glance.

    poses.push(
      pose(
        180,
        -42,
        40,
        0, 0, 0, 1,
        E.release,
      ),

      pose(
        190,
        side === 1 ? -44 : -34,
        41,
      ),

      pose(
        204,
        side === 1 ? -44 : -32,
        side === 1 ? 41 : 39,
      ),

      pose(
        216,
        side === 1 ? -43 : -33,
        40,
      ),

      pose(
        230,
        -42,
        40,
      ),
    );

    // Natural double blink.

    addNaturalBlink(
      poses,
      234 + d,
      5,
      2,
      8,
    );

    addNaturalBlink(
      poses,
      255 + d,
      4,
      2,
      8,
    );

    poses.push(
      pose(278, -42, 40),
      pose(END, -42, 40),
    );

    const upperKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.upper,
        p.easing,
      ]);

    const lowerKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.lower,
        p.easing,
      ]);

    const surfaceKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.surface,
        p.easing,
      ]);

    const creaseKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.crease,
        p.easing,
      ]);

    const foldKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.fold,
        p.easing,
      ]);

    const lashKeys: MotionKey[] =
      poses.map((p) => [
        p.f,
        p.lash,
        p.easing,
      ]);

    tr(
      upper,
      "y",
      upperKeys,
    );

    tr(
      lower,
      "y",
      lowerKeys,
    );

    tr(
      `owl-closed-surface-${suffix}`,
      "opacity",
      surfaceKeys,
    );

    tr(
      `owl-closed-crease-${suffix}`,
      "opacity",
      creaseKeys,
    );

    tr(
      `owl-closed-fold-${suffix}`,
      "opacity",
      foldKeys,
    );

    tr(
      `owl-moving-lash-${suffix}`,
      "opacity",
      lashKeys,
    );

    tr(
      `owl-lower-lash-${suffix}`,
      "opacity",
      offsetKeys(lashKeys, 0, 0.82),
    );
  }

  // ==========================================================
  // 29. Cheek acting
  // ==========================================================

  for (const [suffix, side] of sides) {
    const d =
      suffix === "L" ? 0 : 2;

    const cheek =
      `owl-cheek-${suffix}`;

    tr(cheek, "y", [
      [0, 25],
      [30, 25],
      [72, 24.5],
      [104, 25],
      [115 + d, 24],
      [128 + d, 21.5, E.release],
      [143 + d, 20.5],
      [150 + d, 20.8],
      [164 + d, 24.5],
      [178, 25],
      [205, 24.5],
      [230, 25],
      [END, 25],
    ]);

    tr(cheek, "x", [
      [0, side * 65],
      [104, side * 65],
      [128 + d, side * 63.8],
      [145 + d, side * 63.5],
      [164 + d, side * 64.8],
      [178, side * 65],
      [END, side * 65],
    ]);

    tr(cheek, "scaleX", [
      [0, 1],
      [104, 1],
      [128 + d, 1.10],
      [145 + d, 1.14],
      [164 + d, 1.02],
      [178, 1],
      [END, 1],
    ]);

    tr(cheek, "scaleY", [
      [0, 1],
      [104, 1],
      [128 + d, 0.91],
      [145 + d, 0.87],
      [164 + d, 0.98],
      [178, 1],
      [END, 1],
    ]);

    tr(
      `owl-cheek-core-${suffix}`,
      "opacity",
      [
        [0, 0.50],
        [30, 0.51],
        [72, 0.60],
        [104, 0.58],
        [118 + d, 0.62],
        [135 + d, 0.76],
        [145 + d, 0.78],
        [158 + d, 0.65],
        [175, 0.50],
        [205, 0.58],
        [230, 0.50],
        [END, 0.50],
      ],
    );

    tr(
      `owl-cheek-soft-${suffix}`,
      "opacity",
      [
        [0, 0.64],
        [72, 0.69],
        [104, 0.66],
        [128 + d, 0.77],
        [145 + d, 0.81],
        [164 + d, 0.66],
        [178, 0.64],
        [205, 0.68],
        [230, 0.64],
        [END, 0.64],
      ],
    );
  }

  // ==========================================================
  // 30. Beak acting
  // ==========================================================

  tr("owl-beak-upper-group", "y", [
    [0, 0],
    [15, 0],
    [24, -1.5, E.release],
    [34, -2.1],
    [42, -1.0],
    [56, 0],
    [104, 0],
    [128, 0.5],
    [145, 0.7],
    [164, 0],
    [184, 0],
    [193, -1.1],
    [210, -0.6],
    [230, 0],
    [END, 0],
  ]);

  tr("owl-beak-mouth-gap", "opacity", [
    [0, 0],
    [15, 0],
    [26, 0.62, E.release],
    [34, 0.76],
    [45, 0.26],
    [56, 0],
    [184, 0],
    [194, 0.30],
    [210, 0.12],
    [230, 0],
    [END, 0],
  ]);

  tr("owl-beak", "scaleY", [
    [0, 1],
    [15, 1],
    [30, 1.055, E.release],
    [45, 1.015],
    [58, 0.970],
    [76, 1.025],
    [96, 1],
    [118, 0.980],
    [136, 0.925],
    [145, 0.915],
    [162, 0.990],
    [178, 1],
    [194, 1.025],
    [216, 1.010],
    [235, 1],
    [END, 1],
  ]);

  tr("owl-beak", "scaleX", [
    [0, 1],
    [15, 1],
    [30, 0.970],
    [58, 1.018],
    [76, 0.985],
    [96, 1],
    [118, 1.025],
    [136, 1.065],
    [145, 1.075],
    [162, 1.010],
    [178, 1],
    [194, 0.985],
    [216, 1],
    [END, 1],
  ]);

  // ==========================================================
  // 31. Ground shadow response
  // ==========================================================

  tr("owl-shadow-soft", "scaleX", [
    [0, 1],
    [30, 1.013],
    [58, 1.030],
    [76, 1.034],
    [94, 1.024],
    [120, 1.018],
    [145, 1.026],
    [164, 1.010],
    [178, 1.018],
    [190, 1],
    [205, 1.015],
    [244, 1],
    [END, 1],
  ]);

  tr("owl-shadow-soft", "opacity", [
    [0, softOpacity],
    [30, softOpacity],
    [58, softOpacity * 1.08],
    [76, softOpacity * 1.02],
    [120, softOpacity],
    [145, softOpacity * 1.05],
    [164, softOpacity],
    [205, softOpacity * 1.02],
    [244, softOpacity],
    [END, softOpacity],
  ]);

  tr("owl-shadow-contact", "scaleX", [
    [0, 1],
    [58, 1.018],
    [76, 1.010],
    [120, 1],
    [145, 1.012],
    [178, 1],
    [END, 1],
  ]);

  // ==========================================================
  // 32. Final integrity validation
  //
  // Validate the final scene, rather than relying solely
  // on the state captured during construction.
  //
  // Checks:
  // - Existing shape IDs.
  // - Canonical vertex target format.
  // - Existing subpath indices.
  // - Existing point indices.
  // - Compatible vertex properties.
  // - Existing group/shape animation targets.
  // - Existing clipping source shapes.
  // - Strictly increasing keyframe indices.
  // - Finite numeric values.
  // - Exact loop-boundary values.
  // ==========================================================

  const finalShapeById =
    new Map<string, ShapeSpec>();

  for (const shape of shapes) {
    if (finalShapeById.has(shape.id)) {
      throw new Error(
        `Duplicate final shape ID '${shape.id}'.`,
      );
    }

    finalShapeById.set(
      shape.id,
      shape,
    );
  }

  const finalGroupIds = new Set<string>();

  for (const group of groups) {
    if (finalGroupIds.has(group.id)) {
      throw new Error(
        `Duplicate final group ID '${group.id}'.`,
      );
    }

    if (finalShapeById.has(group.id)) {
      throw new Error(
        `Group '${group.id}' conflicts with a shape ID.`,
      );
    }

    finalGroupIds.add(group.id);

    if (
      group.id.startsWith("owl-") &&
      group.clipBy !== undefined &&
      !finalShapeById.has(group.clipBy)
    ) {
      throw new Error(
        `Group '${group.id}' references missing ` +
        `clipping shape '${group.clipBy}'.`,
      );
    }
  }

  for (const entry of deformablePaths) {
    const shape =
      finalShapeById.get(entry.shapeId);

    if (!shape) {
      throw new Error(
        `Missing final deformable shape '${entry.shapeId}'.`,
      );
    }

    const subpaths =
      getPathSubpaths(shape);

    if (subpaths.length === 0) {
      throw new Error(
        `Deformable shape '${entry.shapeId}' has no subpaths.`,
      );
    }

    if (subpaths.some((points) => points.length === 0)) {
      throw new Error(
        `Deformable shape '${entry.shapeId}' ` +
        "contains an empty subpath.",
      );
    }
  }

  for (const track of tracks) {
    const target = track.target;

    if (target.includes("#p")) {
      const point =
        resolveVertexTarget(
          target,
          finalShapeById,
        );

      validateVertexProperty(
        target,
        track.property,
        point,
      );
    } else {
      if (
        !finalShapeById.has(target) &&
        !finalGroupIds.has(target)
      ) {
        throw new Error(
          `Final animation target '${target}' does not exist.`,
        );
      }
    }

    let previousFrame = -1;

    for (const key of track.keyframes) {
      if (
        !Number.isInteger(key.frame) ||
        key.frame < 0 ||
        key.frame > duration ||
        key.frame <= previousFrame
      ) {
        throw new Error(
          `Invalid frame sequence for ` +
          `'${target}:${track.property}'.`,
        );
      }

      if (
        key.value === undefined ||
        !Number.isFinite(key.value)
      ) {
        throw new Error(
          `Invalid numeric keyframe for ` +
          `'${target}:${track.property}'.`,
        );
      }

      previousFrame = key.frame;
    }

    const first =
      track.keyframes[0];

    const last =
      track.keyframes[
        track.keyframes.length - 1
      ];

    if (
      !first ||
      !last ||
      first.frame !== 0 ||
      last.frame !== duration
    ) {
      throw new Error(
        `Track '${target}:${track.property}' ` +
        "does not span the complete loop.",
      );
    }

    if (
      first.value === undefined ||
      last.value === undefined ||
      Math.abs(
        first.value - last.value,
      ) > 1e-6
    ) {
      throw new Error(
        `Loop boundary mismatch in ` +
        `'${target}:${track.property}'.`,
      );
    }
  }

  // ==========================================================
  // 33. Register idle animation
  //
  // All vertex targets now use:
  //   <shapeId>#p<subpathIndex>_<pointIndex>
  //
  // All targets refer to geometry present in scene.shapes.
  // Every deformable wing uses one explicit closed subpath.
  // Every vertex track is generated from its actual points.
  //
  // No global scale reduction.
  // No detached rigid feather-tip plates.
  // No iris compression.
  // No cumulative root movement.
  // ==========================================================

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks,
  });
}
