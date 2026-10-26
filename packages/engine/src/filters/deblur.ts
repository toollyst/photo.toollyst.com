/*
 * Photoshop's Smart Sharpen › Remove: Lens Blur and Motion Blur. The
 * picture's brightness is deconvolved by that blur's own shape (a disc, or
 * a line at an angle) with Richardson–Lucy's iteration — each round
 * scales the estimate by how far its blur falls short of the picture,
 * blurred back the same way (both shapes are symmetric) — so an edge
 * softened that way comes back narrower than an unsharp mask makes it.
 * Plain arithmetic on one float a pixel.
 */

export type BlurShape =
  | { kind: 'lens'; radius: number }
  | { kind: 'motion'; length: number; angle: number };

/** A disc of whole `r` pixels, row by row from −r: each row's half width, and how many pixels it holds. */
export function discSpans(r: number): { spans: Int32Array; count: number } {
  const spans = new Int32Array(2 * r + 1);
  let count = 0;
  for (let dy = -r; dy <= r; dy++) {
    const span = Math.floor(Math.sqrt(r * r - dy * dy) + 0.5);
    spans[dy + r] = span;
    count += span * 2 + 1;
  }
  return { spans, count };
}

/** A disc's whole radius in pixels. */
export const discRadius = (radius: number) => Math.max(1, Math.round(radius));

/** `plane` blurred by a disc of `radius` pixels: rows of a circle, by running sums. */
function discBlur(
  plane: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const r = discRadius(radius);
  // Each row's running sum, edges clamped by padding with the end values.
  const pad = r;
  const stride = width + 2 * pad + 1;
  const sums = new Float64Array(height * stride);
  for (let y = 0; y < height; y++) {
    let sum = 0;
    const row = y * width;
    for (let x = -pad; x <= width + pad - 1; x++) {
      sum += plane[row + Math.min(width - 1, Math.max(0, x))];
      sums[y * stride + x + pad + 1] = sum;
    }
  }
  const { spans, count } = discSpans(r);
  const out = new Float32Array(plane.length);
  const bases = new Int32Array(2 * r + 1);
  for (let y = 0; y < height; y++) {
    for (let k = 0; k < bases.length; k++) {
      bases[k] = Math.min(height - 1, Math.max(0, y + k - r)) * stride + pad;
    }
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = 0; k < bases.length; k++) {
        const at = bases[k] + x;
        sum += sums[at + spans[k] + 1] - sums[at - spans[k]];
      }
      out[row + x] = sum / count;
    }
  }
  return out;
}

/**
 * A line `length` pixels long at `angle` degrees (counterclockwise) as
 * taps: each one's whole-pixel offset and its four bilinear weights (the
 * pixel, the one right, below, below right), each over the taps.
 */
export function lineTaps(length: number, angle: number) {
  const taps = Math.max(2, Math.round(length) + 1);
  const turn = (angle * Math.PI) / 180;
  const dx = Math.cos(turn);
  const dy = -Math.sin(turn);
  // Each tap's whole-pixel offset and its four bilinear weights.
  const ix = new Int32Array(taps);
  const iy = new Int32Array(taps);
  const weights = new Float32Array(taps * 4);
  for (let k = 0; k < taps; k++) {
    const t = (k / (taps - 1) - 0.5) * length;
    const ox = t * dx;
    const oy = t * dy;
    ix[k] = Math.floor(ox);
    iy[k] = Math.floor(oy);
    const fx = ox - ix[k];
    const fy = oy - iy[k];
    weights.set(
      [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy].map(
        (w) => w / taps,
      ),
      k * 4,
    );
  }
  return { taps, ix, iy, weights };
}

/** `plane` blurred along a line `length` pixels long at `angle` degrees (counterclockwise). */
function lineBlur(
  plane: Float32Array,
  width: number,
  height: number,
  length: number,
  angle: number,
): Float32Array {
  const { taps, ix, iy, weights } = lineTaps(length, angle);
  const margin = Math.ceil(length / 2) + 2;
  const read = (x: number, y: number) =>
    plane[
      Math.min(height - 1, Math.max(0, y)) * width +
        Math.min(width - 1, Math.max(0, x))
    ];
  const out = new Float32Array(plane.length);
  for (let y = 0; y < height; y++) {
    const inner = y >= margin && y < height - margin;
    for (let x = 0; x < width; x++) {
      let sum = 0;
      if (inner && x >= margin && x < width - margin) {
        const at = y * width + x;
        for (let k = 0; k < taps; k++) {
          const p = at + iy[k] * width + ix[k];
          const w = k * 4;
          sum +=
            plane[p] * weights[w] +
            plane[p + 1] * weights[w + 1] +
            plane[p + width] * weights[w + 2] +
            plane[p + width + 1] * weights[w + 3];
        }
      } else {
        for (let k = 0; k < taps; k++) {
          const px = x + ix[k];
          const py = y + iy[k];
          const w = k * 4;
          sum +=
            read(px, py) * weights[w] +
            read(px + 1, py) * weights[w + 1] +
            read(px, py + 1) * weights[w + 2] +
            read(px + 1, py + 1) * weights[w + 3];
        }
      }
      out[y * width + x] = sum;
    }
  }
  return out;
}

const blurBy = (
  plane: Float32Array,
  width: number,
  height: number,
  shape: BlurShape,
) =>
  shape.kind === 'lens'
    ? discBlur(plane, width, height, shape.radius)
    : lineBlur(plane, width, height, shape.length, shape.angle);

/** Rounds of Richardson–Lucy: most of a blur undone, the grain not yet blown up. */
export const DEBLUR_ROUNDS = 8;
/** Lifts the dark so the ratios stay finite. */
export const DEBLUR_FLOOR = 1;

/**
 * What deconvolving `light` (0–255 brightness) by `shape` adds a pixel:
 * the estimate after a few rounds of f ← f · blur(light / blur(f)), kept
 * in 0–255, less `light`.
 */
function deconvolved(
  light: Float32Array,
  width: number,
  height: number,
  shape: BlurShape,
): Float32Array {
  const lifted = light.map((v) => v + DEBLUR_FLOOR);
  const estimate = Float32Array.from(lifted);
  for (let round = 0; round < DEBLUR_ROUNDS; round++) {
    const blurred = blurBy(estimate, width, height, shape);
    const ratio = new Float32Array(light.length);
    for (let i = 0; i < light.length; i++) {
      ratio[i] = lifted[i] / Math.max(1e-3, blurred[i]);
    }
    const back = blurBy(ratio, width, height, shape);
    for (let i = 0; i < light.length; i++) {
      estimate[i] = Math.min(
        255 + DEBLUR_FLOOR,
        Math.max(DEBLUR_FLOOR, estimate[i] * back[i]),
      );
    }
  }
  for (let i = 0; i < light.length; i++) estimate[i] -= lifted[i];
  return estimate;
}

/** The largest blur deconvolved at full size, pixels: bigger ones on a smaller copy. */
const MOST_RADIUS = 4;

/** `plane` averaged down to `w` × `h` (each pixel the mean of the area it covers). */
function shrink(
  plane: Float32Array,
  width: number,
  height: number,
  w: number,
  h: number,
): Float32Array {
  const table = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += plane[y * width + x];
      table[(y + 1) * (width + 1) + x + 1] =
        table[y * (width + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * height) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
      const sum =
        table[y1 * (width + 1) + x1] -
        table[y0 * (width + 1) + x1] -
        table[y1 * (width + 1) + x0] +
        table[y0 * (width + 1) + x0];
      out[y * w + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** `plane` (`w` × `h`) read back at `width` × `height`, between its pixels. */
function grow(
  plane: Float32Array,
  w: number,
  h: number,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.max(0, ((y + 0.5) * h) / height - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(h - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.min(w - 1, Math.max(0, ((x + 0.5) * w) / width - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(w - 1, x0 + 1);
      const fx = sx - x0;
      out[y * width + x] =
        plane[y0 * w + x0] * (1 - fx) * (1 - fy) +
        plane[y0 * w + x1] * fx * (1 - fy) +
        plane[y1 * w + x0] * (1 - fx) * fy +
        plane[y1 * w + x1] * fx * fy;
    }
  }
  return out;
}

/**
 * What deconvolving `light` (0–255 brightness) by `shape` adds a pixel.
 * A blur larger than `MOST_RADIUS` is undone on a copy shrunk to bring it
 * to that size, its correction read back at full size: such a blur took
 * away nothing finer than that.
 */
export function deblurCorrection(
  light: Float32Array,
  width: number,
  height: number,
  shape: BlurShape,
): Float32Array {
  const plan = deblurPlan(width, height, shape);
  if (!plan) return deconvolved(light, width, height, shape);
  const { w, h } = plan;
  const small = shrink(light, width, height, w, h);
  return grow(deconvolved(small, w, h, plan.shape), w, h, width, height);
}

/**
 * Where `deblurCorrection` deconvolves a blur larger than `MOST_RADIUS`:
 * the smaller copy's size and the blur at that size (null: at full size).
 */
export function deblurPlan(
  width: number,
  height: number,
  shape: BlurShape,
): { w: number; h: number; shape: BlurShape } | null {
  const size = shape.kind === 'lens' ? shape.radius : shape.length / 2;
  const scale = Math.min(1, MOST_RADIUS / Math.max(size, 1e-6));
  if (scale >= 1) return null;
  const w = Math.max(8, Math.round(width * scale));
  const h = Math.max(8, Math.round(height * scale));
  return {
    w,
    h,
    shape:
      shape.kind === 'lens'
        ? { kind: 'lens', radius: shape.radius * (w / width) }
        : { ...shape, length: shape.length * (w / width) },
  };
}
