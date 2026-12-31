import { describe, expect, it } from 'vitest';
import { type Area, normalizeArea } from '../../../src/core/area/area';
import {
  areaMatrixFrom,
  areaTransformMatrix,
  movedFrom,
  reframeMatrix,
  transformArea,
} from '../../../src/core/area/area-transform';
import { affinePoint } from '../../../src/core/place/affine';

const FRAME = { width: 200, height: 100 };

const box = (x: number, y: number, width: number, height: number): Area => ({
  parts: [
    { op: 'add', shape: { kind: 'rect', rect: { x, y, width, height } } },
  ],
  feather: 0,
  invert: false,
});

const close = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) < 0.01;

describe('Transform Selection', () => {
  it('moves and scales a marquee about its middle, still a box', () => {
    const moved = transformArea(
      box(0.25, 0.25, 0.25, 0.5),
      { x: 0.1, scaleX: 50, scaleY: 50 },
      FRAME,
    );
    expect(moved?.parts).toEqual([
      {
        op: 'add',
        shape: {
          kind: 'rect',
          rect: { x: 0.4125, y: 0.375, width: 0.125, height: 0.25 },
        },
      },
    ]);
  });

  it('turns a marquee in pixels: a square stays square on a wide picture', () => {
    // 40 × 40 px in the middle of 200 × 100.
    const turned = transformArea(
      box(0.4, 0.3, 0.2, 0.4),
      { rotate: 45 },
      FRAME,
    );
    const [part] = turned?.parts ?? [];
    expect(part.shape.kind).toBe('lasso');
    if (part.shape.kind !== 'lasso') return;
    const px = part.shape.path[0].points.map(({ x, y }) => ({
      x: x * 200,
      y: y * 100,
    }));
    // Its corners at the ends of the diagonals, 20√2 px from the middle.
    const reach = 20 * Math.SQRT2;
    expect(close(px[0], { x: 100, y: 50 - reach })).toBe(true);
    expect(close(px[1], { x: 100 + reach, y: 50 })).toBe(true);
    expect(close(px[2], { x: 100, y: 50 + reach })).toBe(true);
    expect(close(px[3], { x: 100 - reach, y: 50 })).toBe(true);
  });

  it('turns an ellipse into its curve, not its box', () => {
    const area: Area = {
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'ellipse',
            rect: { x: 0.25, y: 0, width: 0.5, height: 1 },
          },
        },
      ],
      feather: 2,
      invert: true,
    };
    const turned = transformArea(area, { rotate: 90 }, FRAME);
    expect(turned).toMatchObject({ feather: 2, invert: true });
    const [part] = turned?.parts ?? [];
    if (part.shape.kind !== 'lasso') throw new Error(part.shape.kind);
    // A 100 px circle turned is the same circle: its top point goes to the right.
    const top = part.shape.path[0].points[0];
    expect(close({ x: top.x * 200, y: top.y * 100 }, { x: 150, y: 50 })).toBe(
      true,
    );
    expect(part.shape.path[0].points[0].in).toBeTruthy();
  });

  it('a box moved off the picture is still that box, and comes back as it was', () => {
    const start = box(0.5, 0.5, 0.5, 0.5);
    const moved = transformArea(start, { x: 0.75 }, FRAME);
    expect(moved?.parts[0].shape).toEqual({
      kind: 'rect',
      rect: { x: 1.25, y: 0.5, width: 0.5, height: 0.5 },
    });
    expect(transformArea(moved as Area, { x: -0.75 }, FRAME)).toEqual(start);
    // As thin as a pixel, too.
    const row = transformArea(box(0, 0.5, 1, 0.001), { y: 0.25 }, FRAME);
    expect(row?.parts[0].shape.kind).toBe('rect');
  });

  it('moves the points of a shape without a smooth edge, which stays without one', () => {
    const hard: Area = {
      parts: [
        {
          op: 'add',
          shape: {
            kind: 'ellipse',
            antialias: false,
            rect: { x: 0.25, y: 0, width: 0.5, height: 1 },
          },
        },
      ],
      feather: 0,
      invert: false,
    };
    const moved = transformArea(hard, { x: 0.1 }, FRAME);
    expect(moved?.parts[0].shape).toMatchObject({
      kind: 'ellipse',
      antialias: false,
      rect: { width: 0.5 },
    });
    const turned = transformArea(hard, { rotate: 30 }, FRAME);
    expect(turned?.parts[0].shape).toMatchObject({
      kind: 'lasso',
      antialias: false,
    });
  });

  it('moves a selection that is not outlines as a whole, and again into one map', () => {
    const subject: Area = {
      parts: [{ op: 'add', shape: { kind: 'subject', upTo: 's1' } }],
      feather: 0,
      invert: false,
    };
    const once = transformArea(subject, { x: 0.1 }, FRAME);
    expect(once?.parts[0].shape).toEqual({
      kind: 'moved',
      area: subject,
      matrix: [1, 0, 0, 1, 0.1, 0],
    });
    const twice = transformArea(once as Area, { y: -0.2 }, FRAME);
    expect(twice?.parts).toHaveLength(1);
    const shape = twice?.parts[0].shape;
    if (shape?.kind !== 'moved') throw new Error('not moved');
    expect(shape.area).toEqual(subject);
    expect(shape.matrix.map((n) => Math.round(n * 1e9) / 1e9)).toEqual([
      1, 0, 0, 1, 0.1, -0.2,
    ]);
    // Kept as it is stored.
    expect(normalizeArea(twice)).toEqual(twice);
  });

  it('does nothing for nothing, and refuses to flatten', () => {
    expect(transformArea(box(0, 0, 0.5, 0.5), {}, FRAME)).toBeNull();
    expect(transformArea(box(0, 0, 0.5, 0.5), { scaleX: 0 }, FRAME)).toBeNull();
    expect(transformArea(box(0, 0, 0.5, 0.5), { skewX: 90 }, FRAME)).toBeNull();
  });

  it('a 0–1 map keeps its move in pixels when the canvas changes round it', () => {
    const matrix = areaTransformMatrix({ rotate: 30 }, FRAME, {
      x: 0.5,
      y: 0.5,
    });
    if (!matrix) throw new Error('none');
    // The canvas grows to 400 × 100, the picture at its right half.
    const point = [0.5, 0, 0, 1, 0.5, 0] as const;
    const reframed = reframeMatrix(matrix, [...point]);
    const before = affinePoint(matrix, { x: 0.25, y: 0.25 });
    const after = affinePoint(reframed, { x: 0.5 + 0.25 / 2, y: 0.25 });
    expect(after.x).toBeCloseTo(0.5 + before.x / 2, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });
});

describe('a map of a picture that was cropped or turned', () => {
  const frame = { width: 600, height: 400 };

  it('says how large that picture was, and puts its pixels on whole ones', () => {
    // The right half of 1200 × 400, in 0–1 of what is left.
    const cropped = [2, 0, 0, 1, -1, 0] as const;
    expect(movedFrom([...cropped], frame)).toEqual({
      width: 1200,
      height: 400,
    });
    expect(
      areaMatrixFrom([...cropped], frame, { width: 1200, height: 400 }),
    ).toEqual([1, 0, 0, 1, -600, 0]);
    // 400 × 600 a quarter turn to the right.
    const turned = [0, 1, -1, 0, 1, 0] as const;
    expect(movedFrom([...turned], frame)).toEqual({ width: 400, height: 600 });
    expect(
      areaMatrixFrom([...turned], frame, { width: 400, height: 600 }),
    ).toEqual([0, 1, -1, 0, 600, 0]);
  });
});
