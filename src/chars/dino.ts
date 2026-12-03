// rive-mcp — dino
// Original vector character: a sleepy baby dinosaur.
//
// Design:
//   Jade-green skin, warm vanilla belly, apricot dorsal plates.
//   Oversized head, rounded muzzle, powerful little feet,
//   tapered curling tail and expressive sleepy eyes.
//
// Animation:
//   Tail wag, alternating foot stomps, breathing, blinking,
//   anticipation, full yawn and relaxed recovery.
//
// Nominal duration: 288 frames / 60 fps / 4.8 seconds.
// Compatible with the supplied SceneSpec / ShapeSpec / TrackSpec.
//
// Note:
//   Palette intentionally art-directed rather than inherited.
//   Duration is constrained to 240–300 frames after speed adjustment.
//   Actual .riv serialization and runtime rendering remain unverified.

import type {
  SceneSpec,
  ShapeSpec,
  TrackSpec
} from "../rivWriter.js";

type Point = NonNullable<ShapeSpec["points"]>[number];
type Gradient = NonNullable<
  NonNullable<ShapeSpec["fill"]>["gradient"]
>;
type Easing = NonNullable<
  TrackSpec["keyframes"][number]["easing"]
>;
type Key = [number, number, Easing?];

function mix(a: string, b: string, t: number): string {
  const parse = (c: string) =>
    [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

  const aa = parse(a);
  const bb = parse(b);
  const amount = Math.max(0, Math.min(1, t));

  return "#" + aa.map((v, i) =>
    Math.round(v + (bb[i] - v) * amount)
      .toString(16)
      .padStart(2, "0")
  ).join("");
}

// Symmetric cubic Bézier vertex.
// rotation describes the outgoing tangent direction.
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

// Asymmetric cubic Bézier vertex.
function curve(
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
      inDistance,
      outDistance
    }
  };
}

function gradient(
  a: string,
  b: string,
  w: number,
  h: number,
  middle?: string
): Gradient {
  return {
    type: "linear",
    start: {
      x: -w * 0.32,
      y: -h * 0.46
    },
    end: {
      x: w * 0.38,
      y: h * 0.46
    },
    stops: middle
      ? [
          { color: a, position: 0 },
          { color: middle, position: 0.48 },
          { color: b, position: 1 }
        ]
      : [
          { color: a, position: 0 },
          { color: b, position: 1 }
        ]
  };
}

export function buildChar(
  scene: SceneSpec,
  pal: Record<string, string>,
  speed: number,
  theme: "light" | "dark"
): void {
  const shapes = (scene.shapes ??= []);
  const groups = (scene.groups ??= []);
  const animations = (scene.animations ??= []);
  const tracks: TrackSpec[] = [];

  // Art-directed palette.
  // Keep this character recognizable across gallery palettes.
  void pal;

  const C = {
    ink: theme === "dark" ? "#183535" : "#243D3C",

    skinLight: "#B6E6A0",
    skin: "#77C99A",
    skinMid: "#63B88B",
    skinShade: "#429579",
    skinDeep: "#327662",

    muzzleLight: "#D5EDB5",
    muzzle: "#AFDDA0",
    muzzleShade: "#79BD89",

    bellyLight: "#FFF5D6",
    belly: "#F4DCA3",
    bellyShade: "#D7B77A",

    plateLight: "#FFD29A",
    plate: "#F3A568",
    plateShade: "#CC7952",

    blush: "#F28F86",
    blushLight: "#FFB6A0",

    mouth: "#58373F",
    mouthDeep: "#392B38",
    tongue: "#E9939C",
    tongueLight: "#FFC0BE",

    eyeWhite: "#FFFBEA",
    iris: "#53784D",
    irisLight: "#9DC77B",
    pupil: "#202F32",

    clawLight: "#FFF5DB",
    clawShade: "#CFC6A4",

    highlight: "#F4FFCE",
    white: "#FFFFFF",

    shadow: theme === "dark"
      ? "#030C12"
      : "#405C4B"
  };

  // Shared line-weight tokens.
  const OUTLINE = 3.2;
  const SECONDARY = 2.1;
  const DETAIL = 1.45;

  const SOFT: Easing = [0.42, 0, 0.58, 1];
  const DRIFT: Easing = [0.37, 0, 0.63, 1];
  const ANTICIPATE: Easing = [0.55, 0.03, 0.85, 0.45];
  const RELEASE: Easing = [0.16, 0.80, 0.32, 1];
  const IMPACT: Easing = [0.62, 0.04, 0.90, 0.65];
  const SETTLE: Easing = [0.20, 0.72, 0.28, 1];
  const BLINK_DOWN: Easing = [0.55, 0, 0.85, 0.35];
  const BLINK_UP: Easing = [0.15, 0.65, 0.30, 1];

  // Namespaced IDs prevent accidental collisions.
  const id = (name: string): string => `dino-${name}`;

  function g(
    name: string,
    parent = "root",
    x = 0,
    y = 0,
    extra: Partial<
      NonNullable<SceneSpec["groups"]>[number]
    > = {}
  ): void {
    groups.push({
      id: id(name),
      parent: parent === "root" ? "root" : id(parent),
      x,
      y,
      ...extra
    });
  }

  function stroke(thickness = OUTLINE): ShapeSpec["stroke"] {
    return {
      color: C.ink,
      thickness,
      cap: "round",
      join: "round"
    };
  }

  function oval(
    name: string,
    parent: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    shapes.push({
      id: id(name),
      parent: id(parent),
      type: "ellipse",
      x,
      y,
      width,
      height,
      fill: { color },
      ...extra
    });
  }

  function path(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color: string,
    extra: Partial<ShapeSpec> = {}
  ): void {
    shapes.push({
      id: id(name),
      parent: id(parent),
      type: "polygon",
      x,
      y,
      points,
      closed: true,
      fill: { color },
      ...extra
    });
  }

  function line(
    name: string,
    parent: string,
    x: number,
    y: number,
    points: Point[],
    color = C.ink,
    thickness = DETAIL,
    extra: Partial<ShapeSpec> = {}
  ): void {
    shapes.push({
      id: id(name),
      parent: id(parent),
      type: "polygon",
      x,
      y,
      points,
      closed: false,
      stroke: {
        color,
        thickness,
        cap: "round",
        join: "round"
      },
      ...extra
    });
  }

  // ----------------------------------------------------------
  // 01. Hierarchy and painter order
  // ----------------------------------------------------------
  //
  // Character faces toward the left in three-quarter view.
  // Approximate resting silhouette:
  //   x: -116 ... 115
  //   y: -113 ... 105
  //
  // Feet and shadow have independent transforms.
  // The torso scales around its lower attachment point.
  // The head rotates around the neck rather than its center.

  g("shadow", "root", 0, 99);

  g("actor", "root", -3, 0);

  g("tail", "actor", 32, 49);
  g("tail-tip", "tail", 47, 3);

  g("foot-far", "actor", 33, 66);
  g("arm-far", "actor", -32, 18);

  g("body", "actor", 12, 67);
  g("back-plates", "body", 0, 0);

  g("foot-near", "actor", -13, 66);

  g("head", "actor", -23, -18);
  g("head-crest", "head", 0, 0);

  g("jaw", "head", -20, 26);
  g("yawn", "head", -27, 26, {
    scaleY: 0.04,
    opacity: 0
  });

  g("eye-far", "head", -46, -17);
  g("eye-near", "head", 10, -17);

  g("smile", "head", -27, 25);
  g("arm-near", "actor", -7, 22);

  // ----------------------------------------------------------
  // 02. Ground shadow
  // ----------------------------------------------------------

  oval(
    "shadow-outer",
    "shadow",
    5, 0,
    194, 28,
    C.shadow,
    { opacity: 0.055 }
  );

  oval(
    "shadow-middle",
    "shadow",
    1, 0,
    164, 19,
    C.shadow,
    { opacity: 0.11 }
  );

  oval(
    "shadow-contact",
    "shadow",
    -5, -1,
    105, 10,
    C.shadow,
    { opacity: 0.18 }
  );

  oval(
    "shadow-tail",
    "shadow",
    60, -3,
    71, 10,
    C.shadow,
    { opacity: 0.07 }
  );

  // ----------------------------------------------------------
  // 03. Tail
  // ----------------------------------------------------------
  //
  // Broad muscular root and an upward curling tip.
  // The distal section has its own delayed motion.

  path(
    "tail-main",
    "tail",
    0, 0,
    [
      curve(-22, -19, -24, 13, 18),
      smooth(20, -18, 20, 14),
      curve(47, -10, -9, 12, 11),
      smooth(62, 1, 90, 10),
      curve(42, 18, 160, 10, 15),
      smooth(6, 28, 180, 16),
      smooth(-25, 17, -130, 12)
    ],
    C.skin,
    {
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          95, 54,
          C.skinMid
        )
      },
      stroke: stroke()
    }
  );

  path(
    "tail-underside",
    "tail",
    0, 0,
    [
      smooth(-14, 12, 6, 12),
      smooth(17, 13, -7, 12),
      smooth(45, 5, -28, 10),
      smooth(52, 10, 118, 5),
      smooth(30, 20, 160, 12),
      smooth(-9, 24, -167, 10)
    ],
    C.skinDeep,
    { opacity: 0.25 }
  );

  path(
    "tail-tip-main",
    "tail-tip",
    0, 0,
    [
      curve(-17, -10, -20, 8, 12),
      smooth(6, -15, -24, 10),
      smooth(23, -27, -54, 9),
      curve(29, -47, -74, 9, 5),
      curve(37, -50, 24, 4, 6),
      smooth(42, -30, 90, 9),
      smooth(30, -6, 140, 11),
      smooth(8, 13, 170, 11),
      smooth(-17, 10, -110, 9)
    ],
    C.skin,
    {
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          68, 70,
          C.skin
        )
      },
      stroke: stroke()
    }
  );

  // Conceal the inner joint seam with overlapping skin.
  oval(
    "tail-joint-cover",
    "tail-tip",
    -12, 0,
    22, 21,
    C.skinMid,
    {
      opacity: 0.88,
      rotation: -11
    }
  );

  line(
    "tail-tip-glint",
    "tail-tip",
    0, 0,
    [
      curve(1, -6, -15, 0, 8),
      smooth(17, -16, -45, 7),
      curve(26, -31, -72, 7, 0)
    ],
    C.highlight,
    3.0,
    { opacity: 0.46 }
  );

  // Small rounded dorsal plate attached to the tail.
  path(
    "tail-plate",
    "tail",
    17, -15,
    [
      smooth(-11, 2, -86, 4),
      smooth(-4, -13, -48, 5),
      smooth(3, -17, 5, 3),
      smooth(10, -7, 65, 5),
      smooth(13, 3, 155, 4)
    ],
    C.plate,
    {
      fill: {
        gradient: gradient(
          C.plateLight,
          C.plateShade,
          24, 23
        )
      },
      stroke: stroke(SECONDARY)
    }
  );

  // ----------------------------------------------------------
  // 04. Feet
  // ----------------------------------------------------------

  function makeFoot(
    parent: string,
    near: boolean
  ): void {
    const top = near ? C.skin : C.skinMid;
    const bottom = near ? C.skinShade : C.skinDeep;

    path(
      `${parent}-silhouette`,
      parent,
      0, 0,
      [
        smooth(-18, -24, -35, 10),
        smooth(9, -29, 20, 12),
        smooth(24, -10, 82, 9),
        smooth(22, 15, 105, 10),
        smooth(8, 30, 174, 9),
        curve(-23, 30, 183, 12, 7),
        smooth(-36, 21, -100, 6),
        smooth(-32, 7, -45, 7),
        smooth(-22, -4, -70, 7)
      ],
      top,
      {
        fill: {
          gradient: gradient(
            near ? C.skinLight : C.skin,
            bottom,
            65, 66,
            top
          )
        },
        stroke: stroke()
      }
    );

    path(
      `${parent}-sole`,
      parent,
      0, 0,
      [
        smooth(-32, 20, -8, 7),
        smooth(-7, 21, 0, 12),
        smooth(19, 17, -25, 7),
        smooth(15, 25, 150, 6),
        smooth(-8, 27, 180, 12),
        smooth(-30, 25, -145, 5)
      ],
      C.skinDeep,
      { opacity: 0.26 }
    );

    oval(
      `${parent}-upper-light`,
      parent,
      -2, -12,
      23, 11,
      C.highlight,
      {
        opacity: near ? 0.26 : 0.13,
        rotation: -21
      }
    );

    for (let i = 0; i < 3; i++) {
      const x = -27 + i * 12;
      const y = 19 + (i === 1 ? 2 : 0);

      path(
        `${parent}-claw-${i}`,
        parent,
        x, y,
        [
          smooth(-5, 1, -82, 3),
          smooth(-1, -7, -15, 3),
          smooth(4, -3, 63, 3),
          smooth(5, 5, 145, 3),
          smooth(-3, 6, -150, 3)
        ],
        C.clawLight,
        {
          fill: {
            gradient: gradient(
              C.clawLight,
              C.clawShade,
              12, 15
            )
          },
          stroke: stroke(DETAIL),
          rotation: -7 + i * 4
        }
      );
    }

    for (let i = 0; i < 2; i++) {
      line(
        `${parent}-toe-fold-${i}`,
        parent,
        -21 + i * 12, 8,
        [
          curve(-1, 0, 80, 0, 3),
          curve(0, 6, 90, 3, 0)
        ],
        C.skinDeep,
        DETAIL,
        { opacity: 0.62 }
      );
    }
  }

  makeFoot("foot-far", false);

  // ----------------------------------------------------------
  // 05. Arms
  // ----------------------------------------------------------

  function makeArm(
    parent: string,
    near: boolean
  ): void {
    path(
      `${parent}-shape`,
      parent,
      0, 0,
      [
        smooth(-7, -13, -35, 6),
        smooth(8, -12, 43, 7),
        smooth(15, 3, 105, 7),
        smooth(4, 18, 150, 7),
        smooth(-13, 23, -165, 7),
        smooth(-21, 14, -95, 5),
        smooth(-13, 4, -55, 6)
      ],
      C.skin,
      {
        fill: {
          gradient: gradient(
            near ? C.skinLight : C.skinMid,
            near ? C.skinShade : C.skinDeep,
            40, 42
          )
        },
        stroke: stroke(SECONDARY)
      }
    );

    oval(
      `${parent}-highlight`,
      parent,
      0, -4,
      10, 14,
      C.highlight,
      {
        opacity: near ? 0.30 : 0.12,
        rotation: 20
      }
    );

    for (let i = 0; i < 2; i++) {
      path(
        `${parent}-claw-${i}`,
        parent,
        -15 + i * 7,
        18 + i,
        [
          smooth(-3, 0, -80, 2),
          smooth(0, -4, 0, 2),
          smooth(3, 0, 75, 2),
          smooth(2, 5, 170, 2),
          smooth(-3, 4, -110, 2)
        ],
        C.clawLight,
        {
          stroke: stroke(1.2)
        }
      );
    }
  }

  makeArm("arm-far", false);

  // ----------------------------------------------------------
  // 06. Back plates
  // ----------------------------------------------------------

  function plate(
    name: string,
    parent: string,
    x: number,
    y: number,
    w: number,
    h: number,
    rotation: number
  ): void {
    path(
      `${name}-outer`,
      parent,
      x, y,
      [
        curve(-w * 0.48, 2, -77, 3, h * 0.24),
        smooth(-w * 0.27, -h * 0.62, -54, h * 0.18),
        smooth(w * 0.03, -h, -2, w * 0.15),
        smooth(w * 0.30, -h * 0.56, 52, h * 0.18),
        curve(w * 0.49, 2, 111, h * 0.23, 4),
        smooth(0, 7, 180, w * 0.23)
      ],
      C.plate,
      {
        rotation,
        fill: {
          gradient: gradient(
            C.plateLight,
            C.plateShade,
            w, h * 1.6,
            C.plate
          )
        },
        stroke: stroke()
      }
    );

    oval(
      `${name}-shine`,
      parent,
      x - w * 0.12,
      y - h * 0.48,
      w * 0.22,
      h * 0.43,
      "#FFF0C2",
      {
        opacity: 0.46,
        rotation: rotation + 24
      }
    );
  }

  plate("back-plate-1", "back-plates", 28, -98, 28, 31, 26);
  plate("back-plate-2", "back-plates", 42, -72, 29, 34, 47);
  plate("back-plate-3", "back-plates", 49, -46, 25, 28, 67);
  plate("back-plate-4", "back-plates", 42, -21, 21, 23, 80);

  // ----------------------------------------------------------
  // 07. Torso
  // ----------------------------------------------------------

  path(
    "body-silhouette",
    "body",
    0, 0,
    [
      smooth(-30, -97, -42, 14),
      smooth(4, -108, 8, 18),
      smooth(36, -89, 47, 16),
      smooth(51, -54, 86, 17),
      smooth(41, -15, 126, 17),
      smooth(8, 7, 176, 17),
      smooth(-29, 1, -151, 16),
      smooth(-49, -31, -98, 16),
      smooth(-47, -67, -68, 15)
    ],
    C.skin,
    {
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          105, 125,
          C.skin
        )
      },
      stroke: stroke()
    }
  );

  // Form shadow along the back and lower hip.
  path(
    "body-form-shadow",
    "body",
    0, 0,
    [
      smooth(24, -95, 46, 12),
      smooth(43, -64, 82, 13),
      smooth(42, -29, 113, 13),
      smooth(23, -5, 150, 12),
      smooth(-1, -1, 195, 9),
      smooth(16, -25, -67, 12),
      smooth(25, -61, -94, 12)
    ],
    C.skinDeep,
    { opacity: 0.20 }
  );

  path(
    "belly",
    "body",
    0, 0,
    [
      smooth(-32, -75, -40, 10),
      smooth(-9, -83, 21, 11),
      smooth(12, -63, 65, 12),
      smooth(21, -34, 99, 13),
      smooth(8, -7, 151, 10),
      smooth(-18, -2, -166, 12),
      smooth(-39, -20, -115, 10),
      smooth(-42, -47, -79, 12)
    ],
    C.belly,
    {
      fill: {
        gradient: gradient(
          C.bellyLight,
          C.bellyShade,
          73, 91,
          C.belly
        )
      }
    }
  );

  // Belly segmentation follows the volume instead of
  // using straight horizontal stripes.
  for (let i = 0; i < 3; i++) {
    const y = -56 + i * 15;

    line(
      `belly-fold-${i}`,
      "body",
      -11, y,
      [
        curve(-23 + i, -3, 20, 0, 8),
        smooth(-5, 2, 4, 9),
        curve(16 + i, -2, -22, 8, 0)
      ],
      C.bellyShade,
      1.7,
      { opacity: 0.66 }
    );
  }

  path(
    "belly-reflected-light",
    "body",
    0, 0,
    [
      smooth(-32, -65, -32, 8),
      smooth(-20, -69, 75, 5),
      smooth(-19, -47, 100, 8),
      smooth(-27, -31, 163, 5),
      smooth(-35, -43, -90, 8)
    ],
    C.white,
    { opacity: 0.18 }
  );

  // Organic skin markings, not evenly distributed dots.
  const bodySpots: Array<
    [number, number, number, number, number]
  > = [
    [29, -77, 14, 9, 32],
    [37, -61, 10, 7, 58],
    [29, -48, 8, 6, -18],
    [41, -43, 6, 5, 20],
    [31, -27, 12, 8, -28]
  ];

  bodySpots.forEach(([x, y, w, h, r], i) => {
    oval(
      `body-scale-${i}`,
      "body",
      x, y, w, h,
      C.skinDeep,
      {
        opacity: 0.24,
        rotation: r
      }
    );
  });

  makeFoot("foot-near", true);

  // ----------------------------------------------------------
  // 08. Head crest
  // ----------------------------------------------------------

  plate("crest-rear", "head-crest", 39, -46, 28, 30, 50);
  plate("crest-middle", "head-crest", 20, -60, 30, 34, 21);
  plate("crest-front", "head-crest", -6, -61, 26, 26, -12);

  // ----------------------------------------------------------
  // 09. Head and muzzle
  // ----------------------------------------------------------

  path(
    "head-silhouette",
    "head",
    0, 0,
    [
      smooth(-49, -49, -38, 16),
      smooth(-13, -66, -3, 19),
      smooth(25, -59, 29, 18),
      smooth(49, -32, 67, 17),
      smooth(54, 1, 98, 15),
      smooth(40, 29, 143, 15),
      smooth(7, 41, 177, 19),
      smooth(-38, 39, -170, 20),
      smooth(-72, 24, -126, 14),
      smooth(-82, 1, -94, 11),
      smooth(-70, -23, -42, 13)
    ],
    C.skin,
    {
      fill: {
        gradient: gradient(
          C.skinLight,
          C.skinShade,
          140, 115,
          C.skin
        )
      },
      stroke: stroke()
    }
  );

  path(
    "head-rim-shadow",
    "head",
    0, 0,
    [
      smooth(30, -49, 40, 10),
      smooth(47, -21, 79, 13),
      smooth(45, 10, 112, 12),
      smooth(24, 30, 157, 13),
      smooth(1, 32, 196, 9),
      smooth(23, 13, -58, 12),
      smooth(29, -17, -96, 12)
    ],
    C.skinDeep,
    { opacity: 0.19 }
  );

  // Broad curved highlight on the forehead.
  path(
    "forehead-light",
    "head",
    0, 0,
    [
      smooth(-43, -45, -35, 10),
      smooth(-19, -56, -5, 10),
      smooth(5, -52, 24, 8),
      smooth(10, -44, 131, 5),
      smooth(-15, -43, 169, 10),
      smooth(-36, -35, 162, 8),
      smooth(-47, -37, -90, 4)
    ],
    C.highlight,
    { opacity: 0.40 }
  );

  oval(
    "forehead-pin-light",
    "head",
    -34, -45,
    12, 5,
    C.white,
    {
      opacity: 0.43,
      rotation: -24
    }
  );

  // Muzzle is an organic, asymmetric volume.
  path(
    "muzzle",
    "head",
    0, 0,
    [
      smooth(-67, -12, -29, 12),
      smooth(-42, -17, 3, 13),
      smooth(-15, -10, 26, 13),
      smooth(6, 10, 70, 10),
      smooth(-1, 31, 147, 11),
      smooth(-29, 37, 178, 14),
      smooth(-61, 30, -154, 13),
      smooth(-76, 12, -105, 10),
      smooth(-75, -3, -64, 7)
    ],
    C.muzzle,
    {
      fill: {
        gradient: gradient(
          C.muzzleLight,
          C.muzzleShade,
          95, 60,
          C.muzzle
        )
      }
    }
  );

  oval(
    "muzzle-light",
    "head",
    -55, -5,
    34, 12,
    C.highlight,
    {
      opacity: 0.34,
      rotation: -8
    }
  );

  // Nostrils: different sizes emphasize perspective.
  oval(
    "nostril-far",
    "head",
    -67, 4,
    6, 8,
    C.skinDeep,
    { rotation: -27 }
  );

  oval(
    "nostril-near",
    "head",
    -49, 3,
    8, 10,
    C.ink,
    { rotation: -23 }
  );

  oval(
    "nostril-light",
    "head",
    -50, 0,
    2.7, 2.2,
    C.muzzleLight,
    { opacity: 0.50 }
  );

  // Forehead and temple scales.
  const headSpots: Array<
    [number, number, number, number, number]
  > = [
    [26, -42, 13, 8, 27],
    [37, -28, 10, 7, 48],
    [18, -51, 7, 5, -5],
    [39, -13, 6, 5, 18]
  ];

  headSpots.forEach(([x, y, w, h, r], i) => {
    oval(
      `head-scale-${i}`,
      "head",
      x, y, w, h,
      C.skinDeep,
      {
        opacity: 0.27,
        rotation: r
      }
    );
  });

  // ----------------------------------------------------------
  // 10. Articulated lower jaw
  // ----------------------------------------------------------
  //
  // Jaw rests inside the head silhouette.
  // It drops during the yawn while the head tilts backward.

  path(
    "jaw-silhouette",
    "jaw",
    0, 0,
    [
      smooth(-48, -5, -12, 12),
      smooth(-21, -7, 5, 13),
      smooth(11, -5, 19, 12),
      smooth(29, 7, 73, 8),
      smooth(17, 20, 156, 11),
      smooth(-12, 23, 180, 14),
      smooth(-40, 16, -145, 10),
      smooth(-51, 6, -98, 5)
    ],
    C.muzzle,
    {
      fill: {
        gradient: gradient(
          C.bellyLight,
          C.muzzleShade,
          84, 38,
          C.muzzleLight
        )
      },
      stroke: stroke()
    }
  );

  path(
    "jaw-reflected-light",
    "jaw",
    0, 0,
    [
      smooth(-42, 10, 12, 8),
      smooth(-16, 14, 0, 12),
      smooth(10, 9, -18, 9),
      smooth(14, 13, 140, 4),
      smooth(-11, 20, 179, 12),
      smooth(-37, 16, -160, 8)
    ],
    C.bellyLight,
    { opacity: 0.33 }
  );

  // ----------------------------------------------------------
  // 11. Yawn interior
  // ----------------------------------------------------------
  //
  // Group scale and opacity animate together so that the
  // mouth opens continuously without a sudden pose swap.

  path(
    "mouth-cavity",
    "yawn",
    0, 0,
    [
      smooth(-37, -2, -24, 12),
      smooth(-12, -9, -1, 14),
      smooth(14, -6, 21, 12),
      smooth(33, 8, 80, 10),
      smooth(20, 29, 145, 12),
      smooth(-7, 34, 180, 13),
      smooth(-31, 24, -135, 11),
      smooth(-41, 10, -97, 7)
    ],
    C.mouth,
    {
      fill: {
        gradient: gradient(
          C.mouthDeep,
          C.mouth,
          78, 47
        )
      },
      stroke: stroke(SECONDARY)
    }
  );

  // A small warm throat highlight adds perceived depth.
  oval(
    "mouth-throat",
    "yawn",
    9, 4,
    26, 15,
    "#82515B",
    {
      opacity: 0.25,
      rotation: 15
    }
  );

  path(
    "tongue",
    "yawn",
    0, 0,
    [
      smooth(-27, 19, -43, 6),
      smooth(-10, 13, 2, 8),
      smooth(6, 17, 20, 7),
      smooth(19, 24, 83, 5),
      smooth(7, 30, 170, 8),
      smooth(-13, 29, -174, 9),
      smooth(-29, 25, -115, 4)
    ],
    C.tongue,
    {
      fill: {
        gradient: gradient(
          C.tongueLight,
          C.tongue,
          50, 24
        )
      }
    }
  );

  line(
    "tongue-fold",
    "yawn",
    0, 0,
    [
      curve(-5, 17, 86, 0, 4),
      curve(-3, 24, 72, 3, 0)
    ],
    "#B96679",
    1.3,
    { opacity: 0.70 }
  );

  oval(
    "tongue-shine",
    "yawn",
    -16, 19,
    10, 4,
    C.tongueLight,
    {
      opacity: 0.65,
      rotation: -8
    }
  );

  // Rounded baby teeth.
  function tooth(
    name: string,
    parent: string,
    x: number,
    y: number,
    rotation = 0
  ): void {
    path(
      name,
      parent,
      x, y,
      [
        smooth(-5, -3, -19, 3),
        smooth(5, -3, 18, 3),
        smooth(5, 3, 111, 3),
        smooth(0, 9, 180, 2),
        smooth(-5, 3, -102, 3)
      ],
      C.clawLight,
      {
        rotation,
        stroke: stroke(1.25),
        fill: {
          gradient: gradient(
            C.clawLight,
            "#E1D4B7",
            12, 14
          )
        }
      }
    );
  }

  tooth("yawn-tooth-left", "yawn", -24, -2, 8);
  tooth("yawn-tooth-right", "yawn", 18, 0, -8);

  // ----------------------------------------------------------
  // 12. Eyes
  // ----------------------------------------------------------
  //
  // Entire eye assemblies scale vertically about their centers.
  // The eyelid strokes cross-fade during full closure.

  function makeEye(
    parent: string,
    near: boolean
  ): void {
    const w = near ? 29 : 23;
    const h = near ? 36 : 30;

    oval(
      `${parent}-socket`,
      parent,
      0, 0,
      w + 8, h + 7,
      C.skinDeep,
      { opacity: 0.19 }
    );

    oval(
      `${parent}-white`,
      parent,
      0, 0,
      w, h,
      C.eyeWhite,
      {
        stroke: stroke(SECONDARY),
        fill: {
          gradient: gradient(
            "#FFFFFF",
            "#E7E9C8",
            w, h
          )
        }
      }
    );

    g(
      `${parent}-gaze`,
      parent,
      near ? -3.5 : -3,
      2
    );

    oval(
      `${parent}-iris`,
      `${parent}-gaze`,
      0, 0,
      near ? 17 : 14,
      near ? 24 : 20,
      C.iris,
      {
        fill: {
          gradient: gradient(
            C.iris,
            C.irisLight,
            18, 24
          )
        }
      }
    );

    oval(
      `${parent}-pupil`,
      `${parent}-gaze`,
      -0.5, -1,
      near ? 11.5 : 9.5,
      near ? 19 : 16,
      C.pupil
    );

    oval(
      `${parent}-catchlight-main`,
      `${parent}-gaze`,
      -3.6, -6.5,
      near ? 6.5 : 5.3,
      near ? 7.2 : 6,
      C.white
    );

    oval(
      `${parent}-catchlight-secondary`,
      `${parent}-gaze`,
      3.2, 5,
      2.8, 2.8,
      C.white,
      { opacity: 0.80 }
    );

    line(
      `${parent}-lower-reflection`,
      `${parent}-gaze`,
      0, 0,
      [
        curve(-4, 7, 34, 0, 3),
        smooth(0, 9, 0, 2),
        curve(4, 7, -38, 3, 0)
      ],
      C.irisLight,
      1.3,
      { opacity: 0.80 }
    );
  }

  makeEye("eye-far", false);
  makeEye("eye-near", true);

  for (const [name, x, y, w] of [
    ["far", -46, -17, 10],
    ["near", 10, -17, 14]
  ] as const) {
    line(
      `closed-eye-${name}`,
      "head",
      x, y,
      [
        curve(-w, 1, 25, 0, 5),
        smooth(0, 4, 0, 6),
        curve(w, -1, -30, 5, 0)
      ],
      C.ink,
      3,
      { opacity: 0 }
    );
  }

  // Expressive eyebrows have separate pivots.
  g("brow-far", "head", -46, -40);
  g("brow-near", "head", 10, -43);

  line(
    "brow-far-shape",
    "brow-far",
    0, 0,
    [
      curve(-8, 2, -33, 0, 4),
      smooth(0, -2, 0, 4),
      curve(8, 1, 29, 4, 0)
    ],
    C.skinDeep,
    3.3
  );

  line(
    "brow-near-shape",
    "brow-near",
    0, 0,
    [
      curve(-11, 2, -28, 0, 5),
      smooth(0, -3, 0, 5),
      curve(11, 0, 29, 5, 0)
    ],
    C.skinDeep,
    3.6
  );

  // ----------------------------------------------------------
  // 13. Cheeks and freckles
  // ----------------------------------------------------------

  oval(
    "cheek-near-soft",
    "head",
    29, 13,
    27, 17,
    C.blush,
    {
      opacity: 0.22,
      rotation: -15
    }
  );

  oval(
    "cheek-near-core",
    "head",
    28, 13,
    19, 10,
    C.blush,
    {
      opacity: 0.40,
      rotation: -15
    }
  );

  oval(
    "cheek-near-light",
    "head",
    25, 10,
    10, 4,
    C.blushLight,
    {
      opacity: 0.44,
      rotation: -15
    }
  );

  oval(
    "cheek-far",
    "head",
    -66, 17,
    14, 7,
    C.blush,
    {
      opacity: 0.39,
      rotation: 13
    }
  );

  for (const [i, x, y, size] of [
    [0, 20, 10, 2.5],
    [1, 26, 15, 2.1],
    [2, 32, 10, 2.7],
    [3, -63, 13, 2.0],
    [4, -57, 16, 1.8]
  ] as const) {
    oval(
      `freckle-${i}`,
      "head",
      x, y,
      size, size,
      mix(C.skinDeep, C.blush, 0.25),
      { opacity: 0.57 }
    );
  }

  // ----------------------------------------------------------
  // 14. Resting smile
  // ----------------------------------------------------------

  line(
    "smile-curve",
    "smile",
    0, 0,
    [
      curve(-37, -4, 25, 0, 10),
      smooth(-17, 3, 8, 10),
      smooth(7, 2, -12, 10),
      curve(27, -8, -38, 9, 0)
    ],
    C.ink,
    2.55
  );

  line(
    "smile-dimple",
    "smile",
    27, -8,
    [
      curve(-3, -3, 18, 0, 2.5),
      smooth(1, 0, 55, 2.5),
      curve(2, 4, 100, 2.5, 0)
    ],
    C.skinDeep,
    1.8
  );

  tooth("smile-baby-tooth", "smile", -19, 2, -7);

  makeArm("arm-near", true);

  // ----------------------------------------------------------
  // 15. Animation utilities
  // ----------------------------------------------------------

  const END = 288;

  const safeSpeed =
    Number.isFinite(speed) && speed > 0
      ? speed
      : 1;

  const duration = Math.max(
    240,
    Math.min(300, Math.round(END / safeSpeed))
  );

  function frame(f: number): number {
    return Math.max(
      0,
      Math.min(duration, Math.round(f / END * duration))
    );
  }

  function tr(
    target: string,
    property: TrackSpec["property"],
    keys: Key[]
  ): void {
    const keyframes: TrackSpec["keyframes"] = [];

    keys.forEach(([f, value, easing], i) => {
      const k = {
        frame: frame(f),
        value,
        ...(i < keys.length - 1
          ? { easing: easing ?? SOFT }
          : {})
      };

      // Avoid duplicate frame indices after speed adjustment.
      const previous = keyframes[keyframes.length - 1];

      if (previous && previous.frame === k.frame) {
        keyframes[keyframes.length - 1] = k;
      } else {
        keyframes.push(k);
      }
    });

    tracks.push({
      target: id(target),
      property,
      keyframes
    });
  }

  // ----------------------------------------------------------
  // 16. Master timing
  // ----------------------------------------------------------
  //
  //   0–34    calm breathing and tail wag
  //  34–72    first foot lift and stomp
  //  72–116   second foot lift and stomp
  // 116–144   tired pause / anticipation
  // 144–186   opening yawn
  // 186–205   peak and held stretch
  // 205–237   close mouth / recovery
  // 237–288   relaxed idle and natural seam
  //
  // All animated properties return to their initial values.

  tr("actor", "y", [
    [0, 0],
    [24, -1.3],
    [34, 0],
    [43, -2.0, RELEASE],
    [53, -4.0, IMPACT],
    [59, 2.8, SETTLE],
    [66, -1.2],
    [76, 0],
    [87, -2.4, RELEASE],
    [97, -4.3, IMPACT],
    [103, 3.0, SETTLE],
    [111, -1.0],
    [122, 0],
    [144, 1.5],
    [169, -1.3],
    [190, -2.8],
    [204, -2.0],
    [220, 1.8],
    [235, 0],
    [261, -1.3],
    [288, 0]
  ]);

  tr("actor", "rotation", [
    [0, 0],
    [34, 0],
    [45, -1.8],
    [59, 1.4, SETTLE],
    [74, 0],
    [91, 1.8],
    [103, -1.3, SETTLE],
    [120, 0],
    [153, -0.8],
    [190, 1.2],
    [224, -0.8],
    [246, 0],
    [288, 0]
  ]);

  // ----------------------------------------------------------
  // 17. Breathing, squash and stretch
  // ----------------------------------------------------------

  tr("body", "scaleX", [
    [0, 1],
    [25, 1.018],
    [38, 1],
    [53, 0.976, IMPACT],
    [59, 1.075, SETTLE],
    [67, 0.991],
    [78, 1],
    [97, 0.974, IMPACT],
    [103, 1.078, SETTLE],
    [112, 0.990],
    [125, 1],
    [145, 1.024],
    [167, 0.983],
    [191, 1.046],
    [205, 1.035],
    [221, 1.066, SETTLE],
    [236, 0.993],
    [252, 1.018],
    [288, 1]
  ]);

  tr("body", "scaleY", [
    [0, 1],
    [25, 1.025],
    [38, 1],
    [53, 1.045, IMPACT],
    [59, 0.930, SETTLE],
    [67, 1.018],
    [78, 1],
    [97, 1.047, IMPACT],
    [103, 0.925, SETTLE],
    [112, 1.019],
    [125, 1],
    [145, 0.974, RELEASE],
    [167, 1.065],
    [191, 1.075],
    [205, 1.049],
    [221, 0.946, SETTLE],
    [236, 1.013],
    [252, 1.023],
    [288, 1]
  ]);

  // ----------------------------------------------------------
  // 18. Tail wag and follow-through
  // ----------------------------------------------------------
  //
  // The tip consistently trails the base.
  // Stomps generate additional small recoil oscillations.

  tr("tail", "rotation", [
    [0, 0, DRIFT],
    [24, -9, DRIFT],
    [49, 7, DRIFT],
    [60, 12, RELEASE],
    [70, 3],
    [85, -8, DRIFT],
    [103, 10, RELEASE],
    [115, -2],
    [139, -7, DRIFT],
    [166, 4],
    [191, 8],
    [209, 3],
    [226, -8, DRIFT],
    [249, 7, DRIFT],
    [269, -5, DRIFT],
    [288, 0]
  ]);

  tr("tail", "scaleY", [
    [0, 1],
    [24, 0.96],
    [49, 1.02],
    [60, 1.07],
    [78, 1],
    [103, 1.075],
    [120, 1],
    [167, 0.97],
    [191, 1.025],
    [226, 0.96],
    [249, 1.025],
    [288, 1]
  ]);

  tr("tail-tip", "rotation", [
    [0, 0, DRIFT],
    [9, 1],
    [33, -12, DRIFT],
    [57, 9, DRIFT],
    [67, 15, RELEASE],
    [79, -3],
    [94, -11, DRIFT],
    [110, 14, RELEASE],
    [122, 1],
    [147, -9, DRIFT],
    [174, 4],
    [199, 10],
    [218, 2],
    [235, -12, DRIFT],
    [257, 10, DRIFT],
    [278, -6],
    [288, 0]
  ]);

  tr("tail-tip", "scaleX", [
    [0, 1],
    [33, 0.97],
    [57, 1.025],
    [67, 1.055],
    [79, 1],
    [110, 1.055],
    [122, 1],
    [174, 0.98],
    [199, 1.025],
    [235, 0.97],
    [257, 1.025],
    [288, 1]
  ]);

  // ----------------------------------------------------------
  // 19. Alternating foot stomps
  // ----------------------------------------------------------

  tr("foot-near", "y", [
    [0, 66],
    [34, 66, ANTICIPATE],
    [40, 68, RELEASE],
    [49, 49],
    [53, 46, IMPACT],
    [59, 66, SETTLE],
    [66, 63.8],
    [75, 66],
    [288, 66]
  ]);

  tr("foot-near", "rotation", [
    [0, 0],
    [34, 0],
    [43, -9],
    [53, -16, IMPACT],
    [59, 2.5, SETTLE],
    [68, -1.4],
    [78, 0],
    [288, 0]
  ]);

  tr("foot-near", "scaleX", [
    [0, 1],
    [40, 1],
    [53, 0.96, IMPACT],
    [59, 1.12, SETTLE],
    [66, 0.99],
    [77, 1],
    [288, 1]
  ]);

  tr("foot-near", "scaleY", [
    [0, 1],
    [40, 1],
    [53, 1.06, IMPACT],
    [59, 0.84, SETTLE],
    [66, 1.025],
    [77, 1],
    [288, 1]
  ]);

  tr("foot-far", "y", [
    [0, 66],
    [78, 66, ANTICIPATE],
    [84, 68, RELEASE],
    [93, 51],
    [97, 48, IMPACT],
    [103, 66, SETTLE],
    [111, 64],
    [120, 66],
    [288, 66]
  ]);

  tr("foot-far", "rotation", [
    [0, 0],
    [78, 0],
    [87, -8],
    [97, -13, IMPACT],
    [103, 3, SETTLE],
    [112, -1.5],
    [122, 0],
    [288, 0]
  ]);

  tr("foot-far", "scaleX", [
    [0, 1],
    [84, 1],
    [97, 0.96, IMPACT],
    [103, 1.11, SETTLE],
    [112, 0.99],
    [122, 1],
    [288, 1]
  ]);

  tr("foot-far", "scaleY", [
    [0, 1],
    [84, 1],
    [97, 1.06, IMPACT],
    [103, 0.85, SETTLE],
    [112, 1.025],
    [122, 1],
    [288, 1]
  ]);

  // ----------------------------------------------------------
  // 20. Head overlap and yawn stretch
  // ----------------------------------------------------------

  tr("head", "y", [
    [0, -18],
    [27, -20],
    [40, -18],
    [55, -21, IMPACT],
    [62, -13.5, SETTLE],
    [70, -19.5],
    [82, -18],
    [100, -21.5, IMPACT],
    [106, -13, SETTLE],
    [115, -19],
    [126, -18],
    [145, -15, RELEASE],
    [164, -21],
    [185, -28],
    [197, -29],
    [207, -26],
    [222, -14, SETTLE],
    [235, -19],
    [253, -20],
    [288, -18]
  ]);

  tr("head", "rotation", [
    [0, 0],
    [28, -1.6],
    [42, 0],
    [55, -3.5, IMPACT],
    [63, 4.0, SETTLE],
    [73, -1.2],
    [84, 0],
    [100, -3.2, IMPACT],
    [108, 3.8, SETTLE],
    [120, 0],
    [145, -3.5, RELEASE],
    [166, 5.5],
    [188, 13],
    [198, 14],
    [207, 11],
    [224, -3.8, SETTLE],
    [239, 0.8],
    [255, -1.4],
    [288, 0]
  ]);

  tr("head", "scaleX", [
    [0, 1],
    [55, 0.985, IMPACT],
    [63, 1.04, SETTLE],
    [76, 1],
    [100, 0.985, IMPACT],
    [108, 1.04, SETTLE],
    [122, 1],
    [145, 1.015],
    [188, 0.974],
    [207, 0.98],
    [224, 1.04, SETTLE],
    [241, 1],
    [288, 1]
  ]);

  tr("head", "scaleY", [
    [0, 1],
    [55, 1.025, IMPACT],
    [63, 0.96, SETTLE],
    [76, 1],
    [100, 1.025, IMPACT],
    [108, 0.96, SETTLE],
    [122, 1],
    [145, 0.98],
    [188, 1.025],
    [207, 1.018],
    [224, 0.96, SETTLE],
    [241, 1],
    [288, 1]
  ]);

  // Secondary motion of the soft crest.
  tr("head-crest", "rotation", [
    [0, 0],
    [28, 1.5],
    [57, -2.2],
    [65, 3.1, SETTLE],
    [80, 0],
    [102, -2.2],
    [111, 3.4, SETTLE],
    [127, 0],
    [155, -2],
    [176, 2.5],
    [198, 3.0],
    [216, -2.0],
    [229, 1.1],
    [245, 0],
    [288, 0]
  ]);

  // ----------------------------------------------------------
  // 21. Arm follow-through
  // ----------------------------------------------------------

  tr("arm-near", "rotation", [
    [0, 0],
    [27, 3],
    [42, -5],
    [54, -12],
    [63, 10, SETTLE],
    [74, -3],
    [86, 5],
    [100, 9],
    [109, -8, SETTLE],
    [124, 0],
    [145, 5],
    [165, -10],
    [188, -19],
    [199, -22],
    [210, -16],
    [228, 7, SETTLE],
    [245, -2],
    [262, 3],
    [288, 0]
  ]);

  tr("arm-far", "rotation", [
    [0, 0],
    [32, -2],
    [48, 6],
    [61, -5],
    [76, 0],
    [93, -11],
    [106, 8, SETTLE],
    [121, 0],
    [151, 4],
    [172, 10],
    [194, 15],
    [209, 11],
    [230, -4, SETTLE],
    [249, 0],
    [288, 0]
  ]);

  tr("arm-near", "y", [
    [0, 22],
    [54, 19],
    [63, 24],
    [78, 22],
    [100, 20],
    [109, 24],
    [126, 22],
    [151, 23],
    [173, 17],
    [194, 14],
    [208, 17],
    [228, 24],
    [246, 22],
    [288, 22]
  ]);

  // ----------------------------------------------------------
  // 22. Blinking and sleepy expression
  // ----------------------------------------------------------
  //
  // Quick closure, brief contact, slower reopening.
  // A prolonged closed-eye expression accompanies the yawn.

  const eyeKeys: Key[] = [
    [0, 1],
    [21, 1, BLINK_DOWN],
    [25, 0.055, "hold"],
    [27, 0.055, BLINK_UP],
    [34, 1],

    [57, 1, BLINK_DOWN],
    [60, 0.36, BLINK_UP],
    [66, 1],

    [101, 1, BLINK_DOWN],
    [104, 0.27, BLINK_UP],
    [112, 1],

    [127, 1],
    [138, 0.76],
    [149, 0.48, BLINK_DOWN],
    [160, 0.055],
    [204, 0.055, BLINK_UP],
    [216, 0.30],
    [231, 0.76],
    [242, 1],

    [260, 1, BLINK_DOWN],
    [264, 0.055, "hold"],
    [266, 0.055, BLINK_UP],
    [273, 1],
    [288, 1]
  ];

  tr("eye-near", "scaleY", eyeKeys);

  // One-frame asymmetry avoids mechanical synchronized blinking.
  const farEyeKeys: Key[] = eyeKeys.map(
    ([f, value, easing]): Key => [
      f === 0 || f === END ? f : f + 1,
      value,
      easing
    ]
  );

  tr("eye-far", "scaleY", farEyeKeys);

  const eyeOpacity: Key[] = [
    [0, 1],
    [23, 1],
    [25, 0],
    [27, 0],
    [30, 1],

    [153, 1],
    [160, 0],
    [204, 0],
    [215, 1],

    [262, 1],
    [264, 0],
    [266, 0],
    [269, 1],
    [288, 1]
  ];

  const lidOpacity: Key[] = eyeOpacity.map(
    ([f, value, easing]): Key => [
      f,
      1 - value,
      easing
    ]
  );

  tr("eye-near", "opacity", eyeOpacity);
  tr("closed-eye-near", "opacity", lidOpacity);

  tr(
    "eye-far",
    "opacity",
    eyeOpacity.map(([f, value, easing]): Key => [
      f === 0 || f === END ? f : f + 1,
      value,
      easing
    ])
  );

  tr(
    "closed-eye-far",
    "opacity",
    lidOpacity.map(([f, value, easing]): Key => [
      f === 0 || f === END ? f : f + 1,
      value,
      easing
    ])
  );

  // Gaze movement, with a brief downward look toward the feet.
  for (const eye of ["eye-near", "eye-far"]) {
    const x = eye === "eye-near" ? -3.5 : -3;

    tr(`${eye}-gaze`, "x", [
      [0, x],
      [15, x - 1.0],
      [35, x],
      [46, x + 2.0],
      [63, x + 1.0],
      [78, x],
      [94, x + 2.4],
      [114, x],
      [135, x - 1.0],
      [155, x],
      [220, x],
      [239, x - 1.5],
      [257, x],
      [288, x]
    ]);

    tr(`${eye}-gaze`, "y", [
      [0, 2],
      [35, 2],
      [46, 4.0],
      [60, 3.8],
      [78, 2],
      [94, 4.2],
      [110, 3.5],
      [123, 2],
      [139, 3],
      [155, 1.0],
      [220, 1.0],
      [239, 2.8],
      [257, 2],
      [288, 2]
    ]);
  }

  // ----------------------------------------------------------
  // 23. Eyebrows
  // ----------------------------------------------------------

  tr("brow-near", "y", [
    [0, -43],
    [34, -43],
    [48, -46],
    [63, -40.5],
    [78, -43],
    [95, -46],
    [110, -40.5],
    [125, -43],
    [144, -40],
    [163, -47],
    [188, -50],
    [205, -48],
    [221, -40],
    [241, -43],
    [288, -43]
  ]);

  tr("brow-far", "y", [
    [0, -40],
    [35, -40],
    [49, -42.5],
    [64, -38],
    [79, -40],
    [96, -42.5],
    [111, -38],
    [126, -40],
    [145, -38],
    [164, -44],
    [189, -46],
    [206, -44],
    [222, -38],
    [242, -40],
    [288, -40]
  ]);

  tr("brow-near", "rotation", [
    [0, 0],
    [34, 0],
    [49, -5],
    [65, 3],
    [82, 0],
    [98, -4],
    [116, 0],
    [144, 9],
    [165, -8],
    [190, -12],
    [205, -9],
    [226, 5],
    [244, 0],
    [288, 0]
  ]);

  tr("brow-far", "rotation", [
    [0, 0],
    [35, 0],
    [50, 4],
    [65, -3],
    [82, 0],
    [99, 4],
    [117, 0],
    [145, -7],
    [166, 6],
    [191, 10],
    [206, 7],
    [227, -4],
    [245, 0],
    [288, 0]
  ]);

  // ----------------------------------------------------------
  // 24. Full yawn
  // ----------------------------------------------------------
  //
  // The jaw moves first, followed by a broad opening.
  // Peak pose breathes subtly instead of freezing.
  // Closure is slower than the initial opening.

  tr("jaw", "y", [
    [0, 26],
    [137, 26],
    [146, 24.5, RELEASE],
    [158, 31],
    [176, 42],
    [190, 45],
    [199, 46],
    [207, 42],
    [218, 32],
    [229, 24.5, SETTLE],
    [241, 26],
    [288, 26]
  ]);

  tr("jaw", "x", [
    [0, -20],
    [145, -20],
    [167, -17],
    [190, -15.5],
    [204, -16],
    [220, -19],
    [239, -20],
    [288, -20]
  ]);

  tr("jaw", "rotation", [
    [0, 0],
    [137, 0],
    [146, 2, RELEASE],
    [160, -6],
    [178, -11],
    [192, -14],
    [200, -13],
    [208, -10],
    [220, -3],
    [231, 2, SETTLE],
    [243, 0],
    [288, 0]
  ]);

  tr("jaw", "scaleX", [
    [0, 1],
    [145, 1],
    [165, 0.99],
    [190, 0.96],
    [204, 0.97],
    [220, 1],
    [229, 1.025],
    [243, 1],
    [288, 1]
  ]);

  tr("yawn", "scaleY", [
    [0, 0.04],
    [145, 0.04, RELEASE],
    [153, 0.13],
    [165, 0.57],
    [181, 0.94],
    [191, 1.04],
    [199, 1.06],
    [207, 0.91],
    [218, 0.48],
    [227, 0.12],
    [233, 0.04],
    [288, 0.04]
  ]);

  tr("yawn", "scaleX", [
    [0, 1],
    [145, 1],
    [160, 0.82],
    [180, 0.94],
    [196, 0.98],
    [207, 0.96],
    [220, 0.85],
    [233, 1],
    [288, 1]
  ]);

  tr("yawn", "y", [
    [0, 26],
    [145, 26],
    [160, 25],
    [180, 24],
    [200, 24.5],
    [215, 25],
    [233, 26],
    [288, 26]
  ]);

  tr("yawn", "opacity", [
    [0, 0],
    [145, 0],
    [150, 0.35],
    [156, 1],
    [221, 1],
    [228, 0.35],
    [233, 0],
    [288, 0]
  ]);

  tr("smile", "opacity", [
    [0, 1],
    [145, 1],
    [150, 0.65],
    [156, 0],
    [221, 0],
    [228, 0.65],
    [234, 1],
    [288, 1]
  ]);

  // Smile briefly widens after the yawn.
  tr("smile", "scaleX", [
    [0, 1],
    [137, 1],
    [146, 0.91],
    [156, 0.85],
    [221, 0.85],
    [235, 1.055],
    [248, 1.025],
    [265, 1],
    [288, 1]
  ]);

  tr("tongue", "scaleY", [
    [0, 1],
    [164, 1],
    [184, 0.94],
    [199, 1.035],
    [216, 0.96],
    [233, 1],
    [288, 1]
  ]);

  // Cheek color subtly intensifies during the stretch.
  tr("cheek-near-core", "opacity", [
    [0, 0.40],
    [140, 0.40],
    [165, 0.47],
    [193, 0.59],
    [207, 0.55],
    [230, 0.44],
    [250, 0.40],
    [288, 0.40]
  ]);

  tr("cheek-far", "opacity", [
    [0, 0.39],
    [140, 0.39],
    [166, 0.45],
    [194, 0.53],
    [208, 0.49],
    [231, 0.42],
    [251, 0.39],
    [288, 0.39]
  ]);

  // ----------------------------------------------------------
  // 25. Dynamic shadow
  // ----------------------------------------------------------

  tr("shadow", "scaleX", [
    [0, 1],
    [25, 0.985],
    [40, 1],
    [53, 0.91, IMPACT],
    [59, 1.085, SETTLE],
    [70, 0.99],
    [82, 1],
    [97, 0.91, IMPACT],
    [103, 1.09, SETTLE],
    [116, 1],
    [146, 1.015],
    [190, 0.96],
    [207, 0.97],
    [224, 1.045],
    [242, 1],
    [268, 0.985],
    [288, 1]
  ]);

  tr("shadow", "scaleY", [
    [0, 1],
    [40, 1],
    [53, 0.86, IMPACT],
    [59, 1.12, SETTLE],
    [75, 1],
    [97, 0.86, IMPACT],
    [103, 1.12, SETTLE],
    [120, 1],
    [190, 0.94],
    [224, 1.06],
    [243, 1],
    [288, 1]
  ]);

  tr("shadow-contact", "opacity", [
    [0, 0.18],
    [40, 0.18],
    [53, 0.115, IMPACT],
    [59, 0.245, SETTLE],
    [74, 0.18],
    [97, 0.115, IMPACT],
    [103, 0.25, SETTLE],
    [120, 0.18],
    [190, 0.15],
    [224, 0.21],
    [243, 0.18],
    [288, 0.18]
  ]);

  tr("shadow-tail", "x", [
    [0, 60],
    [33, 65],
    [57, 56],
    [79, 62],
    [110, 55],
    [147, 65],
    [199, 55],
    [235, 65],
    [257, 56],
    [288, 60]
  ]);

  // ----------------------------------------------------------
  // 26. Register animation
  // ----------------------------------------------------------

  animations.push({
    name: "idle",
    fps: 60,
    duration,
    loop: "loop",
    tracks
  });
}
