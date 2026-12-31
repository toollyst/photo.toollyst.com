import type { Stroke } from '../../core/types';
import { finish, type Steps } from '../../selection/edging/plane';
import {
  type Bent,
  type BrushRules,
  copyOf,
  FieldBrush,
  untouched,
} from '../../warp/brush';
import {
  eased,
  fieldBounds,
  type LiquifyField,
  readCells,
} from '../../warp/field';
import type { FloatPixels, Pixels } from '../resample';
import { drawnSoFar, keepDrawn, strokeKeys } from './stroke-cache';

/*
 * Worker only. Liquify's strokes as a displacement field (`warp/brush.ts`).
 * The field the earlier strokes made is kept, so a new stroke moves only
 * itself on (`stroke-cache.ts`).
 */

export {
  fieldBounds,
  fieldSize,
  type LiquifyField,
  smoothField,
} from '../../warp/field';

export type LiquifyRules = BrushRules & {
  /** How much of what the strokes do is done, 0–100. */
  amount?: number;
};

/**
 * The field the strokes make on an image of `width` × `height` (any scale:
 * strokes are in 0–1 units, sizes in % of the shorter side), a dab at a
 * time. Null when no stroke moves anything.
 */
export function* liquifySteps(
  strokes: readonly Stroke[],
  width: number,
  height: number,
  { amount = 100, ...rules }: LiquifyRules = {},
): Steps<LiquifyField | null> {
  const none = untouched(width, height, rules);
  // The field the longest run of the strokes made, kept: a new stroke
  // moves it on, alone (`stroke-cache.ts`).
  const made = `${rules.sharp ? 'sharp ' : ''}${rules.pinned ? 'pinned ' : ''}`;
  const keys = strokeKeys(
    `liquify ${made}${none.width}x${none.height}`,
    strokes,
  );
  const start = drawnSoFar<Bent>(keys);
  const bent = start ? copyOf(start.value) : none;
  const done = start?.done ?? 0;
  const brush = new FieldBrush(bent, { width, height }, rules);
  for (const stroke of strokes.slice(done)) yield* brush.laying(stroke);
  if (strokes.length > done) {
    const kept = copyOf(bent);
    keepDrawn<Bent>(
      keys,
      start?.done ?? null,
      kept,
      (kept.dx.length + kept.dy.length + (kept.held?.length ?? 0)) * 4,
      () => {},
    );
  }
  const { held: _, ...field } = bent;
  if (field.touched[2] < 0 || amount <= 0) return null;
  return eased(field, amount / 100);
}

/** The same, in one go. */
export const liquifyField = (
  ...of: Parameters<typeof liquifySteps>
): LiquifyField | null => finish(liquifySteps(...of));

/**
 * How a `width` × `height` picture reads through a field: the pixels the
 * strokes may have moved (`left`–`right`, `top`–`bottom`, inclusive), and
 * where one of them reads the picture (pixels, centers at whole numbers,
 * held within it), or null where it doesn't move.
 */
function fieldReader(field: LiquifyField, width: number, height: number) {
  const kx = field.width / width;
  const ky = field.height / height;
  return {
    ...fieldBounds(field, width, height),
    at(x: number, y: number): [number, number] | null {
      const fx = (x + 0.5) * kx;
      const fy = (y + 0.5) * ky;
      const ddx = readCells(field.dx, field.width, field.height, fx, fy) / kx;
      const ddy = readCells(field.dy, field.width, field.height, fx, fy) / ky;
      if (Math.abs(ddx) < 1e-3 && Math.abs(ddy) < 1e-3) return null;
      return [
        Math.min(width - 1, Math.max(0, x + ddx)),
        Math.min(height - 1, Math.max(0, y + ddy)),
      ];
    },
  };
}

/**
 * Where each pixel of a `width` × `height` picture reads it through the
 * field, as `displacePixels` reads: x, y pairs row by row (pixels, centers
 * at whole numbers), `keep` as the x where a pixel stays as it is.
 */
export function fieldMap(
  field: LiquifyField,
  width: number,
  height: number,
  keep: number,
): Float32Array {
  const map = new Float32Array(width * height * 2);
  for (let i = 0; i < map.length; i += 2) map[i] = keep;
  const { left, top, right, bottom, at } = fieldReader(field, width, height);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const from = at(x, y);
      if (!from) continue;
      const o = (y * width + x) * 2;
      map[o] = from[0];
      map[o + 1] = from[1];
    }
  }
  return map;
}

/**
 * The picture read through a field, into `out` (same size): each pixel
 * shows the picture where the field says, read bilinearly, alpha weighted,
 * edges held. Pixels the strokes never reached are copied. Bytes, or
 * floats (0–255) where nothing is to be rounded.
 */
export function displacePixels(
  source: Pixels | FloatPixels,
  field: LiquifyField,
  out: Uint8ClampedArray | Float32Array,
) {
  const { data, width, height } = source;
  out.set(data);
  const { left, top, right, bottom, at } = fieldReader(field, width, height);
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const from = at(x, y);
      if (!from) continue;
      const [sx, sy] = from;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const u = sx - x0;
      const v = sy - y0;
      const corners = [
        [(y0 * width + x0) * 4, (1 - u) * (1 - v)],
        [(y0 * width + x1) * 4, u * (1 - v)],
        [(y1 * width + x0) * 4, (1 - u) * v],
        [(y1 * width + x1) * 4, u * v],
      ];
      let r0 = 0;
      let g0 = 0;
      let b0 = 0;
      let a0 = 0;
      for (const [i, w] of corners) {
        const a = data[i + 3] * w;
        r0 += data[i] * a;
        g0 += data[i + 1] * a;
        b0 += data[i + 2] * a;
        a0 += a;
      }
      const o = (y * width + x) * 4;
      if (a0 > 0) {
        out[o] = r0 / a0;
        out[o + 1] = g0 / a0;
        out[o + 2] = b0 / a0;
      }
      out[o + 3] = a0;
    }
  }
}
