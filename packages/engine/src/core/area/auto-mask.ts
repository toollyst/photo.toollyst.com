import { labOf } from '../color/color-space';
import type { Pixels } from '../color/palette';

/*
 * Lightroom's Auto Mask, Photoshop's Background Eraser and Color
 * Replacement tool: a stroke that reaches only what is like the color
 * under the brush as it passes (or where it began), so it stops at edges.
 * Pure: pixels and the stroke's line in, how much of each pixel it keeps
 * out.
 */

/** The tolerance a stroke takes when it asks for no other (ΔE). */
export const AUTO_MASK_TOLERANCE = 25;

/** A box of whole pixels. */
export type PixelBox = { x: number; y: number; width: number; height: number };

/** A color (Lab and alpha 0–100) from a 3 × 3 patch round a pixel, kept inside the picture. */
function patchColor({ width, height, data }: Pixels, cx: number, cy: number) {
  const sum = [0, 0, 0, 0];
  let n = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.min(width - 1, Math.max(0, Math.round(cx) + dx));
      const y = Math.min(height - 1, Math.max(0, Math.round(cy) + dy));
      const i = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) sum[c] += data[i + c];
      n++;
    }
  }
  const [L, a, b] = labOf(sum[0] / n, sum[1] / n, sum[2] / n);
  return [L, a, b, (sum[3] / n / 255) * 100];
}

/** Where the brush's middle was, every `step` pixels along the line and at its end (x, y pairs). */
function along(points: readonly number[], step: number): number[] {
  const out = [points[0], points[1]];
  let left = step;
  for (let i = 2; i + 1 < points.length; i += 2) {
    const [x0, y0, x1, y1] = [
      points[i - 2],
      points[i - 1],
      points[i],
      points[i + 1],
    ];
    const length = Math.hypot(x1 - x0, y1 - y0);
    let at = left;
    while (at <= length) {
      out.push(x0 + ((x1 - x0) * at) / length, y0 + ((y1 - y0) * at) / length);
      at += step;
    }
    left = at - length;
  }
  // And where it ends.
  const n = points.length - (points.length % 2);
  if (n > 2) out.push(points[n - 2], points[n - 1]);
  return out;
}

/** The colors of a box of a picture, each read once it is asked for, and how much of one is like another. */
class Colors {
  private readonly lab: Float32Array;
  private readonly known: Uint8Array;
  private readonly full: number;
  private readonly sure: number;

  constructor(
    private readonly picture: Pixels,
    private readonly box: PixelBox,
    tolerance: number,
  ) {
    const count = box.width * box.height;
    this.lab = new Float32Array(count * 4);
    this.known = new Uint8Array(count);
    this.full = Math.max(1, tolerance);
    this.sure = this.full / 2;
  }

  /** How much of pixel `k` of the box is like `color`, 0–1. */
  like(k: number, color: readonly number[]): number {
    const { lab, known, picture, box, full, sure } = this;
    const at = k * 4;
    if (!known[k]) {
      known[k] = 1;
      const x = k % box.width;
      const y = (k - x) / box.width;
      const i = ((box.y + y) * picture.width + box.x + x) * 4;
      const { data } = picture;
      const [L, a, b] = labOf(data[i], data[i + 1], data[i + 2]);
      lab[at] = L;
      lab[at + 1] = a;
      lab[at + 2] = b;
      lab[at + 3] = (data[i + 3] / 255) * 100;
    }
    const d = Math.hypot(
      lab[at] - color[0],
      lab[at + 1] - color[1],
      lab[at + 2] - color[2],
      lab[at + 3] - color[3],
    );
    if (d <= sure) return 1;
    if (d >= full) return 0;
    const t = (d - sure) / (full - sure);
    return 1 - t * t * (3 - 2 * t);
  }

  /** Raises `weights` to what is like the color under the brush's middle, `reach` round it; the part of the box that is. */
  under(
    weights: Float32Array,
    cx: number,
    cy: number,
    reach: number,
  ): PixelBox {
    const { box, picture } = this;
    const { width: w, height: h } = box;
    const color = patchColor(picture, cx, cy);
    const x0 = Math.max(0, Math.floor(cx - reach - box.x));
    const x1 = Math.min(w - 1, Math.ceil(cx + reach - box.x));
    const y0 = Math.max(0, Math.floor(cy - reach - box.y));
    const y1 = Math.min(h - 1, Math.ceil(cy + reach - box.y));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + box.x + 0.5 - cx;
        const dy = y + box.y + 0.5 - cy;
        if (dx * dx + dy * dy > reach * reach) continue;
        const k = y * w + x;
        if (weights[k] < 1) {
          weights[k] = Math.max(weights[k], this.like(k, color));
        }
      }
    }
    return {
      x: x0,
      y: y0,
      width: Math.max(0, x1 - x0 + 1),
      height: Math.max(0, y1 - y0 + 1),
    };
  }
}

/** Pixels from one place the brush's middle is looked at to the next. */
const stepOf = (radius: number) => Math.max(1, Math.max(1, radius) / 2);

/**
 * How much of each pixel of `box` (row by row) a stroke along `points`
 * (pixels, x, y pairs) of brush `radius` keeps on `picture`: 1 where the
 * color is within half the `tolerance` (ΔE, Lab, alpha counted too) of the
 * color under the brush's middle near it, none past the tolerance, eased
 * between. `once`: every pixel against where the stroke began.
 * `contiguous`: only what joins the brush's path through kept pixels
 * (Photoshop's Limits: Contiguous), not a like color past an edge.
 */
export function autoMaskWeights(
  picture: Pixels,
  box: PixelBox,
  points: readonly number[],
  radius: number,
  tolerance = AUTO_MASK_TOLERANCE,
  once = false,
  contiguous = false,
): Float32Array {
  const { width: w, height: h } = box;
  const weights = new Float32Array(Math.max(0, w) * Math.max(0, h));
  if (w <= 0 || h <= 0 || points.length < 2) return weights;
  const colors = new Colors(picture, box, tolerance);
  if (once) {
    const color = patchColor(picture, points[0], points[1]);
    for (let k = 0; k < w * h; k++) weights[k] = colors.like(k, color);
  } else {
    const middles = along(points, stepOf(radius));
    for (let m = 0; m + 1 < middles.length; m += 2) {
      colors.under(weights, middles[m], middles[m + 1], Math.max(1, radius));
    }
  }
  return contiguous ? joined(weights, box, along(points, 1)) : weights;
}

/** The box round two, either of which may be none. */
const round = (a: PixelBox | null, b: PixelBox | null): PixelBox | null => {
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

export type LikeWay = {
  tolerance: number;
  once?: boolean;
  contiguous?: boolean;
};

/**
 * The same weights of a stroke while it is drawn, the brush's middle looked
 * at only where it came since: `box` is the part of the picture that is
 * seen. Where only what joins the path is wanted all of it is looked at
 * again, for a way round may open far back.
 */
export class LikeTrail {
  /** As the stroke is now. */
  private readonly weights: Float32Array;
  /** The same but for the stroke's end, which the next point moves on. */
  private readonly firm: Float32Array;
  private readonly colors: Colors;
  /** Numbers of `along` that are in `firm`. */
  private laid = 0;
  /** Where the end is. */
  private end: PixelBox | null = null;
  private first: number[] | null = null;
  /** All it reached so far, and how much of that the path joins, where only that is wanted. */
  private reached: PixelBox | null = null;
  private joins: Float32Array | null = null;

  constructor(
    private readonly picture: Pixels,
    private readonly box: PixelBox,
    private readonly radius: number,
    private readonly way: LikeWay,
  ) {
    const count = box.width * box.height;
    this.weights = new Float32Array(count);
    this.firm = this.weights;
    if (!way.once) this.firm = new Float32Array(count);
    this.colors = new Colors(picture, box, way.tolerance);
  }

  /** The stroke with more points to it (all of them so far), and where its paint is: the part of the box that is another now. */
  next(points: readonly number[], painted: PixelBox | null): PixelBox | null {
    const { way, box } = this;
    if (points.length < 2) return null;
    let changed: PixelBox | null = null;
    if (way.once) {
      this.first ??= patchColor(this.picture, points[0], points[1]);
      if (painted) this.fill(painted, this.first);
    } else changed = this.follow(points);
    if (!way.contiguous) return changed;
    const reached = round(this.reached, round(changed, painted));
    this.reached = reached;
    if (!reached) return null;
    // On a copy: what the path doesn't join yet, the next point may.
    const { x, y, width, height } = reached;
    const part = new Float32Array(width * height);
    for (let j = 0; j < height; j++) {
      const row = (y + j) * box.width + x;
      part.set(this.weights.subarray(row, row + width), j * width);
    }
    this.joins = joined(
      part,
      { x: box.x + x, y: box.y + y, width, height },
      along(points, 1),
    );
    return reached;
  }

  /** What is like the first color, in a part of the box. */
  private fill({ x, y, width, height }: PixelBox, color: number[]) {
    const { weights, colors, box } = this;
    for (let j = y; j < y + height; j++) {
      const row = j * box.width;
      for (let i = x; i < x + width; i++) {
        weights[row + i] = colors.like(row + i, color);
      }
    }
  }

  private follow(points: readonly number[]): PixelBox | null {
    const { firm, weights, colors, box } = this;
    const reach = Math.max(1, this.radius);
    const middles = along(points, stepOf(this.radius));
    // The last is where the stroke ends so far.
    const settled = middles.length > 2 ? middles.length - 2 : 2;
    let changed = this.end;
    if (this.end) {
      const { x, y, width, height } = this.end;
      for (let j = y; j < y + height; j++) {
        const row = j * box.width + x;
        weights.set(firm.subarray(row, row + width), row);
      }
    }
    for (let m = this.laid; m < settled; m += 2) {
      colors.under(firm, middles[m], middles[m + 1], reach);
      const on = colors.under(weights, middles[m], middles[m + 1], reach);
      changed = round(changed, on);
    }
    this.laid = settled;
    this.end = null;
    if (middles.length > settled) {
      this.end = colors.under(
        weights,
        middles[settled],
        middles[settled + 1],
        reach,
      );
      changed = round(changed, this.end);
    }
    return changed;
  }

  /** How much of a pixel of the box is kept. */
  at(x: number, y: number): number {
    const { joins, reached } = this;
    if (!joins || !reached) return this.weights[y * this.box.width + x];
    const [i, j] = [x - reached.x, y - reached.y];
    if (i < 0 || j < 0 || i >= reached.width || j >= reached.height) return 0;
    return joins[j * reached.width + i];
  }
}

/** `weights` kept only where they join (4 ways) a kept pixel under the path (x, y pairs). */
function joined(weights: Float32Array, box: PixelBox, path: readonly number[]) {
  const { width: w, height: h } = box;
  const reached = new Uint8Array(w * h);
  const queue: number[] = [];
  const reach = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = y * w + x;
    if (reached[k] || weights[k] <= 0) return;
    reached[k] = 1;
    queue.push(k);
  };
  for (let m = 0; m + 1 < path.length; m += 2) {
    reach(Math.floor(path[m] - box.x), Math.floor(path[m + 1] - box.y));
  }
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % w;
    const y = (queue[q] - x) / w;
    reach(x - 1, y);
    reach(x + 1, y);
    reach(x, y - 1);
    reach(x, y + 1);
  }
  for (let k = 0; k < w * h; k++) if (!reached[k]) weights[k] = 0;
  return weights;
}
