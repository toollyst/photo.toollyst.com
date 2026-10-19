/*
 * Photoshop's Stylize, Noise and Other filters that work on each pixel's
 * neighbours: emboss, find edges, solarize, oil paint (Kuwahara), high
 * pass, median, dust & scratches, minimum and maximum. Pure, on RGBA bytes
 * (`width` × `height`), returning new bytes; alpha is kept.
 */

import { boxBlur, boxMean } from '../core/box-blur';

type Picture = { data: Uint8ClampedArray; width: number; height: number };

const luma = (d: Uint8ClampedArray, i: number) =>
  0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** The byte index of (x, y), edges held. */
const indexAt = (p: Picture, x: number, y: number) =>
  (Math.min(p.height - 1, Math.max(0, y)) * p.width +
    Math.min(p.width - 1, Math.max(0, x))) *
  4;

/**
 * Raised like stamped metal: gray, lit from `angle` degrees, the edges'
 * relief `height` pixels deep and `amount` (0–500 %) strong.
 */
export function emboss(
  p: Picture,
  angle: number,
  height: number,
  amount: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
  const rad = (angle * Math.PI) / 180;
  const dx = Math.cos(rad) * Math.max(1, height);
  const dy = -Math.sin(rad) * Math.max(1, height);
  const k = amount / 100;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const toward = indexAt(p, Math.round(x + dx), Math.round(y + dy));
      const away = indexAt(p, Math.round(x - dx), Math.round(y - dy));
      const v = 128 + (luma(p.data, toward) - luma(p.data, away)) * k;
      const o = (y * p.width + x) * 4;
      out[o] = v;
      out[o + 1] = v;
      out[o + 2] = v;
      out[o + 3] = p.data[o + 3];
    }
  }
  return out;
}

/** Edges drawn dark on white, each channel's own (Sobel). */
export function findEdges(p: Picture): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
  const d = p.data;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const o = (y * p.width + x) * 4;
      const n = (sx: number, sy: number) => indexAt(p, x + sx, y + sy);
      for (let c = 0; c < 3; c++) {
        const gx =
          d[n(1, -1) + c] +
          2 * d[n(1, 0) + c] +
          d[n(1, 1) + c] -
          d[n(-1, -1) + c] -
          2 * d[n(-1, 0) + c] -
          d[n(-1, 1) + c];
        const gy =
          d[n(-1, 1) + c] +
          2 * d[n(0, 1) + c] +
          d[n(1, 1) + c] -
          d[n(-1, -1) + c] -
          2 * d[n(0, -1) + c] -
          d[n(1, -1) + c];
        out[o + c] = 255 - Math.hypot(gx, gy) / 2;
      }
      out[o + 3] = d[o + 3];
    }
  }
  return out;
}

/** The bright half turned negative, as a print briefly exposed to light. */
export function solarize(p: Picture): Uint8ClampedArray {
  const out = Uint8ClampedArray.from(p.data);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      if (out[i + c] > 127) out[i + c] = 255 - out[i + c];
    }
  }
  return out;
}

/**
 * Painted in strokes `radius` pixels wide (the Kuwahara filter): each
 * pixel takes the mean of whichever of the four boxes it corners has the
 * least variance, so flat parts flatten and edges stay sharp.
 */
export function oilPaint(p: Picture, radius: number): Uint8ClampedArray {
  const { width, height } = p;
  const r = Math.max(1, Math.round(radius));
  const count = width * height;
  // Box means of each channel and of brightness squared, (2r+1)/2 boxes
  // offset to each quadrant: a box of half size r/2 centered r/2 away.
  const half = Math.max(1, Math.round(r / 2));
  const means = new Float32Array(count * 4);
  const squares = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    means.set(
      [
        p.data[i * 4],
        p.data[i * 4 + 1],
        p.data[i * 4 + 2],
        luma(p.data, i * 4),
      ],
      i * 4,
    );
    const l = luma(p.data, i * 4);
    squares[i] = l * l;
  }
  boxMean(means, width, height, half, 4);
  boxMean(squares, width, height, half, 1);
  const out = new Uint8ClampedArray(p.data.length);
  const corners = [
    [-half, -half],
    [half, -half],
    [-half, half],
    [half, half],
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let best = 0;
      let least = Number.POSITIVE_INFINITY;
      for (const [ox, oy] of corners) {
        const qx = Math.min(width - 1, Math.max(0, x + ox));
        const qy = Math.min(height - 1, Math.max(0, y + oy));
        const q = qy * width + qx;
        const mean = means[q * 4 + 3];
        const variance = squares[q] - mean * mean;
        if (variance < least) {
          least = variance;
          best = q;
        }
      }
      const o = (y * width + x) * 4;
      out[o] = means[best * 4];
      out[o + 1] = means[best * 4 + 1];
      out[o + 2] = means[best * 4 + 2];
      out[o + 3] = p.data[o + 3];
    }
  }
  return out;
}

/** Only the detail finer than `radius` pixels, on mid gray. */
export function highPass(p: Picture, radius: number): Uint8ClampedArray {
  const blurred = new Float32Array(p.data);
  boxBlur(blurred, p.width, p.height, Math.max(0.3, radius), 4);
  const out = new Uint8ClampedArray(p.data.length);
  for (let i = 0; i < out.length; i += 4) {
    for (let c = 0; c < 3; c++)
      out[i + c] = 128 + p.data[i + c] - blurred[i + c];
    out[i + 3] = p.data[i + 3];
  }
  return out;
}

/**
 * Each channel's rank in the square `radius` round each pixel: `0.5` the
 * median, `0` the minimum, `1` the maximum. A running histogram per row.
 */
export function rankFilter(
  p: Picture,
  radius: number,
  rank: number,
): Uint8ClampedArray {
  const { width, height } = p;
  const r = Math.max(1, Math.round(radius));
  const out = new Uint8ClampedArray(p.data.length);
  const side = 2 * r + 1;
  const target = Math.min(side * side - 1, Math.floor(rank * side * side));
  const histogram = new Uint32Array(256);
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < height; y++) {
      histogram.fill(0);
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          histogram[p.data[indexAt(p, dx, y + dy) + c]]++;
        }
      }
      for (let x = 0; x < width; x++) {
        let seen = 0;
        let v = 0;
        while (v < 255 && seen + histogram[v] <= target) seen += histogram[v++];
        out[(y * width + x) * 4 + c] = v;
        if (x + 1 < width) {
          for (let dy = -r; dy <= r; dy++) {
            histogram[p.data[indexAt(p, x - r, y + dy) + c]]--;
            histogram[p.data[indexAt(p, x + r + 1, y + dy) + c]]++;
          }
        }
      }
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = p.data[i];
  return out;
}

/**
 * Specks and scratches cleared: where a pixel differs from its
 * neighbourhood's median by more than `threshold` (0–255), it takes the
 * median; elsewhere it stays.
 */
export function dustAndScratches(
  p: Picture,
  radius: number,
  threshold: number,
): Uint8ClampedArray {
  const median = rankFilter(p, radius, 0.5);
  const out = Uint8ClampedArray.from(p.data);
  for (let i = 0; i < out.length; i += 4) {
    const differs =
      Math.abs(p.data[i] - median[i]) +
        Math.abs(p.data[i + 1] - median[i + 1]) +
        Math.abs(p.data[i + 2] - median[i + 2]) >
      threshold * 3;
    if (differs) {
      out[i] = median[i];
      out[i + 1] = median[i + 1];
      out[i + 2] = median[i + 2];
    }
  }
  return out;
}
