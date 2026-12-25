import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../src/core/types';
import {
  isPlainWideAngle,
  remapPixels,
  smallestEigenvector,
  sphericalTurn,
  tracedLine,
  type WideAngleSettings,
  wideAngleLens,
  wideAngleMap,
} from '../../src/filters/wide-angle';

const W = 200;
const H = 100;

const PLAIN: WideAngleSettings = {
  correction: 'perspective',
  focal: 15,
  scale: 100,
  lines: [],
  horizontals: [],
  verticals: [],
};

const traced = (...points: number[]): Stroke => ({
  erase: false,
  size: 1,
  points,
});

/** Where the result's pixel (x, y) reads the picture. */
const readAt = (map: Float32Array, x: number, y: number) => {
  const i = (Math.floor(y) * W + Math.floor(x)) * 2;
  return [map[i], map[i + 1]];
};

describe('Adaptive Wide Angle', () => {
  it('changes nothing with no lens to undo and no lines', () => {
    expect(isPlainWideAngle(PLAIN)).toBe(true);
    const map = wideAngleMap(PLAIN, W, H);
    expect(readAt(map, 30, 70)).toEqual([30.5, 70.5]);
  });

  it('undoes a fisheye: the middle and the short sides’ middles stay, a straight row comes from a curve', () => {
    const map = wideAngleMap({ ...PLAIN, correction: 'fisheye' }, W, H);
    const [mx, my] = readAt(map, 100, 50);
    expect(mx).toBeCloseTo(100.5, 0);
    expect(my).toBeCloseTo(50.5, 0);
    const [, top] = readAt(map, 100, 0);
    expect(top).toBeCloseTo(0.5, 0);
    // Three pixels of one straight row read from points off one line:
    // the lens bent it, bowing away from the middle.
    const row = [20, 100, 180].map((x) => readAt(map, x, 15));
    const between = (row[0][1] + row[2][1]) / 2;
    expect(Math.abs(row[1][1] - between)).toBeGreaterThan(1);
    // Toward the edge it reads nearer the middle than it shows.
    expect(row[0][0]).toBeGreaterThan(20.5);
  });

  it('makes a traced line level where it was', () => {
    // A slanted horizon from (40, 40) to (160, 60).
    const map = wideAngleMap(
      { ...PLAIN, horizontals: [traced(0.2, 0.4, 0.8, 0.6)] },
      W,
      H,
    );
    // Its middle row, 50, now shows it all along: at x 60 the line was at 43.3.
    for (const [x, y] of [
      [60, 43.3],
      [100, 50],
      [140, 56.7],
    ]) {
      const [sx, sy] = readAt(map, x, 50);
      expect(Math.abs(sx - (x + 0.5))).toBeLessThan(2);
      expect(Math.abs(sy - y)).toBeLessThan(2);
    }
  });

  it('makes a traced line upright, and a bent one straight', () => {
    const upright = wideAngleMap(
      { ...PLAIN, verticals: [traced(0.45, 0.1, 0.55, 0.9)] },
      W,
      H,
    );
    // The middle column now shows the slanted line from top to bottom.
    const [top] = readAt(upright, 100, 20);
    const [bottom] = readAt(upright, 100, 80);
    expect(top).toBeLessThan(97);
    expect(bottom).toBeGreaterThan(104);

    const straight = wideAngleMap(
      { ...PLAIN, lines: [traced(0.2, 0.5, 0.5, 0.3, 0.8, 0.5)] },
      W,
      H,
    );
    // The bend's top comes down toward the line through all of it.
    const [, peak] = readAt(straight, 100, 42);
    expect(peak).toBeLessThan(40);
  });

  it('reads between pixels, and is clear past the picture', () => {
    const source = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    };
    const out = new Uint8ClampedArray(12);
    remapPixels(
      source,
      new Float32Array([0.5, 0.5, 1, 0.5, Number.NaN, Number.NaN]),
      out,
    );
    expect([...out]).toEqual([255, 0, 0, 255, 128, 0, 128, 255, 0, 0, 0, 0]);
  });
});

describe('Full spherical', () => {
  type V = [number, number, number];
  /** A direction at a longitude and latitude (degrees): y up, z ahead. */
  const at = (lon: number, lat: number): V => {
    const [l, p] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
    return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
  };
  /** A direction's place in a 2:1 equirectangular picture, 0–1. */
  const place = ([x, y, z]: V) => [
    (Math.atan2(x, z) + Math.PI) / (2 * Math.PI),
    (Math.PI / 2 - Math.asin(y)) / Math.PI,
  ];
  // The camera tipped 12° forward round the x axis.
  const tip = (12 * Math.PI) / 180;
  const tipped = ([x, y, z]: V): V => [
    x,
    y * Math.cos(tip) - z * Math.sin(tip),
    y * Math.sin(tip) + z * Math.cos(tip),
  ];
  const stroke = (points: V[]) =>
    traced(...points.flatMap((p) => place(tipped(p))));
  const turn = (m: number[][], [x, y, z]: V): V => [
    m[0][0] * x + m[0][1] * y + m[0][2] * z,
    m[1][0] * x + m[1][1] * y + m[1][2] * z,
    m[2][0] * x + m[2][1] * y + m[2][2] * z,
  ];

  it('finds the smallest eigenvector', () => {
    const v = smallestEigenvector([
      [4, 1, 0],
      [1, 3, 0],
      [0, 0, 0.5],
    ]);
    expect(Math.abs(v[2])).toBeCloseTo(1, 6);
  });

  it('turns a tipped panorama so its uprights stand straight', () => {
    const settings: WideAngleSettings = {
      ...PLAIN,
      correction: 'spherical',
      verticals: [
        stroke([at(30, -40), at(30, 0), at(30, 40)]),
        stroke([at(-100, -30), at(-100, 30)]),
      ],
    };
    expect(isPlainWideAngle(settings)).toBe(false);
    const m = sphericalTurn(settings, 400, 200);
    // Each upright's points share a longitude again.
    for (const lon of [30, -100]) {
      const longitudes = [-35, 0, 35].map((lat) => {
        const [x, , z] = turn(m, tipped(at(lon, lat)));
        return (Math.atan2(x, z) * 180) / Math.PI;
      });
      expect(Math.max(...longitudes) - Math.min(...longitudes)).toBeLessThan(
        0.5,
      );
    }
    // The tip undone: what was ahead on the horizon is level again.
    const [, y] = turn(m, tipped(at(0, 0)));
    expect(Math.abs(y)).toBeLessThan(0.01);
  });

  it('lays a traced horizon on the equator, and the map reads round the seam', () => {
    const settings: WideAngleSettings = {
      ...PLAIN,
      correction: 'spherical',
      horizontals: [
        stroke([-150, -90, -30, 30, 90, 150].map((lon) => at(lon, 0))),
      ],
    };
    const m = sphericalTurn(settings, 400, 200);
    for (const lon of [-120, 0, 60, 170]) {
      expect(Math.abs(turn(m, tipped(at(lon, 0)))[1])).toBeLessThan(0.01);
    }
    const map = wideAngleMap(settings, 400, 200);
    for (let i = 0; i < map.length; i += 2) {
      expect(map[i]).toBeGreaterThanOrEqual(0.5);
      expect(map[i]).toBeLessThanOrEqual(399.5);
    }
  });

  it('with no lines leaves the panorama as it is', () => {
    const settings = { ...PLAIN, correction: 'spherical' as const };
    expect(isPlainWideAngle(settings)).toBe(true);
    expect(sphericalTurn(settings, 400, 200)).toEqual([
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]);
  });
});

describe('a line traced by its ends', () => {
  const size = { width: 1200, height: 800 };
  const a = { x: 0.08, y: 0.2 };
  const b = { x: 0.9, y: 0.3 };
  const places = (points: number[]) =>
    Array.from({ length: points.length / 2 }, (_, k) => [
      points[k * 2] * size.width,
      points[k * 2 + 1] * size.height,
    ]);

  it('is the straight one between them where no lens bends it', () => {
    const made = places(tracedLine(PLAIN, size, a, b));
    expect(made[0]).toEqual([96, 160]);
    expect(made.at(-1)).toEqual([1080, 240]);
    for (const [x, y] of made) {
      expect(y).toBeCloseTo(160 + ((x - 96) * 80) / 984, 6);
    }
  });

  it('follows the bend of a fisheye, and comes out straight', () => {
    const settings = { ...PLAIN, correction: 'fisheye' as const };
    const made = places(tracedLine(settings, size, a, b));
    expect(made[0][0]).toBeCloseTo(96);
    const [x, y] = made[8];
    // Bowed out: away from the middle of the picture.
    expect(y).toBeLessThan(160 + ((x - 96) * 80) / 984 - 20);
    // Undone with nothing pinned, all of it is on one line.
    const { fisheye } = wideAngleLens(settings, 1200, 800);
    if (!fisheye) throw new Error('no lens');
    const undone = made.map(([px, py]) => {
      const [dx, dy] = [px - 600, py - 400];
      const r = Math.hypot(dx, dy);
      const s = (fisheye.f * Math.tan(r / fisheye.f) * fisheye.k) / r;
      return [dx * s, dy * s];
    });
    const [p, q] = [undone[0], undone[undone.length - 1]];
    const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (const [ux, uy] of undone) {
      const off =
        ((q[0] - p[0]) * (uy - p[1]) - (q[1] - p[1]) * (ux - p[0])) / length;
      expect(Math.abs(off)).toBeLessThan(0.01);
    }
  });

  it('goes round the sphere of a panorama', () => {
    const settings = { ...PLAIN, correction: 'spherical' as const };
    // Two places as high as each other: the way between them goes over.
    const made = places(
      tracedLine(settings, size, { x: 0.3, y: 0.3 }, { x: 0.7, y: 0.3 }),
    );
    expect(made[8][1]).toBeLessThan(240 - 20);
    expect(made[8][0]).toBeCloseTo(600);
  });
});
