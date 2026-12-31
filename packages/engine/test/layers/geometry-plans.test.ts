import { describe, expect, it } from 'vitest';

import { resamplePixels } from '../../src/core/pixels/resample-filter';
import { shearCurve } from '../../src/filters/displace';
import { defringe } from '../../src/filters/lens';
import {
  quadOf,
  straightenedSize as straightSizeOf,
} from '../../src/filters/perspective';
import { contentAwareScale } from '../../src/filters/seam-carve';
import { getLayerSpec } from '../../src/layers';
import { borderLayout } from '../../src/layers/border/spec';
import { collagePlan } from '../../src/layers/collage/plan';
import { seamPlan } from '../../src/layers/content-aware-scale/plan';
import { layerSchema } from '../../src/layers/define';
import { resizePlan, resizeTargetAt } from '../../src/layers/resize/spec';
import {
  straightenedSize,
  tiltMap,
  turnedSize,
} from '../../src/layers/transform/spec';
import { normalizeProps } from '../../src/schema';

/*
 * The pure pieces both engines share for the layers that change the
 * picture's size or bend it (the 8-bit renderers and the GPU ones read
 * them alike), and the float paths of the 8-bit filters that the GPU
 * engine's exact references run (`render/bench/bench-exact-geometry.ts`).
 */

const props = (kind: string, given: Record<string, unknown> = {}) =>
  // biome-ignore lint/suspicious/noExplicitAny: each layer's own values
  normalizeProps(layerSchema(getLayerSpec(kind) as any), given) as any;

function bytes(width: number, height: number) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    const p = i / 4;
    data[i] = (p * 37) % 256;
    data[i + 1] = (p * 11) % 256;
    data[i + 2] = ((p % width) * 9) % 256;
    data[i + 3] = 255;
  }
  return { data, width, height };
}

describe('geometry plans', () => {
  it('borders: the canvas grown evenly, a bottom added, the picture placed whole', () => {
    const layout = borderLayout(
      { width: 200, height: 100 },
      props('border', { size: 10, mode: 'even', bottom: 20, radius: 5 }),
    );
    expect(layout).toEqual({
      width: 220,
      height: 140,
      x: 10,
      y: 10,
      radius: 7,
    });
    expect(
      borderLayout(
        { width: 200, height: 100 },
        props('border', { size: 0, bottom: 0, radius: 0 }),
      ),
    ).toBeNull();
  });

  it('turns: quarter turns swap the sides; a tilt cropped fits inside', () => {
    expect(turnedSize({ width: 30, height: 20 }, 90)).toEqual({
      width: 20,
      height: 30,
    });
    expect(turnedSize({ width: 30, height: 20 }, 180)).toEqual({
      width: 30,
      height: 20,
    });
    const grown = straightenedSize({ width: 300, height: 200 }, 10, 'expand');
    const cropped = straightenedSize({ width: 300, height: 200 }, 10, 'crop');
    expect(grown.width).toBeGreaterThan(300);
    expect(cropped.width).toBeLessThan(300);
    // The middle of the picture lands in the middle of the canvas.
    expect(tiltMap({ width: 300, height: 200 }, 10, grown)(0.5, 0.5)).toEqual([
      grown.width / 2,
      grown.height / 2,
    ]);
  });

  it('resizes: cover takes the middle of the picture, contain centers it', () => {
    const input = { width: 400, height: 200 };
    const target = { width: 100, height: 100 };
    const cover = resizePlan(
      input,
      target,
      props('resize', { mode: 'exact', fill: 'cover' }),
    );
    expect(cover.area).toEqual({ x: 100, y: 0, width: 200, height: 200 });
    const contain = resizePlan(
      input,
      target,
      props('resize', { mode: 'exact', fill: 'contain' }),
    );
    expect(contain).toMatchObject({
      width: 100,
      height: 50,
      canvas: { x: 0, y: 25, width: 100, height: 100 },
    });
    // A quarter-size preview of an 800 px picture made 400 px wide.
    expect(
      resizeTargetAt(
        { width: 200, height: 100 },
        props('resize', { mode: 'width', width: 400 }),
        0.25,
      ),
    ).toEqual({ width: 100, height: 50 });
  });

  it('perspective crops: corners in pixels, a ratio keeping their area', () => {
    const quad = quadOf(
      { x1: 0, y1: 0, x2: 1, y2: 0 },
      { x1: 0, y1: 1, x2: 1, y2: 1 },
      300,
      200,
    );
    expect(quad).toEqual([
      [0, 0],
      [300, 0],
      [300, 200],
      [0, 200],
    ]);
    expect(straightSizeOf(quad, 0)).toEqual({ width: 300, height: 200 });
    const square = straightSizeOf(quad, 1);
    expect(square.width).toBe(square.height);
    expect(square.width).toBe(245);
  });

  it('content-aware scale: no plan when the size stays', () => {
    expect(
      seamPlan(
        { width: 100, height: 80 },
        props('content-aware-scale', { width: 100, height: 100 }),
      ),
    ).toBeNull();
    expect(
      seamPlan(
        { width: 100, height: 80 },
        props('content-aware-scale', { width: 200, height: 100, amount: 100 }),
      ),
    ).toEqual({
      to: { width: 200, height: 80 },
      carved: { width: 150, height: 80 },
    });
  });

  it('collages: cells in a grid, empty spots left for photos not open', () => {
    const plan = collagePlan(
      [{ width: 100, height: 100 }, null],
      props('collage', {
        layout: 'grid-4',
        width: 1000,
        gap: 0,
        padding: 0,
        cell: '1:1',
      }),
      1,
    );
    expect(plan.width).toBe(1000);
    expect(plan.height).toBe(1000);
    expect(plan.cells.map(({ image }) => image)).toEqual([0, null, null, null]);
    expect(plan.cells[0].drawn).toEqual({ x: 0, y: 0, w: 500, h: 500 });
  });

  it('shears along the parabola through its three amounts', () => {
    const across = shearCurve(10, -20, 30, 200);
    expect(across(0)).toBeCloseTo(20);
    expect(across(0.5)).toBeCloseTo(-40);
    expect(across(1)).toBeCloseTo(60);
  });
});

describe('the 8-bit filters on floats', () => {
  it('resample floats as bytes, without the rounding', () => {
    const source = bytes(37, 23);
    for (const method of ['bilinear', 'bicubic-sharper'] as const) {
      const byte = resamplePixels(source, 9, 6, method);
      const float = resamplePixels(
        { ...source, data: Float32Array.from(source.data) },
        9,
        6,
        method,
      );
      expect(float.data).toBeInstanceOf(Float32Array);
      for (let i = 0; i < byte.data.length; i++) {
        const v = Math.min(255, Math.max(0, float.data[i]));
        expect(Math.abs(v - byte.data[i])).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it('carve seams in floats as in bytes when nothing is doubled', () => {
    const source = bytes(40, 30);
    const byte = contentAwareScale(source, 30, 30);
    const float = contentAwareScale(
      { ...source, data: Float32Array.from(source.data) },
      30,
      30,
    );
    expect([...float.data]).toEqual([...byte.data]);
  });

  it('clear fringes in floats as in bytes', () => {
    // A purple edge beside white and black.
    const width = 12;
    const data = new Uint8ClampedArray(width * 4 * 4);
    for (let p = 0; p < width * 4; p++) {
      const x = p % width;
      data.set(
        x < 5
          ? [0, 0, 0, 255]
          : x < 7
            ? [150, 40, 200, 255]
            : [255, 255, 255, 255],
        p * 4,
      );
    }
    const floats = Float32Array.from(data);
    defringe(data, width, 4, 80, 0);
    defringe(floats, width, 4, 80, 0);
    expect(floats.some((v, i) => v !== Math.round(v) || v !== data[i])).toBe(
      true,
    );
    for (let i = 0; i < data.length; i++) {
      expect(Math.abs(floats[i] - data[i])).toBeLessThanOrEqual(0.5);
    }
  });
});
