import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../src/core/types';
import { bodyField } from '../../src/layers/body/field';
import { MODEL_GIVEN } from '../../src/render/bench-models';
import { fieldPassInputs } from '../../src/render/gpu/field-remap';
import {
  fieldMap,
  fieldReach,
  type LiquifyField,
  liquifyField,
} from '../../src/render/liquify';

/*
 * The GPU reads a displacement field itself (`render/gpu/field-remap.ts`)
 * instead of a map worked out on the CPU (`fieldMap`). Its shader, here
 * in f32 as the GPU works (`Math.fround` at each step), from what the pass
 * is given (`fieldPassInputs`), reads each pixel where `fieldMap` says,
 * within a float's rounding, and keeps the same pixels.
 */

const KEEP = -1e30;
const f = Math.fround;

type Inputs = ReturnType<typeof fieldPassInputs>;

/** FIELD_REMAP's `field_at`, in f32. */
function fieldAt(
  { values, table }: Inputs,
  first: number,
  x: number,
  y: number,
) {
  const fx = Math.min(values.fw - 1, Math.max(0, f(x - 0.5)));
  const fy = Math.min(values.fh - 1, Math.max(0, f(y - 0.5)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const u = f(fx - x0);
  const v = f(fy - y0);
  const x1 = Math.min(values.fw - 1, x0 + 1);
  const y1 = Math.min(values.fh - 1, y0 + 1);
  const at = (i: number, j: number) => table[first + j * values.fw + i];
  const top = f(f(at(x0, y0) * f(1 - u)) + f(at(x1, y0) * u));
  const bottom = f(f(at(x0, y1) * f(1 - u)) + f(at(x1, y1) * u));
  return f(f(top * f(1 - v)) + f(bottom * v));
}

/** FIELD_REMAP's `pixel`: where (x, y) reads the picture, or null where it keeps its own. */
function shaderReads(
  inputs: Inputs,
  x: number,
  y: number,
  width: number,
  height: number,
): [number, number] | null {
  const { values } = inputs;
  if (
    x < values.left ||
    x > values.right ||
    y < values.top ||
    y > values.bottom
  ) {
    return null;
  }
  const kx = f(values.kx);
  const ky = f(values.ky);
  const fx = f(f(x + 0.5) * kx);
  const fy = f(f(y + 0.5) * ky);
  const dx = f(fieldAt(inputs, 0, fx, fy) / kx);
  const dy = f(fieldAt(inputs, values.fw * values.fh, fx, fy) / ky);
  if (Math.abs(dx) < f(1e-3) && Math.abs(dy) < f(1e-3)) return null;
  return [
    Math.min(width - 1, Math.max(0, f(x + dx))),
    Math.min(height - 1, Math.max(0, f(y + dy))),
  ];
}

/** The most the shader's place is from `fieldMap`'s, and how many pixels move. */
function compare(field: LiquifyField, width: number, height: number) {
  const inputs = fieldPassInputs(field, width, height);
  const map = fieldMap(field, width, height, KEEP);
  let most = 0;
  let moved = 0;
  let borderline = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 2;
      const own = map[o] < -1e29 ? null : [map[o], map[o + 1]];
      const shader = shaderReads(inputs, x, y, width, height);
      if (!own || !shader) {
        // Only a move right at the thousandth of a pixel may differ.
        if (own || shader) {
          const [sx, sy] = (own ?? shader) as number[];
          expect(Math.max(Math.abs(sx - x), Math.abs(sy - y))).toBeLessThan(
            1.01e-3,
          );
          borderline++;
        }
        continue;
      }
      moved++;
      most = Math.max(
        most,
        Math.abs(own[0] - shader[0]),
        Math.abs(own[1] - shader[1]),
      );
    }
  }
  return { most, moved, borderline };
}

describe('the field pass', () => {
  it('is given the field as dx then dy, and where it reaches', () => {
    const field = liquifyField(
      [
        {
          erase: false,
          mode: 'bloat',
          size: 40,
          strength: 60,
          points: [0.4, 0.6],
        },
      ],
      300,
      200,
    );
    if (!field) throw new Error('No field.');
    const { values, table } = fieldPassInputs(field, 300, 200);
    const n = field.width * field.height;
    expect(table.length).toBe(2 * n);
    expect(table.subarray(0, n)).toEqual(field.dx);
    expect(table.subarray(n)).toEqual(field.dy);
    const reach = fieldReach(field, 300, 200);
    expect(values).toMatchObject({
      edge: 1,
      fw: field.width,
      fh: field.height,
      kx: reach.kx,
      ky: reach.ky,
      left: reach.left,
      top: reach.top,
      right: reach.right,
      bottom: reach.bottom,
    });
  });

  it('reads a liquify field where fieldMap does, in f32', () => {
    const strokes: Stroke[] = [
      {
        erase: false,
        mode: 'twirl',
        size: 50,
        strength: 80,
        points: [0.5, 0.5],
      },
      {
        erase: false,
        mode: 'push',
        size: 20,
        strength: 70,
        points: [0.1, 0.2, 0.4, 0.3, 0.6, 0.25],
      },
    ];
    const field = liquifyField(strokes, 600, 400);
    if (!field) throw new Error('No field.');
    const { most, moved, borderline } = compare(field, 600, 400);
    expect(moved).toBeGreaterThan(20_000);
    expect(most).toBeLessThan(1e-4);
    expect(borderline).toBeLessThan(moved / 1000);
  });

  it("reads a body's field where fieldMap does, in f32", () => {
    const field = bodyField(
      MODEL_GIVEN.body.points as number[],
      { shoulders: 25, arms: 25, waist: 25, hips: 25, thighs: 25, legs: 25 },
      600,
      400,
    );
    if (!field) throw new Error('No field.');
    const { most, moved } = compare(field, 600, 400);
    expect(moved).toBeGreaterThan(20_000);
    expect(most).toBeLessThan(1e-4);
  });
});
