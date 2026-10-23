import { fitHomography } from '../stack/homography';
import type { Pixels } from '../stack/panorama';

/*
 * Photoshop's Perspective Crop: a four-cornered part of the picture (a sign
 * shot from the side, a page on a table) made a straight rectangle. Each
 * output pixel is read back through the homography from the rectangle to
 * the corners, averaged over a few samples where the part shrinks. Pure.
 */

export type Quad = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

type Edge = { x1: number; y1: number; x2: number; y2: number };

/** The corners (top left, top right, bottom right, bottom left) of a top and a bottom edge (0–1) on a `width` × `height` picture, in pixels. */
export function quadOf(
  top: Edge,
  bottom: Edge,
  width: number,
  height: number,
): Quad {
  return [
    [top.x1 * width, top.y1 * height],
    [top.x2 * width, top.y2 * height],
    [bottom.x2 * width, bottom.y2 * height],
    [bottom.x1 * width, bottom.y1 * height],
  ];
}

/** The size the corners (top left, top right, bottom right, bottom left) straighten to: their edges' average lengths. */
export function straightSize(quad: Quad): { width: number; height: number } {
  const length = (a: [number, number], b: [number, number]) =>
    Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, Math.round((length(tl, tr) + length(bl, br)) / 2)),
    height: Math.max(1, Math.round((length(tl, bl) + length(tr, br)) / 2)),
  };
}

/**
 * The size a Perspective Crop makes: the corners' own (`straightSize`),
 * or with a set `ratio` (width / height) that shape keeping their area.
 */
export function straightenedSize(
  quad: Quad,
  ratio: number,
): { width: number; height: number } {
  const natural = straightSize(quad);
  if (!ratio) return natural;
  const area = natural.width * natural.height;
  return {
    width: Math.max(1, Math.round(Math.sqrt(area * ratio))),
    height: Math.max(1, Math.round(Math.sqrt(area / ratio))),
  };
}

/**
 * How a `width` × `height` straightened picture reads `quad`: the
 * homography from its pixels to the picture's (null when the corners make
 * no shape) and the samples a side each pixel averages, more where many
 * of the picture's pixels fall in one.
 */
export function straightening(quad: Quad, width: number, height: number) {
  const corners: [number, number][] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  const h = fitHomography(
    corners.map(([ax, ay], k) => ({
      ax,
      ay,
      bx: quad[k][0],
      by: quad[k][1],
    })),
  );
  const natural = straightSize(quad);
  const along = Math.max(natural.width / width, natural.height / height);
  return { h, samples: Math.max(1, Math.min(4, Math.ceil(along))) };
}

/**
 * The part of `source` inside `quad` (pixels), straightened to `width` ×
 * `height`. Bytes, or floats (0–255) where nothing is to be rounded.
 */
export function perspectiveCrop<
  T extends Pixels | { data: Float32Array; width: number; height: number },
>(source: T, quad: Quad, width: number, height: number): T | null {
  const { h, samples: n } = straightening(quad, width, height);
  if (!h) return null;
  const out =
    source.data instanceof Float32Array
      ? new Float32Array(width * height * 4)
      : new Uint8ClampedArray(width * height * 4);
  const { data, width: sw, height: sh } = source;
  const sum = new Float64Array(4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      sum.fill(0);
      let count = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const u = x + (i + 0.5) / n;
          const v = y + (j + 0.5) / n;
          const w = h[6] * u + h[7] * v + h[8];
          const px = (h[0] * u + h[1] * v + h[2]) / w - 0.5;
          const py = (h[3] * u + h[4] * v + h[5]) / w - 0.5;
          if (px < -0.5 || py < -0.5 || px > sw - 0.5 || py > sh - 0.5)
            continue;
          const x0 = Math.max(0, Math.min(sw - 1, Math.floor(px)));
          const y0 = Math.max(0, Math.min(sh - 1, Math.floor(py)));
          const x1 = Math.min(sw - 1, x0 + 1);
          const y1 = Math.min(sh - 1, y0 + 1);
          const tx = Math.max(0, Math.min(1, px - x0));
          const ty = Math.max(0, Math.min(1, py - y0));
          for (let c = 0; c < 4; c++) {
            const a = data[(y0 * sw + x0) * 4 + c];
            const b = data[(y0 * sw + x1) * 4 + c];
            const d = data[(y1 * sw + x0) * 4 + c];
            const e = data[(y1 * sw + x1) * 4 + c];
            const top = a + (b - a) * tx;
            sum[c] += top + (d + (e - d) * tx - top) * ty;
          }
          count++;
        }
      }
      if (!count) continue;
      const at = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) out[at + c] = sum[c] / count;
    }
  }
  return { data: out, width, height } as T;
}
