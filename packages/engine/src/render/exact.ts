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
