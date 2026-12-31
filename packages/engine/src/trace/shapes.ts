import type { PathData } from '../core/path/vector-path';
import type { Shares } from './colors';
import { areaOf, contours } from './contour';
import { fitLoop } from './fit';

/*
 * A picture's flat colors as shapes, each color outlined by itself and
 * drawn over the ones before it: a color goes on a little way under those
 * over it, or all the way under one it goes right round, so nothing shows
 * between two that touch. Pure.
 */

export type TracedShape = { color: string; path: PathData };

export type ShapeOptions = {
  /** How far off the picture's edges a curve may lie, in pixels. */
  tolerance: number;
  /** Specks of fewer pixels than this are what is round them. */
  speck: number;
};

/** How far a color goes on under another, in pixels. */
const UNDER = 3;

/** A list of pixels, as long as it has to be. */
class Pixels {
  at = new Int32Array(4096);
  count = 0;
  put(i: number) {
    if (this.count === this.at.length) {
      const more = new Int32Array(this.at.length * 2);
      more.set(this.at);
      this.at = more;
    }
    this.at[this.count++] = i;
  }
}

/** Specks given to the color most of what is round them has. */
export function withoutSpecks(
  { colors, ...shares }: Shares,
  width: number,
  height: number,
  least: number,
): Shares {
  const label = shares.label.slice();
  const other = shares.other.slice();
  const share = shares.share.slice();
  const made = { ...shares, colors, label, other, share };
  if (least <= 1) return made;
  const n = width * height;
  const seen = new Uint8Array(n);
  const part = new Pixels();
  /** How often each color, and nothing (first), is beside the part. */
  const round = new Int32Array(colors.length + 1);
  const was = shares.label;
  for (let start = 0; start < n; start++) {
    if (seen[start]) continue;
    const own = was[start];
    part.count = 0;
    round.fill(0);
    seen[start] = 1;
    part.put(start);
    const visit = (j: number) => {
      if (was[j] !== own) round[was[j] + 1]++;
      else if (!seen[j]) {
        seen[j] = 1;
        part.put(j);
      }
    };
    for (let at = 0; at < part.count; at++) {
      const i = part.at[at];
      const x = i % width;
      if (x) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (i >= width) visit(i - width);
      if (i < n - width) visit(i + width);
    }
    if (part.count >= least) continue;
    let to = -1;
    for (let k = 0; k < round.length; k++) {
      if (round[k] && (to < 0 || round[k] > round[to])) to = k;
    }
    if (to < 0) continue;
    for (let at = 0; at < part.count; at++) {
      const i = part.at[at];
      label[i] = to - 1;
      other[i] = -1;
      share[i] = 0;
    }
    // Its faint edge is of it too.
    for (let at = 0; at < part.count; at++) {
      const i = part.at[at];
      const x = i % width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dy * width + dx;
          if (x + dx < 0 || x + dx >= width || j < 0 || j >= n) continue;
          if (other[j] === own) {
            other[j] = -1;
            share[j] = 0;
          }
        }
      }
    }
  }
  return made;
}

const hex = (color: readonly number[]) =>
  `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

/** Where a color is, first and last column and row. */
type Extent = { left: number; top: number; right: number; bottom: number };

function extentsOf(label: Int16Array, width: number, colors: number) {
  const out = Array.from(
    { length: colors },
    (): Extent => ({ left: width, top: Infinity, right: -1, bottom: -1 }),
  );
  for (let i = 0; i < label.length; i++) {
    const own = label[i];
    if (own < 0) continue;
    const extent = out[own];
    const x = i % width;
    const y = (i - x) / width;
    if (x < extent.left) extent.left = x;
    if (x > extent.right) extent.right = x;
    if (y < extent.top) extent.top = y;
    if (y > extent.bottom) extent.bottom = y;
  }
  return out;
}

/** Not on, nor under: a color doesn't go there. */
const OUT = 255;

/** The shapes of the colors, the lowest first. */
export function shapesOf(
  shares: Shares,
  width: number,
  height: number,
  { tolerance, speck }: ShapeOptions,
): TracedShape[] {
  const { colors, label, other, share, rough } = withoutSpecks(
    shares,
    width,
    height,
    speck,
  );
  const n = width * height;
  const extents = extentsOf(label, width, colors.length);
  /** For the color at hand: how far each pixel over it is from it. */
  const away = new Uint8Array(n);
  /** The last color a pixel over it was looked at for. */
  const seen = new Int16Array(n).fill(-1);
  const line = new Pixels();
  const shapes: TracedShape[] = [];
  for (let k = 0; k < colors.length; k++) {
    const extent = extents[k];
    if (extent.right < 0) continue;
    away.fill(OUT);
    const edge = new Pixels();
    for (let y = extent.top; y <= extent.bottom; y++) {
      for (
        let i = y * width + extent.left;
        i <= y * width + extent.right;
        i++
      ) {
        if (label[i] === k) away[i] = 0;
      }
    }
    /** What is over it from a pixel on: goes on under it whole when nothing under it is beside that. */
    const over = (start: number) => {
      line.count = 0;
      seen[start] = k;
      line.put(start);
      let isWhole = true;
      const visit = (j: number) => {
        if (label[j] < k) isWhole = false;
        else if (label[j] > k && seen[j] !== k) {
          seen[j] = k;
          line.put(j);
        }
      };
      for (let at = 0; at < line.count; at++) {
        const i = line.at[at];
        const x = i % width;
        if (x) visit(i - 1);
        if (x < width - 1) visit(i + 1);
        if (i >= width) visit(i - width);
        if (i < n - width) visit(i + width);
      }
      if (!isWhole) return;
      for (let at = 0; at < line.count; at++) {
        const i = line.at[at];
        away[i] = 0;
        const x = i % width;
        extent.left = Math.min(extent.left, x);
        extent.right = Math.max(extent.right, x);
        const y = (i - x) / width;
        extent.top = Math.min(extent.top, y);
        extent.bottom = Math.max(extent.bottom, y);
      }
    };
    const beside = (i: number, visit: (j: number) => void) => {
      const x = i % width;
      if (x) visit(i - 1);
      if (x < width - 1) visit(i + 1);
      if (i >= width) visit(i - width);
      if (i < n - width) visit(i + width);
    };
    const { left, top, right, bottom } = { ...extent };
    const look = (j: number) => {
      if (label[j] > k && seen[j] !== k) over(j);
    };
    for (let y = top; y <= bottom; y++) {
      for (let i = y * width + left; i <= y * width + right; i++) {
        if (label[i] === k) beside(i, look);
      }
    }
    // Else a little way under it: out from its edge, a pixel at a time.
    let far = 1;
    const spread = (j: number) => {
      if (away[j] === OUT && label[j] > k) {
        away[j] = far;
        edge.put(j);
      }
    };
    for (let y = top; y <= bottom; y++) {
      for (let i = y * width + left; i <= y * width + right; i++) {
        if (label[i] === k) beside(i, spread);
      }
    }
    let from = 0;
    for (far = 2; far <= UNDER; far++) {
      const upTo = edge.count;
      for (; from < upTo; from++) beside(edge.at[from], spread);
    }

    // How much of each pixel is in it, over as much of the picture as it
    // may reach.
    const x0 = Math.max(0, extent.left - UNDER - 2);
    const x1 = Math.min(width - 1, extent.right + UNDER + 2);
    const y0 = Math.max(0, extent.top - UNDER - 2);
    const y1 = Math.min(height - 1, extent.bottom + UNDER + 2);
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const field = new Float32Array(w * h);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * width + x;
        const off = away[i];
        const b = other[i];
        if (off === OUT && b < k) continue;
        const isIn = label[i] >= k;
        let inside = isIn && off !== OUT ? 1 : 0;
        // Under both of an edge's, or under neither, it is whole there; else
        // as much as is on it or over it.
        if (b !== -1 && isIn !== b >= k) {
          const isNear =
            off !== OUT ||
            (x > 0 && away[i - 1] < UNDER) ||
            (x < width - 1 && away[i + 1] < UNDER) ||
            (y > 0 && away[i - width] < UNDER) ||
            (y < height - 1 && away[i + width] < UNDER);
          inside = isNear ? (isIn ? 1 - share[i] : share[i]) : 0;
        }
        if (off !== OUT && off > 0) inside *= 1 - off / (UNDER + 1);
        field[(y - y0) * w + x - x0] = inside;
      }
    }
    const path: PathData = [];
    for (const loop of contours(field, w, h)) {
      if (Math.abs(areaOf(loop)) < Math.max(0.5, Math.min(speck, 4) / 2)) {
        continue;
      }
      for (let at = 0; at < loop.length; at += 2) {
        loop[at] += x0;
        loop[at + 1] += y0;
      }
      const fitted = fitLoop(loop, { tolerance, rough });
      if (fitted) path.push(fitted);
    }
    if (path.length) shapes.push({ color: hex(colors[k]), path });
  }
  return shapes;
}
