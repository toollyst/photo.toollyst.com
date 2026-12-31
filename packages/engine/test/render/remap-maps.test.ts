import { describe, expect, it } from 'vitest';

import type { Stroke } from '../../src/core/types';
import { distort, distortMap } from '../../src/filters/distort';
import { type Planes, sampleInto } from '../../src/filters/planes';
import {
  displacePixels,
  fieldMap,
  liquifyField,
} from '../../src/render/strokes/liquify';

/*
 * The maps the GPU engine reads a picture through (`render/gpu/remap.ts`)
 * are the 8-bit engine's own: reading the picture at each place they
 * give is what the 8-bit filter makes.
 */

const KEEP = -1e30;
/** Whether a map (floats) keeps a pixel. */
const kept = (x: number) => x < -1e29;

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

/** RGBA at (x, y), pixels' centers whole, from the four nearest, alpha weighted, edges held. */
function read(
  { data, width, height }: ReturnType<typeof bytes>,
  x: number,
  y: number,
) {
  const sx = Math.min(width - 1, Math.max(0, x));
  const sy = Math.min(height - 1, Math.max(0, y));
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const u = sx - x0;
  const v = sy - y0;
  const sum = [0, 0, 0, 0];
  for (const [px, py, w] of [
    [x0, y0, (1 - u) * (1 - v)],
    [x1, y0, u * (1 - v)],
    [x0, y1, (1 - u) * v],
    [x1, y1, u * v],
  ]) {
    const i = (py * width + px) * 4;
    const a = data[i + 3] * w;
    for (let c = 0; c < 3; c++) sum[c] += data[i + c] * a;
    sum[3] += a;
  }
  return [sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3]];
}

describe("a liquify field's map", () => {
  const strokes: Stroke[] = [
    {
      erase: false,
      mode: 'twirl',
      size: 50,
      strength: 80,
      points: [0.5, 0.5],
    },
  ];

  it('reads the picture where displacePixels does, and keeps the rest', () => {
    const source = bytes(48, 32);
    const field = liquifyField(strokes, 48, 32);
    expect(field).not.toBeNull();
    if (!field) return;
    const out = new Uint8ClampedArray(source.data.length);
    displacePixels(source, field, out);
    const map = fieldMap(field, 48, 32, KEEP);
    let moved = 0;
    for (let p = 0; p < 48 * 32; p++) {
      const own = [...source.data.subarray(p * 4, p * 4 + 4)];
      const made = [...out.subarray(p * 4, p * 4 + 4)];
      if (kept(map[p * 2])) {
        expect(made).toEqual(own);
        continue;
      }
      moved++;
      const expected = read(source, map[p * 2], map[p * 2 + 1]);
      for (let c = 0; c < 4; c++) {
        expect(Math.abs(made[c] - expected[c])).toBeLessThanOrEqual(0.5);
      }
    }
    expect(moved).toBeGreaterThan(100);
  });

  it('reads floats unrounded', () => {
    const source = bytes(48, 32);
    const field = liquifyField(strokes, 48, 32);
    if (!field) throw new Error('No field.');
    const floats = Float32Array.from(source.data);
    const out = new Float32Array(floats.length);
    displacePixels({ ...source, data: floats }, field, out);
    expect(out.some((v) => !Number.isInteger(v))).toBe(true);
  });
});

describe("a distort filter's map", () => {
  it('reads the picture where distort does, and keeps the corners', () => {
    const source = bytes(40, 30);
    const planes: Planes = {
      width: 40,
      height: 30,
      data: Float32Array.from(source.data),
    };
    const settings = {
      method: 'twirl' as const,
      amount: 0,
      angle: 120,
      waves: 5,
      height: 5,
    };
    const made = distort(planes, settings).data;
    const map = distortMap(40, 30, settings, KEEP);
    const pixel = new Float32Array(4);
    let stays = 0;
    for (let p = 0; p < 40 * 30; p++) {
      if (kept(map[p * 2])) {
        stays++;
        expect([...made.subarray(p * 4, p * 4 + 4)]).toEqual([
          ...planes.data.subarray(p * 4, p * 4 + 4),
        ]);
        continue;
      }
      sampleInto(planes, map[p * 2], map[p * 2 + 1], pixel, 0);
      // The map holds floats (as the GPU reads it): a place within a
      // float's rounding of the filter's own.
      for (let c = 0; c < 4; c++) {
        expect(made[p * 4 + c]).toBeCloseTo(pixel[c], 3);
      }
    }
    // Twirl works inside the ellipse the edges touch: the corners stay.
    expect(stays).toBeGreaterThan(0);
  });
});
