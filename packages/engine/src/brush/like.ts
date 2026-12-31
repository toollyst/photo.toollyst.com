import { LikeTrail } from '../core/area/auto-mask';
import type { Stroke } from '../core/types';
import type { Live, LiveStroke } from './live';
import type { Box, Painted } from './paint';

/*
 * A stroke that reaches only what is like the color under the brush
 * (`Stroke.autoMask`), painted while the hand draws it: the paint any
 * brush lays, kept only as much as `core/area/auto-mask.ts` says of each
 * pixel, which a point further on may still raise. Pure.
 */

/** The box round two, either of which may be none. */
const round = (a: Box | null, b: Box | null): Box | null => {
  if (!a || !b) return a ?? b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
};

/** How far from its middle a brush's paint may be, in pixels of a picture so many on its shorter side. */
export const likeReach = ({ size, brush }: Stroke, short: number) =>
  (((size / 100) * short) / 2) * (1 + (brush?.scatter ?? 0) / 100) + 2;

export class LikeLive implements Live {
  /** All it painted so far, as if it reached everything. */
  private readonly paint: Float32Array;
  /** Where any of it is, from the corner of what is seen. */
  private painted: Box | null = null;
  private trail: LikeTrail | null = null;

  constructor(
    private readonly live: LiveStroke,
    private readonly width: number,
    private readonly height: number,
    /** The part of the picture that is seen, and what is under the paint there, straight bytes. */
    private readonly within: Box,
    private readonly under: Uint8ClampedArray,
  ) {
    this.paint = new Float32Array(within.width * within.height * 4);
  }

  next(stroke: Stroke): Painted | null {
    const { within, paint, width, height } = this;
    const own = { x: 0, y: 0, width: within.width, height: within.height };
    this.trail ??= new LikeTrail(
      { width: within.width, height: within.height, data: this.under },
      own,
      likeReach(stroke, Math.min(width, height)),
      {
        tolerance: stroke.autoMask ?? 0,
        once: stroke.sampleOnce,
        contiguous: stroke.contiguous,
      },
    );
    const piece = this.live.next(stroke);
    const laid = piece && this.keep(piece);
    this.painted = round(this.painted, laid);
    const points = stroke.points.map((n, i) =>
      i % 2 ? n * height - within.y : n * width - within.x,
    );
    const changed = round(laid, this.trail.next(points, laid));
    const { painted } = this;
    if (!changed || !painted) return null;
    // Only where there is paint.
    const x = Math.max(changed.x, painted.x);
    const y = Math.max(changed.y, painted.y);
    const right = Math.min(
      changed.x + changed.width,
      painted.x + painted.width,
    );
    const bottom = Math.min(
      changed.y + changed.height,
      painted.y + painted.height,
    );
    if (right <= x || bottom <= y) return null;
    const out = {
      x: x + within.x,
      y: y + within.y,
      width: right - x,
      height: bottom - y,
      data: new Float32Array((right - x) * (bottom - y) * 4),
    };
    for (let j = y, o = 0; j < bottom; j++) {
      for (let i = x; i < right; i++, o += 4) {
        const kept = this.trail.at(i, j);
        if (kept <= 0) continue;
        const k = j * own.width + i;
        for (let c = 0; c < 4; c++) out.data[o + c] = paint[k * 4 + c] * kept;
      }
    }
    return out;
  }

  /** Puts a piece of paint in its place; where that is, from the corner of what is seen. */
  private keep({ x, y, width, height, data }: Painted): Box | null {
    const { within, paint } = this;
    const left = Math.max(0, x - within.x);
    const top = Math.max(0, y - within.y);
    const right = Math.min(within.width, x - within.x + width);
    const bottom = Math.min(within.height, y - within.y + height);
    if (right <= left || bottom <= top) return null;
    for (let j = top; j < bottom; j++) {
      const from = ((j + within.y - y) * width + left + within.x - x) * 4;
      paint.set(
        data.subarray(from, from + (right - left) * 4),
        (j * within.width + left) * 4,
      );
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }
}
