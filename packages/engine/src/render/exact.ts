import { type BlendIf, blendIfWeight } from '../core/color/blend-if';
import { boxBlur } from '../core/pixels/box-blur';
import { mapped } from '../core/pixels/mapped';
import { decontaminate, INSIDE } from '../selection/decontaminate';
import { drawMesh, type FloatPixels, mipLevels } from './resample';

/*
 * What the GPU engine's parts should give, worked out in floats on the
 * CPU from the same pictures: where the 8-bit parts round or approximate,
 * the GPU parts are checked against these (`bench.ts`'s `parityPart`,
 * docs/high-bit-pipeline.md G3). Pictures are straight RGBA floats, 0–1,
 * row by row. Pure: no canvas, no GPU.
 */

/**
 * `picture` drawn through a mesh (`points`: where its grid of `cells` ×
 * `cells` lands in a `size` picture) as `render/resample.ts`'s `drawMesh`
 * draws it, without rounding: premultiplied, in halves, read bicubically
 * where it is not shrunk with `cubic`, then straight again with the alpha
 * kept to 1.
 */
export function exactMapped(
  picture: Float32Array,
  width: number,
  height: number,
  points: ArrayLike<number>,
  cells: number,
  size: { width: number; height: number },
  cubic: boolean,
): Float32Array {
  const premultiplied = new Float32Array(picture.length);
  for (let i = 0; i < picture.length; i += 4) {
    const a = picture[i + 3];
    premultiplied[i] = picture[i] * a;
    premultiplied[i + 1] = picture[i + 1] * a;
    premultiplied[i + 2] = picture[i + 2] * a;
    premultiplied[i + 3] = a;
  }
  const dest: FloatPixels = {
    data: new Float32Array(size.width * size.height * 4),
    width: size.width,
    height: size.height,
  };
  drawMesh(
    mipLevels<FloatPixels>({ data: premultiplied, width, height }),
    dest,
    points,
    cells,
    cells,
    cubic,
  );
  const out = dest.data;
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    if (a <= 0) {
      out.fill(0, i, i + 4);
      continue;
    }
    out[i] /= a;
    out[i + 1] /= a;
    out[i + 2] /= a;
    out[i + 3] = Math.min(a, 1);
  }
  return out;
}

/**
 * `box` of `source` (straight RGBA floats, `width` × `height`; all of it
 * by default, its edges anywhere, not only on whole pixels) at `w` × `h`
 * (no larger), each new pixel the mean of the old pixels its rectangle
 * covers, parts of pixels counted by how much it covers them, on
 * premultiplied color: what `shrinkPicture` gives, and what a copy drawn
 * smaller stands for. Values past 0–1 are kept.
 */
export function exactShrunk(
  source: ArrayLike<number>,
  width: number,
  height: number,
  w: number,
  h: number,
  box: { x: number; y: number; width: number; height: number } = {
    x: 0,
    y: 0,
    width,
    height,
  },
): Float32Array {
  const exact = new Float32Array(w * h * 4);
  const kx = box.width / w;
  const ky = box.height / h;
  for (let y = 0; y < h; y++) {
    const top = box.y + y * ky;
    const bottom = top + ky;
    for (let x = 0; x < w; x++) {
      const left = box.x + x * kx;
      const right = left + kx;
      const sum = [0, 0, 0, 0];
      for (let sy = Math.floor(top); sy < bottom; sy++) {
        const cover = Math.min(bottom, sy + 1) - Math.max(top, sy);
        for (let sx = Math.floor(left); sx < right; sx++) {
          const k = cover * (Math.min(right, sx + 1) - Math.max(left, sx));
          const i =
            (Math.min(height - 1, Math.max(0, sy)) * width +
              Math.min(width - 1, Math.max(0, sx))) *
            4;
          const a = source[i + 3];
          for (let c = 0; c < 3; c++) sum[c] += source[i + c] * a * k;
          sum[3] += a * k;
        }
      }
      const o = (y * w + x) * 4;
      const a = sum[3] / (kx * ky);
      exact[o + 3] = a;
      for (let c = 0; c < 3; c++) {
        exact[o + c] = a > 0 ? sum[c] / (kx * ky) / a : 0;
      }
    }
  }
  return exact;
}

/**
 * `below` × (1 − k) + `top` × k in premultiplied color, k the alpha of
 * `mask` (whole when null) × `opacity` (0–100): one picture faded into
 * another, as a masked Normal layer, `mixedInto` and `knockedOut` mix
 * them. `top` null is clear.
 */
export function exactFaded(
  below: ArrayLike<number>,
  top: ArrayLike<number> | null,
  mask: ArrayLike<number> | null,
  opacity: number,
): Float32Array {
  const out = new Float32Array(below.length);
  for (let p = 0; p < below.length; p += 4) {
    const k = (mask ? mask[p + 3] : 1) * (opacity / 100);
    const ba = below[p + 3] * (1 - k);
    const ta = top ? top[p + 3] * k : 0;
    const a = ba + ta;
    for (let c = 0; c < 3; c++) {
      const t = top ? top[p + c] * ta : 0;
      out[p + c] = a > 0 ? (below[p + c] * ba + t) / a : 0;
    }
    out[p + 3] = a;
  }
  return out;
}

/**
 * The three box blurs `blurPicture` and `blurCanvas` both stand for, worked
 * out in floats at full size on premultiplied color: what both should give.
 * `floats` is straight RGBA, 0–1.
 */
export function exactBlur(
  floats: Float32Array,
  width: number,
  height: number,
  sigma: number,
) {
  const out = new Float32Array(floats.length);
  for (let i = 0; i < floats.length; i += 4) {
    const a = floats[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = floats[i + c] * a;
    out[i + 3] = a;
  }
  boxBlur(out, width, height, sigma);
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    for (let c = 0; c < 3; c++) out[i + c] = a > 0 ? out[i + c] / a : 0;
  }
  return out;
}

/**
 * A linear gradient mask's alpha (`fillLinear`): all in at the line's
 * first point (pixels), none from its second on, measured at each
 * pixel's middle; nothing at all when the points meet, as a canvas paints
 * nothing.
 */
export function exactLinear(
  width: number,
  height: number,
  line: { x1: number; y1: number; x2: number; y2: number },
): Float32Array {
  const out = new Float32Array(width * height * 4);
  const dx = line.x2 - line.x1;
  const dy = line.y2 - line.y1;
  const length2 = dx * dx + dy * dy;
  if (!length2) return out;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = ((x + 0.5 - line.x1) * dx + (y + 0.5 - line.y1) * dy) / length2;
      out[(y * width + x) * 4 + 3] = 1 - Math.min(1, Math.max(0, t));
    }
  }
  return out;
}

/** A picture's brightness as a mask's alpha (`luminanceAsAlpha`), from 0 to 1. */
export function exactLuminance(picture: Float32Array): Float32Array {
  const out = new Float32Array(picture.length);
  for (let i = 0; i < picture.length; i += 4) {
    const gray =
      0.299 * picture[i] + 0.587 * picture[i + 1] + 0.114 * picture[i + 2];
    out[i + 3] =
      Math.min(1, Math.max(0, gray)) * Math.min(1, Math.max(0, picture[i + 3]));
  }
  return out;
}

/**
 * A layer's Blend If folded into its mask (`withBlendIf`), unrounded: the
 * mask's alpha (whole when null) times how much the layer's pixels and
 * those under it let it show.
 */
export function exactBlendIf(
  mask: ArrayLike<number> | null,
  layer: ArrayLike<number>,
  under: ArrayLike<number>,
  settings: BlendIf,
): Float32Array {
  // In levels as the GPU works them out (in 32 bits): a value from a byte
  // is that byte exactly, so a hard cut falls where the 8-bit one does.
  const levels = (picture: ArrayLike<number>) =>
    mapped(new Float64Array(picture.length), picture, (v) =>
      Math.fround(v * 255),
    );
  const own = levels(layer);
  const below = levels(under);
  const out = new Float32Array(layer.length);
  for (let i = 0; i < layer.length; i += 4) {
    out[i + 3] =
      blendIfWeight(own, below, i, settings) * (mask ? mask[i + 3] : 1);
  }
  return out;
}

/**
 * A layer's colors along its mask's soft edge taken from those fully
 * inside (`decontaminated`), unrounded: `decontaminate` on levels in
 * floats. `mask` holds the mask in its alpha.
 */
export function exactDecontaminated(
  layer: ArrayLike<number>,
  mask: ArrayLike<number>,
  width: number,
  height: number,
  amount: number,
): Float32Array {
  const levels = mapped(new Float32Array(layer.length), layer, (v) => v * 255);
  const shown = new Float32Array(width * height);
  // A mask from bytes is those bytes exactly. One in floats is cut where
  // its byte would be: under half a level shows nothing, from half a level
  // under INSIDE it is fully shown (as `decontaminatedPicture` reads it).
  for (let p = 0; p < shown.length; p++) {
    const level = Math.fround(mask[p * 4 + 3] * 255);
    shown[p] =
      level < 0.5 ? 0 : level >= INSIDE - 0.5 ? Math.max(level, INSIDE) : level;
  }
  decontaminate(levels, shown, width, height, amount);
  return mapped(new Float32Array(levels.length), levels, (v) => v / 255);
}
