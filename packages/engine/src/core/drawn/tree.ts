import { seededRandom } from '../../render/random';
import type { PathData, PathPoint, PathXY, Subpath } from '../path/vector-path';

/*
 * A tree grown from a number: a trunk, branches on it and on them, each
 * level by its own rules (after Weber and Penn, 1995), and leaves on the
 * last. It grows in space and is seen from the side, so what is behind is
 * darker and drawn first. Its foot is at 0, 0 and up is up (y is down):
 * about as tall as 1. Pure.
 */

export const TREES = [
  'oak',
  'maple',
  'birch',
  'poplar',
  'cherry',
  'willow',
  'pine',
  'spruce',
  'palm',
  'bamboo',
  'shrub',
  'bare',
] as const;
export type TreeKind = (typeof TREES)[number];

type LeafShape =
  | 'oval'
  | 'lobed'
  | 'pointed'
  | 'needles'
  | 'long'
  | 'blossom'
  | 'frond';

type Level = {
  /** Branches on a stem of the level before. */
  count: number;
  /** As long as this share of that stem. */
  length: number;
  /** Away from it, degrees, and by how much they differ. */
  angle: number;
  vary: number;
  /** How they bend along: up (below 0) or down. */
  falls: number;
  /** How crooked they are. */
  bends: number;
};

type Species = {
  /** How long the trunk is, where the first branches are on it, and how thick. */
  trunk: number;
  bare: number;
  thick: number;
  lean: number;
  levels: readonly Level[];
  /** How long branches are from the lowest (0) to the top (1). */
  crown: (up: number) => number;
  leaf: { shape: LeafShape; size: number; each: number };
  /** Several stems from one foot. */
  stems?: number;
  bark: string;
  leaves: readonly [string, string];
};

const round = (up: number) =>
  0.35 + 0.65 * Math.sin(Math.PI * (0.15 + up * 0.8));
const cone = (up: number) => 0.12 + 0.88 * (1 - up);
const column = (up: number) => 0.55 + 0.45 * Math.sin(Math.PI * up);

const SPECIES: Readonly<Record<TreeKind, Species>> = {
  oak: {
    trunk: 0.72,
    bare: 0.28,
    thick: 0.038,
    lean: 0.05,
    levels: [
      {
        count: 19,
        length: 0.62,
        angle: 62,
        vary: 14,
        falls: -0.35,
        bends: 0.5,
      },
      { count: 8, length: 0.48, angle: 48, vary: 18, falls: -0.2, bends: 0.5 },
      { count: 6, length: 0.42, angle: 45, vary: 20, falls: -0.1, bends: 0.4 },
    ],
    crown: round,
    leaf: { shape: 'lobed', size: 0.026, each: 12 },
    bark: '#5b4636',
    leaves: ['#2f5d27', '#7fa53c'],
  },
  maple: {
    trunk: 0.74,
    bare: 0.24,
    thick: 0.032,
    lean: 0.04,
    levels: [
      { count: 19, length: 0.52, angle: 50, vary: 10, falls: -0.4, bends: 0.3 },
      { count: 8, length: 0.5, angle: 42, vary: 14, falls: -0.2, bends: 0.35 },
      { count: 6, length: 0.42, angle: 42, vary: 18, falls: 0, bends: 0.3 },
    ],
    crown: round,
    leaf: { shape: 'pointed', size: 0.025, each: 11 },
    bark: '#6b5646',
    leaves: ['#b3401c', '#f0a02c'],
  },
  birch: {
    trunk: 0.88,
    bare: 0.26,
    thick: 0.024,
    lean: 0.06,
    levels: [
      {
        count: 20,
        length: 0.34,
        angle: 44,
        vary: 12,
        falls: 0.25,
        bends: 0.35,
      },
      { count: 8, length: 0.42, angle: 40, vary: 16, falls: 0.55, bends: 0.3 },
      { count: 5, length: 0.45, angle: 30, vary: 16, falls: 0.8, bends: 0.2 },
    ],
    crown: round,
    leaf: { shape: 'oval', size: 0.017, each: 14 },
    bark: '#e6e1d8',
    leaves: ['#55862c', '#b9cf58'],
  },
  poplar: {
    trunk: 0.95,
    bare: 0.1,
    thick: 0.026,
    lean: 0.02,
    levels: [
      { count: 34, length: 0.24, angle: 26, vary: 7, falls: -0.9, bends: 0.2 },
      { count: 8, length: 0.45, angle: 24, vary: 10, falls: -0.6, bends: 0.2 },
    ],
    crown: column,
    leaf: { shape: 'oval', size: 0.021, each: 9 },
    bark: '#6d6353',
    leaves: ['#3c6b2a', '#8fb048'],
  },
  cherry: {
    trunk: 0.6,
    bare: 0.3,
    thick: 0.033,
    lean: 0.09,
    levels: [
      {
        count: 17,
        length: 0.74,
        angle: 62,
        vary: 14,
        falls: -0.1,
        bends: 0.55,
      },
      { count: 8, length: 0.48, angle: 46, vary: 18, falls: 0.1, bends: 0.5 },
      { count: 6, length: 0.42, angle: 42, vary: 20, falls: 0.1, bends: 0.4 },
    ],
    crown: round,
    leaf: { shape: 'blossom', size: 0.017, each: 16 },
    bark: '#4a3732',
    leaves: ['#f0a7bd', '#fff1f5'],
  },
  willow: {
    trunk: 0.62,
    bare: 0.38,
    thick: 0.037,
    lean: 0.06,
    levels: [
      {
        count: 13,
        length: 0.62,
        angle: 54,
        vary: 10,
        falls: -0.3,
        bends: 0.35,
      },
      { count: 10, length: 0.95, angle: 52, vary: 14, falls: 3.2, bends: 0.15 },
    ],
    crown: round,
    leaf: { shape: 'long', size: 0.03, each: 26 },
    bark: '#6a5a45',
    leaves: ['#5f8a35', '#c0d26e'],
  },
  pine: {
    trunk: 0.92,
    bare: 0.45,
    thick: 0.032,
    lean: 0.07,
    levels: [
      {
        count: 17,
        length: 0.36,
        angle: 78,
        vary: 10,
        falls: -0.5,
        bends: 0.45,
      },
      { count: 8, length: 0.42, angle: 48, vary: 14, falls: -0.5, bends: 0.3 },
    ],
    crown: round,
    leaf: { shape: 'needles', size: 0.05, each: 7 },
    bark: '#7a4b32',
    leaves: ['#1f4a33', '#5a8a4c'],
  },
  spruce: {
    trunk: 0.97,
    bare: 0.07,
    thick: 0.026,
    lean: 0.01,
    levels: [
      { count: 76, length: 0.33, angle: 98, vary: 6, falls: -0.35, bends: 0.1 },
      { count: 12, length: 0.34, angle: 52, vary: 6, falls: 0.25, bends: 0.1 },
    ],
    crown: cone,
    leaf: { shape: 'needles', size: 0.03, each: 6 },
    bark: '#5a4434',
    leaves: ['#173f35', '#4d7f5c'],
  },
  palm: {
    trunk: 0.72,
    bare: 0.97,
    thick: 0.024,
    lean: 0.16,
    levels: [
      { count: 20, length: 0.5, angle: 62, vary: 38, falls: 1.7, bends: 0.1 },
    ],
    crown: () => 1,
    leaf: { shape: 'frond', size: 0.15, each: 44 },
    bark: '#8a765c',
    leaves: ['#2f6b34', '#93b64a'],
  },
  bamboo: {
    trunk: 0.9,
    bare: 0.35,
    thick: 0.011,
    lean: 0.07,
    stems: 9,
    levels: [
      { count: 12, length: 0.17, angle: 42, vary: 12, falls: 0.7, bends: 0.15 },
    ],
    crown: column,
    leaf: { shape: 'long', size: 0.055, each: 8 },
    bark: '#7f9a48',
    leaves: ['#3f7433', '#a5c25a'],
  },
  shrub: {
    trunk: 0.55,
    bare: 0.12,
    thick: 0.014,
    lean: 0.34,
    stems: 9,
    levels: [
      { count: 9, length: 0.5, angle: 44, vary: 16, falls: -0.2, bends: 0.4 },
      { count: 6, length: 0.5, angle: 42, vary: 18, falls: 0, bends: 0.35 },
    ],
    crown: round,
    leaf: { shape: 'oval', size: 0.036, each: 6 },
    bark: '#5f4b38',
    leaves: ['#2e5c33', '#85a84a'],
  },
  bare: {
    trunk: 0.74,
    bare: 0.25,
    thick: 0.036,
    lean: 0.06,
    levels: [
      { count: 13, length: 0.6, angle: 56, vary: 14, falls: -0.5, bends: 0.6 },
      { count: 9, length: 0.5, angle: 46, vary: 16, falls: -0.35, bends: 0.55 },
      { count: 7, length: 0.46, angle: 42, vary: 18, falls: -0.3, bends: 0.5 },
      { count: 4, length: 0.5, angle: 38, vary: 18, falls: -0.2, bends: 0.4 },
    ],
    crown: round,
    leaf: { shape: 'oval', size: 0, each: 0 },
    bark: '#4d4038',
    leaves: ['#4d4038', '#4d4038'],
  },
};

export type TreeOptions = {
  kind: TreeKind;
  seed: number;
  /** 0–100 each, 50 as the kind has it. */
  branches: number;
  leaves: number;
  leafSize: number;
  spread: number;
  thickness: number;
  /** Where the light comes from, degrees counterclockwise from the right. */
  light: number;
  /** Its own colors, or these. */
  bark?: string;
  leafFrom?: string;
  leafTo?: string;
};

/** What is drawn in one color, from the back to the front. */
export type TreePart = { path: PathData; color: string };

type V = [number, number, number];
const add = (a: V, b: V, k = 1): V => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V): V => {
  const long = Math.hypot(...a) || 1;
  return [a[0] / long, a[1] / long, a[2] / long];
};
/** `v` turned about `axis` by `angle`. */
const turned = (v: V, axis: V, angle: number): V => {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const side = cross(axis, v);
  const along = dot(axis, v) * (1 - cos);
  return [
    v[0] * cos + side[0] * sin + axis[0] * along,
    v[1] * cos + side[1] * sin + axis[1] * along,
    v[2] * cos + side[2] * sin + axis[2] * along,
  ];
};
/** Something square to `v`. */
const beside = (v: V): V =>
  unit(cross(v, Math.abs(v[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

type Stem = { at: V[]; ways: V[]; radii: number[]; level: number };

const RAD = Math.PI / 180;
/** The turn from one branch to the next that leaves none over another. */
const GOLDEN = 137.508 * RAD;
/** Things in one tree, at the most. */
const MOST_STEMS = 9000;
const MOST_LEAVES = 14_000;
/** How many shades its leaves and its wood are drawn in, back to front. */
const DEEP = 5;
const TONES = 3;

const rgbOf = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const mixed = (a: string, b: string, t: number, bright = 1) => {
  const [p, q] = [rgbOf(a), rgbOf(b)];
  return `#${p
    .map((v, i) =>
      Math.round(Math.min(255, Math.max(0, (v + (q[i] - v) * t) * bright)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

/** As much as the kind has at 50, none at 0 and `most` times as much at 100. */
const share = (value: number, most = 2.2) =>
  value <= 50 ? value / 50 : 1 + ((value - 50) / 50) * (most - 1);

/** A line of points as a smooth outline's side. */
function smooth(points: readonly PathXY[]): PathPoint[] {
  return points.map((point, i) => {
    const before = points[Math.max(0, i - 1)];
    const after = points[Math.min(points.length - 1, i + 1)];
    const d = { x: (after.x - before.x) / 6, y: (after.y - before.y) / 6 };
    return {
      ...point,
      in: { x: point.x - d.x, y: point.y - d.y },
      out: { x: point.x + d.x, y: point.y + d.y },
    };
  });
}

/** A stem as the band between its two sides, or from its middle to one of them. */
function bandOf({ at, radii }: Stem, from = -1, to = 1): Subpath {
  const flat = at.map(([x, y]) => ({ x, y }));
  const side = (k: number) =>
    flat.map((point, i) => {
      const before = flat[Math.max(0, i - 1)];
      const after = flat[Math.min(flat.length - 1, i + 1)];
      const [dx, dy] = [after.x - before.x, after.y - before.y];
      const long = Math.hypot(dx, dy) || 1;
      return {
        x: point.x - (dy / long) * radii[i] * k,
        y: point.y + (dx / long) * radii[i] * k,
      };
    });
  const there = smooth(side(to));
  const back = smooth(side(from).reverse());
  // Its ends are straight across.
  const straight = (points: PathPoint[]) => {
    const [first, last] = [points[0], points[points.length - 1]];
    delete first.in;
    delete last.out;
    return points;
  };
  return { closed: true, points: [...straight(there), ...straight(back)] };
}

/** A leaf `size` long from `at` along `way`, flat on the picture. */
function leafPath(
  shape: LeafShape,
  at: PathXY,
  angle: number,
  size: number,
  wide: number,
): Subpath[] {
  const [cos, sin] = [Math.cos(angle) * size, Math.sin(angle) * size];
  const to = (x: number, y: number): PathXY => ({
    x: at.x + x * cos - y * wide * sin,
    y: at.y + x * sin + y * wide * cos,
  });
  const curve = (
    x: number,
    y: number,
    into: [number, number] | null,
    out: [number, number] | null,
  ): PathPoint => ({
    ...to(x, y),
    ...(into ? { in: to(...into) } : {}),
    ...(out ? { out: to(...out) } : {}),
  });
  switch (shape) {
    case 'needles':
      // A tuft: thin points from one place.
      return [-0.9, -0.45, 0, 0.45, 0.9].map((fan) => {
        const [x, y] = [Math.cos(fan), Math.sin(fan)];
        return {
          closed: true,
          points: [to(0, 0), to(x + y * 0.05, y - x * 0.05), to(x, y)].map(
            (point, i) =>
              i ? point : { x: point.x + sin * 0.02, y: point.y - cos * 0.02 },
          ),
        };
      });
    case 'blossom':
      return [
        {
          closed: true,
          points: Array.from({ length: 5 }, (_, i) => {
            const turn = (i / 5) * Math.PI * 2;
            const next = turn + (Math.PI * 2) / 5;
            const reach = 0.72;
            return {
              ...to(Math.cos(turn) * 0.2, Math.sin(turn) * 0.2),
              in: to(
                Math.cos(turn - 0.1) * reach,
                Math.sin(turn - 0.1) * reach,
              ),
              out: to(
                Math.cos(turn + 0.1 + (next - turn) * 0) * reach,
                Math.sin(turn + 0.1) * reach,
              ),
            };
          }),
        },
      ];
    case 'pointed':
      return [
        {
          closed: true,
          points: [
            [0, 0],
            [0.18, -0.3],
            [0.14, -0.62],
            [0.42, -0.42],
            [0.62, -0.5],
            [0.66, -0.2],
            [1, 0],
            [0.66, 0.2],
            [0.62, 0.5],
            [0.42, 0.42],
            [0.14, 0.62],
            [0.18, 0.3],
          ].map(([x, y]) => to(x, y)),
        },
      ];
    case 'lobed':
      return [
        {
          closed: true,
          points: [
            curve(0, 0, null, [0.15, -0.05]),
            curve(0.3, -0.26, [0.18, -0.32], [0.42, -0.14]),
            curve(0.58, -0.32, [0.44, -0.4], [0.7, -0.2]),
            curve(1, 0, [0.98, -0.22], [0.98, 0.22]),
            curve(0.58, 0.32, [0.7, 0.2], [0.44, 0.4]),
            curve(0.3, 0.26, [0.42, 0.14], [0.18, 0.32]),
          ],
        },
      ];
    default: {
      const half = shape === 'oval' ? 0.3 : shape === 'long' ? 0.11 : 0.05;
      return [
        {
          closed: true,
          points: [
            curve(0, 0, [0.25, half * 1.25], [0.25, -half * 1.25]),
            curve(1, 0, [0.65, -half * 1.15], [0.65, half * 1.15]),
          ],
        },
      ];
    }
  }
}

/** A tree's parts, back to front, and the box round them. */
export function growTree(options: TreeOptions): {
  parts: TreePart[];
  box: { x: number; y: number; width: number; height: number };
} {
  const species = SPECIES[options.kind] ?? SPECIES.oak;
  const random = seededRandom(Math.round(options.seed) || 1);
  const wild = () => random() * 2 - 1;
  const branches = share(options.branches, 1.8);
  const spread = share(options.spread, 1.6) || 0.02;
  const thick = share(options.thickness, 2.4) || 0.05;
  const leafy = share(options.leaves, 2.4);
  const leafSize = species.leaf.size * (share(options.leafSize, 2.2) || 0.05);
  const cones = species.crown === cone;
  const light: V = unit([
    Math.cos(options.light * RAD),
    -Math.sin(options.light * RAD),
    0.6,
  ]);

  const stems: Stem[] = [];
  const leaves: { at: V; way: V; size: number; wide: number; lit: number }[] =
    [];

  /** Grows one stem from `from`, and everything on it. */
  const grow = (
    from: V,
    way: V,
    length: number,
    radius: number,
    level: number,
    order: Level | null,
  ) => {
    if (stems.length >= MOST_STEMS) return;
    const pieces = level === 0 ? 14 : level === 1 ? 9 : 5;
    const at: V[] = [from];
    const ways: V[] = [way];
    const radii: number[] = [];
    let now = way;
    const crooked = (order?.bends ?? species.lean * 2) * 0.35;
    const falls = order?.falls ?? 0;
    // It leans one way, and winds as it goes.
    const lean = turned(beside(way), way, random() * Math.PI * 2);
    for (let i = 0; i < pieces; i++) {
      const axis = turned(beside(now), now, random() * Math.PI * 2);
      now = turned(now, axis, (crooked * wild()) / Math.sqrt(pieces / 5));
      if (level === 0) now = unit(add(now, lean, species.lean / pieces));
      // Up is less: what falls goes toward more.
      now = unit(add(now, [0, 1, 0], (falls * 0.55) / pieces));
      at.push(add(at[i], now, length / pieces));
      ways.push(now);
    }
    for (let i = 0; i <= pieces; i++) {
      const t = i / pieces;
      // A foot spreads where it stands.
      const flare = level === 0 ? 1 + 0.9 * (1 - Math.min(1, t * 9)) ** 2 : 1;
      const tip =
        options.kind === 'palm' || options.kind === 'bamboo' ? 0.72 : 0.12;
      radii.push(radius * (1 - (1 - tip) * t ** (level ? 1 : 1.15)) * flare);
    }
    stems.push({ at, ways, radii, level });

    const place = (t: number) => {
      const k = Math.min(pieces - 1e-6, Math.max(0, t * pieces));
      const i = Math.floor(k);
      return {
        at: add(at[i], add(at[i + 1], at[i], -1), k - i),
        way: ways[i + 1],
        radius: radii[i] + (radii[i + 1] - radii[i]) * (k - i),
      };
    };
    const next = species.levels[level];
    if (next) {
      const bare = level === 0 ? species.bare : 0.16;
      const count = Math.round(
        next.count * branches * (level === 0 ? 1 : 0.55 + 0.45 * random()),
      );
      const begins = random() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const up = (i + 0.5 + wild() * 0.3) / count;
        const t = Math.min(0.995, bare + (1 - bare) * up);
        const on = place(t);
        const round = begins + i * GOLDEN + wild() * 0.35;
        const out = turned(beside(on.way), on.way, round);
        const reach = level === 0 ? species.crown(up) : 1.1 - 0.75 * t;
        const angle =
          (next.angle * (level === 0 ? 1 - up * 0.38 : 1) +
            wild() * next.vary) *
          RAD *
          (level === 0 ? 0.55 + 0.45 * spread : 1);
        const goes = unit(
          add(
            [
              on.way[0] * Math.cos(angle),
              on.way[1] * Math.cos(angle),
              on.way[2] * Math.cos(angle),
            ],
            out,
            Math.sin(angle),
          ),
        );
        const long =
          next.length *
          (level === 0 ? species.trunk * spread : length) *
          reach *
          (0.82 + 0.36 * random());
        grow(
          on.at,
          goes,
          long,
          Math.min(
            on.radius * 0.72,
            radius *
              Math.max(0.12, (long / Math.max(length, 1e-6)) ** 1.15) *
              0.8,
          ),
          level + 1,
          next,
        );
      }
      // The top goes on as the last of its branches do.
      if (level < species.levels.length - 1 || options.kind === 'palm') return;
    }
    if (!species.leaf.each || !leafSize) return;
    const many = Math.round(species.leaf.each * leafy * (0.7 + 0.6 * random()));
    const frond = species.leaf.shape === 'frond';
    for (let i = 0; i < many && leaves.length < MOST_LEAVES; i++) {
      const t = frond
        ? 0.1 + (0.9 * i) / many
        : 0.25 + 0.75 * ((i + random()) / many);
      const on = place(t);
      const round = frond ? (i % 2 ? 1 : -1) : 0;
      const side = frond
        ? unit(cross(on.way, [0, 0, 1]))
        : turned(beside(on.way), on.way, i * GOLDEN + wild());
      const way = unit(
        frond
          ? add(add(side, side, round - 1), on.way, 0.9)
          : add(add(on.way, side, 0.9 + random() * 0.5), [0, 1, 0], 0.25),
      );
      // A frond's leaves are longest in its middle.
      const size =
        leafSize *
        (frond
          ? (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.05))) *
            (0.9 + 0.2 * random())
          : 0.72 + 0.56 * random()) *
        // At the top of a cone the young ones are small.
        (cones ? Math.min(1, 0.3 + length * 7) : 1);
      leaves.push({
        at: on.at,
        way: frond ? unit(add(way, [0, 1, 0], 0.35)) : way,
        size,
        wide: frond ? 1 : 0.55 + 0.45 * random(),
        lit: random(),
      });
    }
  };

  const count = species.stems ?? 1;
  for (let i = 0; i < count; i++) {
    const off = count > 1 ? wild() * 0.16 * spread : 0;
    const way: V =
      count > 1
        ? unit([
            wild() * species.lean * spread + off,
            -1,
            wild() * species.lean * spread,
          ])
        : [0, -1, 0];
    const tall = species.trunk * (count > 1 ? 0.7 + 0.35 * random() : 1);
    grow([off, 0, wild() * 0.05], way, tall, species.thick * thick, 0, null);
  }

  // How deep each is, to draw the farthest first; the light falls on the near and the high.
  const depths = leaves.map(({ at }) => at[2]);
  const [near, far] = [Math.max(...depths, 0.01), Math.min(...depths, -0.01)];
  const middle: V = [
    leaves.reduce((sum, { at }) => sum + at[0], 0) / (leaves.length || 1),
    leaves.reduce((sum, { at }) => sum + at[1], 0) / (leaves.length || 1),
    0,
  ];
  const wide = Math.max(
    0.05,
    ...leaves.map(({ at }) => Math.hypot(at[0] - middle[0], at[1] - middle[1])),
  );
  const bark = options.bark ?? species.bark;
  const [dark, pale] = [
    options.leafFrom ?? species.leaves[0],
    options.leafTo ?? species.leaves[1],
  ];
  const flatAngle = (way: V) => Math.atan2(way[1], way[0]);
  const shades = Array.from({ length: DEEP * TONES }, (): PathData => []);
  for (const { at, way, size, wide: across, lit } of leaves) {
    const deep = Math.min(
      DEEP - 1,
      Math.floor(((at[2] - far) / (near - far)) * DEEP),
    );
    const faces =
      (dot(
        [(at[0] - middle[0]) / wide, (at[1] - middle[1]) / wide, at[2] / wide],
        light,
      ) +
        1) /
      2;
    const tone = Math.min(
      TONES - 1,
      Math.max(0, Math.floor((faces * 0.75 + lit * 0.4 - 0.1) * TONES)),
    );
    // Seen from its side it is shorter.
    const seen = Math.max(0.35, Math.hypot(way[0], way[1]));
    shades[deep * TONES + tone].push(
      ...leafPath(
        species.leaf.shape,
        { x: at[0], y: at[1] },
        flatAngle(way),
        size * seen,
        across / seen,
      ),
    );
  }

  const parts: TreePart[] = [];
  const wood = (list: readonly Stem[], bright: number) => {
    if (!list.length) return;
    parts.push({
      path: list.map((stem) => bandOf(stem)),
      color: mixed(bark, bark, 0, bright),
    });
    // The side away from the light, on what is thick enough to have one.
    const shaded = list.filter(({ level }) => level < 2);
    if (!shaded.length) return;
    parts.push({
      path: shaded.map((stem) => {
        const [a, b] = [stem.at[0], stem.at[stem.at.length - 1]];
        const left = (b[1] - a[1]) * light[0] - (b[0] - a[0]) * light[1] > 0;
        return left ? bandOf(stem, 0.15, 1) : bandOf(stem, -1, -0.15);
      }),
      color: mixed(bark, '#000000', 0.28, bright),
    });
  };
  const back = stems.filter(
    ({ at, level }) => level > 0 && at[at.length - 1][2] < far * 0.25,
  );
  const front = stems.filter((stem) => !back.includes(stem));
  for (let deep = 0; deep < DEEP; deep++) {
    if (deep === 1) wood(back, 0.78);
    if (deep === 3) wood(front, 1);
    for (let tone = 0; tone < TONES; tone++) {
      const path = shades[deep * TONES + tone];
      if (!path.length) continue;
      parts.push({
        path,
        color: mixed(
          dark,
          pale,
          (tone + 0.25 + deep * 0.12) / TONES,
          0.66 + 0.085 * deep,
        ),
      });
    }
  }

  let [x0, y0, x1, y1] = [0, 0, 0, 0];
  for (const { path } of parts) {
    for (const { points } of path) {
      for (const { x, y } of points) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  }
  return {
    parts,
    box: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
  };
}
