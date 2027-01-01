import { seededRandom } from '../../render/random';
import type { PathData, PathPoint, PathXY, Subpath } from '../path/vector-path';

/*
 * Frames drawn round a picture: mouldings, lit by where each side faces and
 * mitred at the corners, and ornaments that run round it and turn its
 * corners whole. In pixels from the picture's top left corner. Pure.
 */

export const FRAMES = [
  'wood',
  'gilded',
  'black',
  'mat',
  'lines',
  'deco',
  'vine',
  'garland',
  'flowers',
  'dots',
  'waves',
  'scrolls',
  'stamp',
] as const;
export type FrameKind = (typeof FRAMES)[number];

export type FrameOptions = {
  kind: FrameKind;
  width: number;
  height: number;
  /** How wide the frame is, and how far in it begins, in pixels. */
  size: number;
  margin: number;
  /** How big its ornaments are, 0–100: 50 as the kind has them. */
  detail: number;
  seed: number;
  /** Degrees counterclockwise from the right. */
  light: number;
  color: string;
  second: string;
};

export type FramePart = { path: PathData; color: string };

/** The colors each is in when it is given none. */
export const FRAME_COLORS: Readonly<
  Record<FrameKind, readonly [string, string]>
> = {
  wood: ['#8a5a33', '#5d3a1f'],
  gilded: ['#c79a3b', '#7a5417'],
  black: ['#232323', '#c9a45c'],
  mat: ['#f6f2ea', '#8a5a33'],
  lines: ['#2b2b2b', '#b08d57'],
  deco: ['#1f2a33', '#c8a45a'],
  vine: ['#4f7a3a', '#8a5a33'],
  garland: ['#3f6b35', '#b3402f'],
  flowers: ['#e58aa4', '#5b8a4a'],
  dots: ['#3b5b8c', '#e3a33b'],
  waves: ['#2f6f8f', '#8cc0d0'],
  scrolls: ['#3a3a3a', '#a8894f'],
  stamp: ['#ffffff', '#d9d2c3'],
};

const rgbOf = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** A color toward another, or toward white (above 0) and black (below it). */
const toward = (a: string, b: string, t: number) => {
  const [p, q] = [rgbOf(a), rgbOf(b)];
  return hexOf(p.map((v, i) => v + (q[i] - v) * t));
};
const lit = (color: string, by: number) =>
  toward(color, by > 0 ? '#ffffff' : '#000000', Math.abs(by));

type Box = { x0: number; y0: number; x1: number; y1: number };
const inset = ({ x0, y0, x1, y1 }: Box, by: number): Box => ({
  x0: x0 + by,
  y0: y0 + by,
  x1: x1 - by,
  y1: y1 - by,
});
const corners = ({ x0, y0, x1, y1 }: Box): PathXY[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const closed = (points: readonly PathPoint[]): Subpath => ({
  closed: true,
  points: [...points],
});
/** The band between two boxes, one in the other. */
const ring = (outer: Box, inner: Box): PathData => [
  closed(corners(outer)),
  closed([...corners(inner)].reverse()),
];

/** One strip of a moulding: how far across it goes (0–1), and how it slopes (-1 down to the picture, 1 up to it). */
type Strip = { to: number; slope: number; color?: 'second' | number };

/**
 * A moulding's four sides, strip by strip from the outside in: each as
 * light as it faces the light, cut slantwise at the corners.
 */
function moulding(
  box: Box,
  size: number,
  strips: readonly Strip[],
  { light, color, second }: FrameOptions,
  shine: number,
): FramePart[] {
  const parts: FramePart[] = [];
  const turn = (light * Math.PI) / 180;
  const from = { x: Math.cos(turn), y: -Math.sin(turn) };
  // Each side's way out: top, right, bottom, left.
  const out = [
    { x: 0, y: -1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
  ];
  let at = 0;
  for (const { to, slope, color: own } of strips) {
    const outer = corners(inset(box, at * size));
    const inner = corners(inset(box, to * size));
    const base =
      own === 'second'
        ? second
        : typeof own === 'number'
          ? toward(color, second, own)
          : color;
    out.forEach((way, side) => {
      const next = (side + 1) % 4;
      // A strip that rises to the picture faces out; one that falls, in.
      const faces = (way.x * from.x + way.y * from.y) * slope;
      parts.push({
        path: [closed([outer[side], outer[next], inner[next], inner[side]])],
        color: lit(base, faces * shine),
      });
    });
    at = to;
  }
  return parts;
}

/** A rounded profile as strips: how many, rising and falling as a bow does. */
const bow = (from: number, to: number, count: number): Strip[] =>
  Array.from({ length: count }, (_, i) => ({
    to: from + ((to - from) * (i + 1)) / count,
    slope: Math.cos((Math.PI * (i + 0.5)) / count),
  }));

/** Places round a box, as near `apart` as makes them come out even on each side, none on a corner; `odd`: as many as have the first and the last alike. */
function around(box: Box, apart: number, odd = false) {
  const points = corners(box);
  const sides = points.map((from, i) => {
    const to = points[(i + 1) % 4];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    return { from, to, long };
  });
  return sides.flatMap(({ from, to, long }, side) => {
    const near = Math.max(1, Math.round(long / apart));
    const count = odd && near % 2 === 0 ? near + 1 : near;
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    return Array.from({ length: count }, (_, i) => {
      const t = (i + 0.5) / count;
      return {
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t,
        angle,
        side,
        i,
        count,
        step: long / count,
      };
    });
  });
}

/** Points about a place, turned and as large as said. */
const placed = (
  at: PathXY,
  angle: number,
  size: number,
): ((x: number, y: number) => PathXY) => {
  const [cos, sin] = [Math.cos(angle) * size, Math.sin(angle) * size];
  return (x, y) => ({
    x: at.x + x * cos - y * sin,
    y: at.y + x * sin + y * cos,
  });
};

function leaf(at: PathXY, angle: number, size: number, wide = 0.3): Subpath {
  const to = placed(at, angle, size);
  return closed([
    { ...to(0, 0), in: to(0.3, wide), out: to(0.3, -wide) },
    { ...to(1, 0), in: to(0.72, -wide * 0.9), out: to(0.72, wide * 0.9) },
  ]);
}

const disc = (at: PathXY, r: number): Subpath => {
  const k = r * 0.5522847498;
  const { x, y } = at;
  return closed([
    { x: x + r, y, in: { x: x + r, y: y - k }, out: { x: x + r, y: y + k } },
    { x, y: y + r, in: { x: x + k, y: y + r }, out: { x: x - k, y: y + r } },
    { x: x - r, y, in: { x: x - r, y: y + k }, out: { x: x - r, y: y - k } },
    { x, y: y - r, in: { x: x - k, y: y - r }, out: { x: x + k, y: y - r } },
  ]);
};

/** A flower of round petals. */
const petals = (at: PathXY, angle: number, r: number, count = 5): PathData =>
  Array.from({ length: count }, (_, i) => {
    const turn = angle + (i / count) * Math.PI * 2;
    return disc(
      {
        x: at.x + Math.cos(turn) * r * 0.56,
        y: at.y + Math.sin(turn) * r * 0.56,
      },
      r * 0.44,
    );
  });

/** A smooth line through places as a band `wide` across. */
function band(
  places: readonly PathXY[],
  wide: (t: number) => number,
  loops: boolean,
): PathData {
  const n = places.length;
  const at = (i: number) =>
    loops ? places[(i + n) % n] : places[Math.min(n - 1, Math.max(0, i))];
  const side = (k: number) => {
    const points = places.map((place, i) => {
      const [a, b] = [at(i - 1), at(i + 1)];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const long = Math.hypot(dx, dy) || 1;
      const half = (wide(i / (loops ? n : n - 1)) / 2) * k;
      return {
        x: place.x - (dy / long) * half,
        y: place.y + (dx / long) * half,
      };
    });
    return points.map((point, i): PathPoint => {
      const before = loops
        ? points[(i - 1 + n) % n]
        : points[Math.max(0, i - 1)];
      const after = loops
        ? points[(i + 1) % n]
        : points[Math.min(n - 1, i + 1)];
      const d = { x: (after.x - before.x) / 6, y: (after.y - before.y) / 6 };
      return {
        ...point,
        in: { x: point.x - d.x, y: point.y - d.y },
        out: { x: point.x + d.x, y: point.y + d.y },
      };
    });
  };
  const back = (points: PathPoint[]) =>
    points
      .reverse()
      .map(({ x, y, in: into, out }) => ({ x, y, in: out, out: into }));
  if (loops) return [closed(side(1)), closed(back(side(-1)))];
  const [there, home] = [side(1), back(side(-1))];
  delete there[0].in;
  delete there[n - 1].out;
  delete home[0].in;
  delete home[n - 1].out;
  return [closed([...there, ...home])];
}

/** A wave round a box: its places, `swing` to each side of it, turning at the corners. */
function winding(box: Box, apart: number, swing: number) {
  const places: PathXY[] = [];
  for (const { x, y, angle, i, count, step } of around(box, apart)) {
    const normal = { x: -Math.sin(angle), y: Math.cos(angle) };
    for (const part of [-0.25, 0.25]) {
      const t = (i + 0.5 + part) / count;
      // It is on the line at each corner, so it meets itself there.
      const ends = Math.min(1, Math.min(t, 1 - t) * count);
      const off = (part < 0 ? 1 : -1) * swing * ends;
      places.push({
        x: x + Math.cos(angle) * part * step + normal.x * off,
        y: y + Math.sin(angle) * part * step + normal.y * off,
      });
    }
  }
  return places;
}

/** A scroll: a line that winds into itself, from a place. */
function scroll(at: PathXY, angle: number, size: number, hand: 1 | -1) {
  const turns = 1.6;
  const count = 26;
  const places = Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const turn = angle + hand * (t * turns * Math.PI * 2);
    const r = size * (1 - t) ** 1.25 * 0.5;
    return { x: Math.cos(turn) * r, y: Math.sin(turn) * r };
  });
  const [first] = places;
  return places.map(({ x, y }) => ({
    x: at.x + x - first.x,
    y: at.y + y - first.y,
  }));
}

/** A frame's parts, the lowest first. */
export function frameParts(options: FrameOptions): FramePart[] {
  const { kind, width, height, color, second } = options;
  const most = Math.min(width, height) / 2;
  const margin = Math.min(Math.max(0, options.margin), most * 0.98);
  const size = Math.min(options.size, most - margin);
  if (!(size > 0)) return [];
  const box = inset({ x0: 0, y0: 0, x1: width, y1: height }, margin);
  const random = seededRandom(Math.round(options.seed) || 1);
  const grown = 2 ** ((options.detail - 50) / 35);
  const middle = inset(box, size / 2);
  const mould = (strips: readonly Strip[], shine: number) =>
    moulding(box, size, strips, options, shine);

  switch (kind) {
    case 'wood': {
      const parts = mould(
        [
          { to: 0.06, slope: 1, color: 0.5 },
          ...bow(0.06, 0.78, 10),
          { to: 0.84, slope: 1, color: 0.7 },
          { to: 1, slope: -1, color: 0.25 },
        ],
        0.34,
      );
      // The grain goes along each side.
      const grain: PathData = [];
      const lines = Math.round(7 * grown);
      corners(box).forEach((from, side) => {
        const to = corners(box)[(side + 1) % 4];
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const long = Math.hypot(to.x - from.x, to.y - from.y);
        const into = { x: -Math.sin(angle), y: Math.cos(angle) };
        for (let i = 0; i < lines; i++) {
          const deep = (0.12 + (0.62 * (i + random() * 0.7)) / lines) * size;
          const [begin, end] = [deep, long - deep];
          if (end <= begin) continue;
          const count = Math.max(4, Math.round(long / (size * 1.5)));
          const phase = random() * 9;
          const places = Array.from({ length: count + 1 }, (_, k) => {
            const along = begin + ((end - begin) * k) / count;
            const off =
              deep +
              Math.sin(phase + k * 1.3) * size * 0.012 +
              (random() - 0.5) * size * 0.012;
            return {
              x: from.x + Math.cos(angle) * along + into.x * off,
              y: from.y + Math.sin(angle) * along + into.y * off,
            };
          });
          const thin = size * (0.004 + 0.012 * random());
          grain.push(...band(places, () => thin, false));
        }
      });
      return [...parts, { path: grain, color: toward(color, second, 0.85) }];
    }
    case 'gilded': {
      const parts = mould(
        [
          { to: 0.05, slope: 1, color: 0.5 },
          ...bow(0.05, 0.3, 6),
          { to: 0.36, slope: -1, color: 0.6 },
          { to: 0.66, slope: 0.35 },
          { to: 0.7, slope: 1, color: 0.5 },
          ...bow(0.7, 0.92, 5),
          { to: 1, slope: -1, color: 0.45 },
        ],
        0.52,
      );
      // Carved in the hollow: a leaf, a bead, a leaf.
      const line = inset(box, size * 0.51);
      const dark: PathData = [];
      const bright: PathData = [];
      for (const { x, y, angle, step } of around(line, size * 0.5 * grown)) {
        const r = Math.min(step, size * 0.5 * grown) * 0.42;
        for (const way of [0, Math.PI]) {
          const from = placed({ x, y }, angle + way, r)(0.22, 0);
          dark.push(
            leaf(
              placed(from, angle + way, r)(0.03, 0.05),
              angle + way,
              r,
              0.42,
            ),
          );
          bright.push(leaf(from, angle + way, r * 0.94, 0.34));
        }
        dark.push(disc({ x: x + r * 0.05, y: y + r * 0.06 }, r * 0.24));
        bright.push(disc({ x, y }, r * 0.2));
      }
      return [
        ...parts,
        { path: dark, color: toward(second, '#000000', 0.25) },
        { path: bright, color: lit(color, 0.32) },
      ];
    }
    case 'black':
      return [
        ...mould(
          [
            { to: 0.05, slope: 1 },
            { to: 0.62, slope: 0.25 },
            { to: 0.68, slope: -1 },
            { to: 0.86, slope: -0.4 },
            { to: 0.93, slope: 1, color: 'second' },
            { to: 1, slope: -1, color: 'second' },
          ],
          0.3,
        ),
      ];
    case 'mat':
      return [
        ...mould(
          [
            { to: 0.03, slope: 1, color: 'second' },
            { to: 0.13, slope: 0.3, color: 'second' },
            { to: 0.16, slope: -1, color: 'second' },
          ],
          0.3,
        ),
        {
          path: ring(inset(box, size * 0.16), inset(box, size * 0.95)),
          color,
        },
        // The mat's own cut edge.
        ...moulding(
          inset(box, size * 0.95),
          size * 0.05,
          [{ to: 1, slope: -1 }],
          { ...options, color: lit(color, 0.5) },
          0.3,
        ),
      ];
    case 'lines': {
      const lines = Math.max(1, Math.round(3 * grown));
      return Array.from({ length: lines }, (_, i) => {
        const from = (i / lines) * size;
        const thick = (size / lines) * (i === 0 ? 0.42 : 0.16);
        return {
          path: ring(inset(box, from), inset(box, from + thick)),
          color: i % 2 ? second : color,
        };
      });
    }
    case 'deco': {
      const steps = Math.max(2, Math.round(3 * grown));
      const line = (deep: number, cut: number): PathXY[] => {
        const { x0, y0, x1, y1 } = inset(box, deep);
        return [
          { x: x0 + cut, y: y0 },
          { x: x1 - cut, y: y0 },
          { x: x1 - cut, y: y0 + cut },
          { x: x1, y: y0 + cut },
          { x: x1, y: y1 - cut },
          { x: x1 - cut, y: y1 - cut },
          { x: x1 - cut, y: y1 },
          { x: x0 + cut, y: y1 },
          { x: x0 + cut, y: y1 - cut },
          { x: x0, y: y1 - cut },
          { x: x0, y: y0 + cut },
          { x: x0 + cut, y: y0 + cut },
        ];
      };
      const parts: FramePart[] = [];
      for (let i = 0; i < steps; i++) {
        const deep = (i / steps) * size;
        const thick = (size / steps) * (i ? 0.2 : 0.34);
        const cut = size * (0.55 - (0.4 * i) / steps);
        parts.push({
          path: [
            closed(line(deep, cut)),
            closed(line(deep + thick, cut).reverse()),
          ],
          color: i % 2 ? second : color,
        });
      }
      // A fan in each corner.
      const fan: PathData = [];
      corners(inset(box, size * 0.08)).forEach((at, i) => {
        const begins = (i * Math.PI) / 2;
        for (let ray = 0; ray < 5; ray++) {
          const turn = begins + ((ray + 0.5) / 5) * (Math.PI / 2);
          fan.push(leaf(at, turn, size * 0.46, 0.13));
        }
      });
      parts.push({ path: fan, color: second });
      return parts;
    }
    case 'vine':
    case 'garland': {
      const vine = kind === 'vine';
      const apart = size * (vine ? 0.9 : 0.34) * grown;
      const swing = vine ? size * 0.2 : 0;
      const stem = vine ? winding(middle, apart, swing) : corners(middle);
      const leaves: [PathData, PathData] = [[], []];
      const fruit: PathData = [];
      for (const { x, y, angle, i, step } of around(
        middle,
        vine ? apart / 2 : apart,
      )) {
        const long = Math.min(size * 0.46, step * (vine ? 0.95 : 1.35));
        const hands = vine ? [i % 2 ? 1 : -1] : [1, -1];
        for (const hand of hands) {
          const turn =
            angle + hand * (vine ? 0.95 : 0.62) + (random() - 0.5) * 0.35;
          leaves[random() < 0.5 ? 0 : 1].push(
            leaf(
              { x, y },
              turn,
              long * (0.85 + 0.3 * random()),
              vine ? 0.34 : 0.26,
            ),
          );
        }
        if (!vine && i % 4 === 2) {
          for (let k = 0; k < 3; k++) {
            const turn = angle + (k / 3) * Math.PI * 2;
            fruit.push(
              disc(
                {
                  x: x + Math.cos(turn) * size * 0.07,
                  y: y + Math.sin(turn) * size * 0.07,
                },
                size * 0.058,
              ),
            );
          }
        }
      }
      const line = vine
        ? band(stem, () => size * 0.05, true)
        : ring(inset(middle, -size * 0.02), inset(middle, size * 0.02));
      return [
        { path: line, color: vine ? second : toward(color, '#000000', 0.25) },
        { path: leaves[0], color },
        { path: leaves[1], color: lit(color, 0.24) },
        ...(fruit.length ? [{ path: fruit, color: second }] : []),
      ];
    }
    case 'flowers': {
      const big = size * 0.44 * Math.min(1.1, grown);
      const green: PathData = [];
      const blooms: PathData[] = [[], []];
      const hearts: PathData = [];
      const bloom = (at: PathXY, r: number, pale: 0 | 1) => {
        blooms[pale].push(...petals(at, random() * 6, r));
        hearts.push(disc(at, r * 0.24));
      };
      for (const { x, y, angle, i, step } of around(
        middle,
        size * 0.95 * grown,
        true,
      )) {
        for (const way of [0, Math.PI]) {
          for (const hand of [-0.5, 0.5]) {
            green.push(
              leaf(
                { x, y },
                angle + way + hand,
                Math.min(step * 0.56, size * 0.6),
                0.24,
              ),
            );
          }
        }
        // Small beside the big ones in the corners.
        bloom({ x, y }, big * (i % 2 ? 0.9 : 0.62), i % 2 ? 0 : 1);
      }
      for (const at of corners(middle)) bloom(at, big * 1.1, 0);
      return [
        { path: green, color: second },
        { path: blooms[1], color: lit(color, 0.5) },
        { path: blooms[0], color },
        { path: hearts, color: '#f4c64e' },
      ];
    }
    case 'dots': {
      const big: PathData = [];
      const small: PathData = [];
      for (const { x, y, i } of around(middle, size * 0.62 * grown, true)) {
        (i % 2 ? big : small).push(
          disc({ x, y }, size * (i % 2 ? 0.24 : 0.13) * Math.min(1.4, grown)),
        );
      }
      for (const at of corners(middle)) {
        big.push(disc(at, size * 0.3 * Math.min(1.4, grown)));
      }
      return [
        { path: big, color },
        { path: small, color: second },
      ];
    }
    case 'waves':
      return [0, 1, 2].map((row) => ({
        path: band(
          winding(
            inset(box, size * (0.24 + row * 0.26)),
            size * 0.9 * grown,
            size * 0.13,
          ),
          () => size * 0.085,
          true,
        ),
        color: toward(color, second, row / 2),
      }));
    case 'scrolls': {
      const curls: PathData = [];
      const drops: PathData = [];
      const reach = size * 1.5 * grown;
      corners(inset(box, size * 0.42)).forEach((at, i) => {
        const along = (i * Math.PI) / 2;
        for (const [way, hand] of [
          [along, 1],
          [along + Math.PI / 2, -1],
        ] as const) {
          const from = {
            x: at.x + Math.cos(way) * size * 0.1,
            y: at.y + Math.sin(way) * size * 0.1,
          };
          // The stem they grow from.
          curls.push(
            ...band(
              [0, 0.5, 1].map((t) => ({
                x: from.x + Math.cos(way) * reach * 1.25 * t,
                y: from.y + Math.sin(way) * reach * 1.25 * t,
              })),
              (t) => size * 0.055 * (1 - t * 0.7),
              false,
            ),
          );
          for (const [by, big] of [
            [0, 1],
            [0.62, 0.68],
            [1.05, 0.44],
          ]) {
            const begin = {
              x: from.x + Math.cos(way) * reach * by,
              y: from.y + Math.sin(way) * reach * by,
            };
            const turn = way + (by === 0.62 ? -1 : 1) * hand * (Math.PI / 2);
            curls.push(
              ...band(
                scroll(
                  begin,
                  turn,
                  size * 0.62 * big,
                  by === 0.62 ? hand : (-hand as 1 | -1),
                ),
                (t) => size * 0.07 * big * (1 - t * 0.75),
                false,
              ),
            );
          }
          drops.push(
            leaf(
              {
                x: from.x + Math.cos(way) * reach * 1.25,
                y: from.y + Math.sin(way) * reach * 1.25,
              },
              way,
              size * 0.5,
              0.16,
            ),
          );
        }
        drops.push(disc(at, size * 0.11));
      });
      const thin = ring(inset(box, size * 0.88), inset(box, size * 0.92));
      return [
        { path: thin, color: second },
        { path: curls, color },
        { path: drops, color: second },
      ];
    }
    default: {
      // A postage stamp: paper round the picture, its edge torn at a row of holes.
      const hole = Math.max(1, size * 0.2 * grown);
      const edge = corners(box);
      const points: PathPoint[] = [];
      edge.forEach((from, side) => {
        const to = edge[(side + 1) % 4];
        const long = Math.hypot(to.x - from.x, to.y - from.y);
        const count = Math.max(2, Math.round(long / (hole * 3)));
        const d = { x: (to.x - from.x) / long, y: (to.y - from.y) / long };
        const into = { x: -d.y, y: d.x };
        const at = (along: number, deep: number): PathXY => ({
          x: from.x + d.x * along + into.x * deep,
          y: from.y + d.y * along + into.y * deep,
        });
        points.push(at(0, 0));
        const k = hole * 0.5522847498;
        for (let i = 0; i < count; i++) {
          const middleOf = ((i + 0.5) * long) / count;
          points.push(
            { ...at(middleOf - hole, 0), out: at(middleOf - hole, k) },
            {
              ...at(middleOf, hole),
              in: at(middleOf - k, hole),
              out: at(middleOf + k, hole),
            },
            { ...at(middleOf + hole, 0), in: at(middleOf + hole, k) },
          );
        }
      });
      return [
        {
          path: [
            closed(points),
            closed([...corners(inset(box, size))].reverse()),
          ],
          color,
        },
        {
          path: ring(inset(box, size * 0.97), inset(box, size)),
          color: second,
        },
      ];
    }
  }
}
