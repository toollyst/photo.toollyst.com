import { describe, expect, it } from 'vitest';

import type { PathData, Subpath } from '../../src/core/path/vector-path';
import { flowField, pathBlur } from '../../src/filters/path-blur';
import { flowBefore, pathBefore } from './path-blur-before';

const W = 40;
const H = 40;

/** One white pixel's column at x = 20 on black, as planes. */
function dotPlanes(px: number, py: number) {
  const data = new Float32Array(W * H * 4);
  for (let q = 0; q < W * H; q++) data[q * 4 + 3] = 255;
  data.set([255, 255, 255, 255], (py * W + px) * 4);
  return { width: W, height: H, data };
}
const lit = (planes: { data: Float32Array }, x: number, y: number) =>
  planes.data[(y * W + x) * 4];

const across = [
  {
    closed: false,
    points: [
      { x: 0.1, y: 0.5 },
      { x: 0.9, y: 0.5 },
    ],
  },
];
const down = [
  {
    closed: false,
    points: [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ],
  },
];

describe('Path Blur', () => {
  it('flows the way of the nearest line', () => {
    const flow = flowField(W, H, across);
    expect(flow.dx[0]).toBeCloseTo(1, 5);
    expect(flow.dy[0]).toBeCloseTo(0, 5);
    // Two lines: near each, its way.
    const both = flowField(W, H, [
      ...across.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p, y: 0 })),
      })),
      ...down.map((s) => ({
        ...s,
        points: s.points.map((p) => ({ ...p, x: 1 })),
      })),
    ]);
    const at = (x: number, y: number) =>
      Math.round(y / 8) * both.columns + Math.round(x / 8);
    expect(Math.abs(both.dx[at(8, 0)])).toBeGreaterThan(0.9);
    expect(Math.abs(both.dy[at(40, 32)])).toBeGreaterThan(0.9);
  });

  it('smears along the path and not across it', () => {
    const along = pathBlur(dotPlanes(20, 20), across, 8, true);
    expect(lit(along, 23, 20)).toBeGreaterThan(5);
    expect(lit(along, 17, 20)).toBeGreaterThan(5);
    expect(lit(along, 20, 23)).toBe(0);
    const turned = pathBlur(dotPlanes(20, 20), down, 8, true);
    expect(lit(turned, 20, 23)).toBeGreaterThan(5);
    expect(lit(turned, 23, 20)).toBe(0);
  });

  it('leaves a trail behind only, unless centered', () => {
    // Moving right: the dot's light trails to its right (read from behind).
    const trail = pathBlur(dotPlanes(20, 20), across, 8, false);
    expect(lit(trail, 24, 20)).toBeGreaterThan(5);
    expect(lit(trail, 16, 20)).toBe(0);
    expect(pathBlur(dotPlanes(20, 20), across, 0.5, true).data).toEqual(
      dotPlanes(20, 20).data,
    );
  });
});

/** A line of `count` points, curved between them. */
const bent = (
  count: number,
  middle = 0.5,
  tall = 0.35,
  start = 0,
): Subpath => ({
  closed: false,
  points: Array.from({ length: count }, (_, k) => {
    const x = 0.05 + (0.9 * k) / (count - 1);
    const y = middle + tall * Math.sin(k * 1.1 + start);
    const reach = 0.3 / (count - 1);
    return {
      x,
      y,
      in: { x: x - reach, y: y - tall / 7 },
      out: { x: x + reach, y: y + tall / 7 },
    };
  }),
});
const corners = (closed: boolean, ...points: [number, number][]): Subpath => ({
  closed,
  points: points.map(([x, y]) => ({ x, y })),
});
const TWENTY: PathData = [bent(20)];
const FIVE_LINES: PathData = Array.from({ length: 5 }, (_, k) =>
  bent(5, 0.1 + 0.2 * k, 0.09, k),
);
const PATHS: Record<string, PathData> = {
  'twenty points': TWENTY,
  'five lines': FIVE_LINES,
  round: [
    {
      closed: true,
      points: [
        [0.5, 0.2, 1, 0],
        [0.8, 0.5, 0, 1],
        [0.5, 0.8, -1, 0],
        [0.2, 0.5, 0, -1],
      ].map(([x, y, u, v]) => ({
        x,
        y,
        in: { x: x - 0.166 * u, y: y - 0.166 * v },
        out: { x: x + 0.166 * u, y: y + 0.166 * v },
      })),
    },
  ],
  // Both sides of a corner as near as each other: the first counts.
  corners: [corners(false, [0.1, 0.9], [0.5, 0.1], [0.9, 0.9])],
  // Over the same place twice, once each way; a line past the picture.
  'there and back': [
    corners(false, [0.2, 0.5], [0.8, 0.5], [0.2, 0.5]),
    corners(true, [-0.5, -0.2], [1.4, -0.2], [1.4, 1.3]),
  ],
  'a point and nothing': [
    corners(false, [0.5, 0.5], [0.5, 0.5]),
    corners(false),
  ],
};

/** The first place two grids of floats differ in a bit, -1 for none; every `every`th of `columns` alone. */
function firstApart(
  made: Float32Array,
  was: Float32Array,
  columns = made.length,
  every = 1,
) {
  const a = new Uint32Array(made.buffer);
  const b = new Uint32Array(was.buffer);
  if (a.length !== b.length) return -2;
  return a.findIndex(
    (bit, i) =>
      bit !== b[i] &&
      (i % columns) % every === 0 &&
      Math.floor(i / columns) % every === 0,
  );
}

describe('the flow of a path', () => {
  it('is every piece’s looked at from every point, bit for bit', () => {
    for (const [name, path] of Object.entries(PATHS)) {
      for (const [width, height] of [
        [700, 500],
        [40, 60],
        [1, 9],
      ]) {
        const made = flowField(width, height, path);
        const was = flowBefore(width, height, path);
        expect(made.columns, name).toBe(was.columns);
        expect(firstApart(made.dx, was.dx), `${name} ${width}`).toBe(-1);
        expect(firstApart(made.dy, was.dy), `${name} ${width}`).toBe(-1);
      }
    }
  });

  it('is so on 24 MP too', () => {
    for (const path of [TWENTY, FIVE_LINES]) {
      const made = flowField(6000, 4000, path);
      const was = flowBefore(6000, 4000, path, 8);
      expect(firstApart(made.dx, was.dx, made.columns, 8)).toBe(-1);
      expect(firstApart(made.dy, was.dy, made.columns, 8)).toBe(-1);
    }
  });

  it('is so of a long line of a pen too', () => {
    // A quarter of a million pieces.
    const path = [bent(1000)];
    const made = flowField(2000, 1500, path);
    const was = flowBefore(2000, 1500, path, 16);
    expect(firstApart(made.dx, was.dx, made.columns, 16)).toBe(-1);
    expect(firstApart(made.dy, was.dy, made.columns, 16)).toBe(-1);
  });

  it('smears a picture as it did', () => {
    const size = { width: 90, height: 70 };
    const data = Float32Array.from(
      { length: size.width * size.height * 4 },
      (_, i) => (Math.imul(i, 0x9e3779b1) >>> 0) / 2 ** 24,
    );
    for (const path of Object.values(PATHS)) {
      const made = pathBlur({ ...size, data }, path, 21.5, true);
      const was = pathBefore({ ...size, data }, path, 21.5, true);
      expect(firstApart(made.data, was.data)).toBe(-1);
    }
  });

  it('takes no longer for each piece there is', () => {
    const took = (path: PathData) => {
      const start = performance.now();
      flowField(6000, 4000, path);
      return performance.now() - start;
    };
    took(TWENTY);
    // 4,864 pieces: about 12 s when each was looked at.
    expect(took(TWENTY)).toBeLessThan(3000);
  });
});
