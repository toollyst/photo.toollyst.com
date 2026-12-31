import { describe, expect, it } from 'vitest';
import type { PathData, Subpath } from '../../src/core/path/vector-path';
import {
  drawSolid,
  type SolidPaint,
  type SolidView,
  seenSolid,
} from '../../src/core/solid/draw';
import { extrudedSide, solidMesh } from '../../src/core/solid/mesh';
import { outlinesOf } from '../../src/core/solid/outline';
import { pillowOf } from '../../src/core/solid/pillow';
import {
  eyeOf,
  fittingInset,
  insetLoops,
  litColor,
  type ThreeDSettings,
  threeDFaces,
  towardLight,
} from '../../src/core/three-d';

const K = 0.5522847498;

/** A circle of four curves. */
const circle = (r: number, cx = 0, cy = 0): Subpath => ({
  closed: true,
  points: [
    [0, -1, 1, 0],
    [1, 0, 0, 1],
    [0, 1, -1, 0],
    [-1, 0, 0, -1],
  ].map(([x, y, dx, dy]) => ({
    x: cx + x * r,
    y: cy + y * r,
    in: { x: cx + (x - dx * K) * r, y: cy + (y - dy * K) * r },
    out: { x: cx + (x + dx * K) * r, y: cy + (y + dy * K) * r },
  })),
});

const polygon = (...points: [number, number][]): Subpath => ({
  closed: true,
  points: points.map(([x, y]) => ({ x, y })),
});

const SETTINGS: ThreeDSettings = {
  kind: 'extrude',
  depth: 40,
  cap: true,
  volume: 1,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  perspective: 0,
  revolve: 360,
  offset: 0,
  lightAngle: -45,
  lightHeight: 45,
  intensity: 1,
  ambient: 0.2,
  highlight: 0.5,
};

const RED = [230, 60, 60];
const BLACK = [0, 0, 0];

/** An object drawn in the middle of a picture `side` across: RGBA at x, y. */
function drawn(
  path: PathData,
  more: Partial<ThreeDSettings>,
  {
    side = 200,
    art = [],
    place = { a: 1, b: 0, c: 0, d: 1, e: side / 2, f: side / 2 },
  }: {
    side?: number;
    art?: SolidPaint['art'];
    place?: SolidView['place'];
  } = {},
) {
  const settings = { ...SETTINGS, ...more };
  const size = { width: 100, height: 100 };
  const mesh = solidMesh(path, size, settings, {
    by: insetLoops,
    fits: fittingInset,
  });
  const seen = seenSolid(mesh, {
    ...settings,
    eye: eyeOf(size, settings),
    place,
  });
  const data = new Uint8ClampedArray(side * side * 4);
  drawSolid(
    seen,
    { width: side, height: side },
    {
      color: RED,
      shade: BLACK,
      light: { ...settings, toward: towardLight(settings) },
      art,
    },
    (part) => {
      for (let y = 0; y < part.height; y++) {
        data.set(
          part.data.subarray(y * part.width * 4, (y + 1) * part.width * 4),
          ((y + part.y) * side + part.x) * 4,
        );
      }
    },
  );
  const at = (x: number, y: number) => [
    ...data.subarray((y * side + x) * 4, (y * side + x) * 4 + 4),
  ];
  let covered = 0;
  for (let i = 3; i < data.length; i += 4) covered += data[i] / 255;
  return { at, covered, mesh, data };
}

describe('a 3D object drawn pixel by pixel', () => {
  it('lights an inflated circle as a ball, to a level or two, its rim round', () => {
    const r = 80;
    const { at, covered } = drawn([circle(r)], {
      kind: 'inflate',
      depth: r,
      bothSides: true,
    });
    const toLight = towardLight(SETTINGS);
    const half = [toLight[0], toLight[1], toLight[2] + 1];
    const long = Math.hypot(...half);
    let worst = 0;
    for (let y = 22; y < 178; y += 3) {
      for (let x = 22; x < 178; x += 3) {
        const [px, py] = [x + 0.5 - 100, y + 0.5 - 100];
        // Its last pixels turn away faster than a pixel can say.
        if (Math.hypot(px, py) > r - 4) continue;
        const n = [px / r, py / r, Math.sqrt(r * r - px * px - py * py) / r];
        const dot = (a: readonly number[]) =>
          n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
        const diffuse = Math.max(0, dot(toLight));
        const right = litColor(RED, BLACK, {
          light: 0.2 + 0.8 * diffuse,
          shine: 0.5 * Math.max(0, dot(half) / long) ** 24 * diffuse,
        });
        for (let c = 0; c < 3; c++) {
          worst = Math.max(worst, Math.abs(at(x, y)[c] - right[c]));
        }
      }
    }
    expect(worst).toBeLessThan(3);
    expect(Math.abs(covered / (Math.PI * r * r) - 1)).toBeLessThan(0.001);
  });

  it('draws the same faces a vector file has: their places and colors', () => {
    const star = [
      polygon([0, -50], [12, -12], [50, 0], [12, 12], [0, 50], [-30, 0]),
    ];
    const settings = { ...SETTINGS, rotateX: -20, rotateY: 35 };
    const { at } = drawn(star, settings);
    const front = threeDFaces(star, { width: 100, height: 100 }, settings).at(
      -1,
    );
    if (!front) throw new Error('no front');
    const middle = front.loops[0].reduce(
      (sum, p) => ({ x: sum.x + p.x / 6, y: sum.y + p.y / 6 }),
      { x: 0, y: 0 },
    );
    const color = litColor(RED, BLACK, front);
    const here = at(Math.floor(100 + middle.x), Math.floor(100 + middle.y));
    for (let c = 0; c < 3; c++) {
      expect(Math.abs(here[c] - color[c])).toBeLessThanOrEqual(1);
    }
    expect(here[3]).toBe(255);
  });

  it('fills an edge’s pixels by how much of each it covers', () => {
    // A square turned 20° in the picture, seen flat: its area to a thousandth.
    const { covered, data } = drawn(
      [polygon([-40, -40], [40, -40], [40, 40], [-40, 40])],
      { kind: 'plane', rotateZ: 20 },
    );
    expect(Math.abs(covered / 6400 - 1)).toBeLessThan(0.001);
    const levels = new Set<number>();
    for (let i = 3; i < data.length; i += 4) levels.add(data[i]);
    expect(levels.size).toBeGreaterThan(20);
  });

  it('a revolve has no steps round it: its light runs a little from pixel to pixel', () => {
    // A cylinder 60 round; its axis is the box's left edge.
    const { at } = drawn(
      [polygon([-50, -40], [10, -40], [10, 40], [-50, 40])],
      { kind: 'revolve', highlight: 0 },
    );
    const row = Array.from({ length: 112 }, (_, i) => at(44 + i, 100)[0]);
    const steps = row.slice(1).map((value, i) => Math.abs(value - row[i]));
    expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(80);
    expect(Math.max(...steps)).toBeLessThan(14);
    // Smooth: the light's own change changes by no more than a level or two.
    const bends = steps
      .slice(6, -6)
      .map((value, i, all) => Math.abs(value - (all[i + 1] ?? value)));
    expect(Math.max(...bends)).toBeLessThanOrEqual(2);
  });

  it('hides what is behind, whichever part is made first', () => {
    // A ring lying down: its near side before its far one, its hole open.
    const { at } = drawn([circle(12, -20)], {
      kind: 'revolve',
      offset: 0,
      rotateX: -40,
    });
    expect(at(100, 100)[3]).toBe(0);
    expect(at(100, 123)[3]).toBe(255);
    expect(at(100, 77)[3]).toBe(255);
  });

  it('closes the ends of a filled outline turned part of the way', () => {
    const { mesh } = drawn([circle(12, -20)], {
      kind: 'revolve',
      revolve: 200,
    });
    expect(mesh.flats).toHaveLength(2);
    expect(
      drawn([circle(12, -20)], { kind: 'revolve' }).mesh.flats,
    ).toHaveLength(0);
  });

  it('lays artwork on the front, lit as it is, and keeps it there turned away', () => {
    const blue = {
      levels: [
        {
          width: 2,
          height: 2,
          data: new Uint8ClampedArray(
            [0, 1, 2, 3].flatMap(() => [0, 0, 255, 255]),
          ),
        },
      ],
      left: -20,
      top: -20,
      width: 40,
      height: 40,
      round: 0,
    };
    const square = [polygon([-50, -50], [50, -50], [50, 50], [-50, 50])];
    const { at } = drawn(
      square,
      { lightHeight: 90, highlight: 0 },
      { art: [blue] },
    );
    expect(at(100, 100)).toEqual([0, 0, 255, 255]);
    expect(at(60, 100)).toEqual([230, 60, 60, 255]);
    const away = drawn(square, { rotateY: 180 }, { art: [blue] });
    expect(away.at(100, 100)[2]).toBeLessThan(80);
  });

  it('lays artwork upright on the side it is told, counted as a clock goes', () => {
    // Top half blue, bottom half clear.
    const data = new Uint8ClampedArray(2 * 2 * 4);
    data.set([0, 0, 255, 255, 0, 0, 255, 255]);
    const square = [polygon([-50, -50], [50, -50], [50, 50], [-50, 50])];
    const onSide = (side: number, more: Partial<ThreeDSettings>) => {
      const box = extrudedSide(square, 40, side);
      if (!box) throw new Error('no side');
      return drawn(
        square,
        { side, ambient: 1, highlight: 0, ...more },
        {
          art: [
            null,
            {
              levels: [{ width: 2, height: 2, data }],
              left: 0,
              top: 0,
              width: box.width,
              height: box.height,
              round: 0,
            },
          ],
        },
      );
    };
    const blue = ([r, , b]: number[]) => b > 200 && r < 60;
    // 1, the right one, seen from the right: 40 across (deep), 100 down.
    expect(extrudedSide(square, 40, 1)).toEqual({
      x: 0,
      y: 0,
      width: 40,
      height: 100,
    });
    const right = onSide(1, { rotateY: -90 });
    expect(blue(right.at(100, 70))).toBe(true);
    expect(blue(right.at(100, 130))).toBe(false);
    // 2, the one below; 4, the one on top, seen from above: its back is up.
    const top = onSide(4, { rotateX: -90 });
    expect(blue(top.at(100, 90))).toBe(true);
    expect(blue(top.at(100, 110))).toBe(false);
    // Past the last it is the first again; the others are left alone.
    expect(extrudedSide(square, 40, 5)).toEqual(extrudedSide(square, 40, 1));
    expect(blue(onSide(3, { rotateY: -90 }).at(100, 70))).toBe(false);
  });

  it('rises highest where it is widest, its slope running smoothly', () => {
    // A bar with a wide end: the wide end stands higher, nothing has a ridge.
    const pillow = pillowOf(
      outlinesOf([
        polygon(
          [-90, -10],
          [20, -10],
          [20, -40],
          [90, -40],
          [90, 40],
          [20, 40],
          [20, 10],
          [-90, 10],
        ),
      ]),
    );
    if (!pillow) throw new Error('nothing puffs');
    const { left, top, cell, columns, rise } = pillow;
    const rowAt = (y: number) => Math.round((y - top) / cell);
    const heights = Array.from(
      rise.subarray(rowAt(0) * (columns + 1), (rowAt(0) + 1) * (columns + 1)),
    );
    const at = (x: number) => heights[Math.round((x - left) / cell)];
    expect(at(-40)).toBeLessThan(at(55) / 4);
    // Over the bar a parabola's: 1 − (y / half)² of its middle.
    const across = (y: number) =>
      rise[rowAt(y) * (columns + 1) + Math.round((-40 - left) / cell)];
    const y = top + rowAt(6) * cell;
    expect(across(6) / across(0)).toBeCloseTo(1 - (y / 10) ** 2, 1);
  });

  it('keeps a band’s seam out of a picture taller than one band', () => {
    const tall = drawn(
      [circle(700)],
      { kind: 'inflate', depth: 700, bothSides: true, highlight: 0 },
      { side: 1440 },
    );
    let worst = 0;
    for (let y = 100; y < 1340; y++) {
      worst = Math.max(
        worst,
        Math.abs(tall.at(720, y)[0] - tall.at(720, y - 1)[0]),
      );
    }
    expect(worst).toBeLessThanOrEqual(2);
  });
});
