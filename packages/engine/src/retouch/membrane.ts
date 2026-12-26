import { CLEAR, type LevelPixels, type Pixels } from './pixels';

/*
 * Healing as gradient-domain (Poisson) blending, the way a healing brush
 * works: the copied pixels keep their texture (their gradients) while their
 * color and brightness are bent to meet the picture at the edge of the
 * stroke. Poisson's equation with the copy as guide is the same as adding
 * to the copy the smoothest surface (a harmonic "membrane") that takes the
 * difference between the picture and the copy at the edge inward:
 *
 *   result = copy + membrane,   Δ membrane = 0,   membrane = picture − copy at the edge
 *
 * Laplace's equation is solved coarse to fine (a cascadic multigrid): the
 * difference is averaged down to a few pixels, solved there, and each finer
 * level starts from the coarser answer and relaxes a few Gauss–Seidel
 * sweeps. That is linear in the pixels of the stroke's box, with no global
 * iteration count that grows with its size, so a 12 MP photo heals as fast
 * as its strokes are small, and a 2048 px preview looks the same.
 */

/** Sweeps per level: the coarse answer is close, so a few settle it. */
const SWEEPS = 8;
/** At or below this side, a level is solved by sweeping alone. */
const SMALLEST = 4;

/** Red–black Gauss–Seidel sweeps over the unknown entries. */
function relax(
  values: Float32Array,
  unknown: Int32Array,
  width: number,
  height: number,
  channels: number,
  sweeps: number,
) {
  // Split by parity once, so each sweep updates one color, then the other.
  const red = unknown.filter(
    (i) => ((i % width) + Math.floor(i / width)) % 2 === 0,
  );
  const black = unknown.filter(
    (i) => ((i % width) + Math.floor(i / width)) % 2 === 1,
  );
  for (let sweep = 0; sweep < sweeps; sweep++) {
    for (const half of [red, black]) {
      for (let k = 0; k < half.length; k++) {
        const i = half[k];
        const x = i % width;
        const y = (i - x) / width;
        const left = x > 0;
        const right = x < width - 1;
        const up = y > 0;
        const down = y < height - 1;
        const n = +left + +right + +up + +down;
        const at = i * channels;
        for (let c = 0; c < channels; c++) {
          let sum = 0;
          if (left) sum += values[at - channels + c];
          if (right) sum += values[at + channels + c];
          if (up) sum += values[at - width * channels + c];
          if (down) sum += values[at + width * channels + c];
          values[at + c] = sum / n;
        }
      }
    }
  }
}

/**
 * Fills the entries of `values` (`channels` numbers a pixel) where `known`
 * is 0 with the smoothest surface through the known ones (Laplace's
 * equation; the picture's edge is left open). In place.
 */
export function solveMembrane(
  values: Float32Array,
  known: Uint8Array,
  width: number,
  height: number,
  channels: number,
): void {
  const count = width * height;
  const list: number[] = [];
  for (let i = 0; i < count; i++) if (!known[i]) list.push(i);
  if (!list.length) return;
  const unknown = Int32Array.from(list);
  if (list.length === count) {
    values.fill(0);
    return;
  }
  if (width <= SMALLEST && height <= SMALLEST) {
    relax(values, unknown, width, height, channels, 60);
    return;
  }

  // Half the size: each coarse pixel averages its known children.
  const cw = Math.ceil(width / 2);
  const chh = Math.ceil(height / 2);
  const coarse = new Float32Array(cw * chh * channels);
  const coarseKnown = new Uint8Array(cw * chh);
  for (let cy = 0; cy < chh; cy++) {
    for (let cx = 0; cx < cw; cx++) {
      const at = (cy * cw + cx) * channels;
      let n = 0;
      for (let dy = 0; dy < 2; dy++) {
        const y = cy * 2 + dy;
        if (y >= height) continue;
        for (let dx = 0; dx < 2; dx++) {
          const x = cx * 2 + dx;
          const i = y * width + x;
          if (x >= width || !known[i]) continue;
          for (let c = 0; c < channels; c++) {
            coarse[at + c] += values[i * channels + c];
          }
          n++;
        }
      }
      if (n) {
        coarseKnown[cy * cw + cx] = 1;
        for (let c = 0; c < channels; c++) coarse[at + c] /= n;
      }
    }
  }
  solveMembrane(coarse, coarseKnown, cw, chh, channels);

  // Start from the coarse answer, bilinearly, then relax.
  for (const i of unknown) {
    const x = i % width;
    const y = (i - x) / width;
    const fx = Math.min(cw - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
    const fy = Math.min(chh - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(cw - 1, x0 + 1);
    const y1 = Math.min(chh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    for (let c = 0; c < channels; c++) {
      const top =
        coarse[(y0 * cw + x0) * channels + c] * (1 - tx) +
        coarse[(y0 * cw + x1) * channels + c] * tx;
      const bottom =
        coarse[(y1 * cw + x0) * channels + c] * (1 - tx) +
        coarse[(y1 * cw + x1) * channels + c] * tx;
      values[i * channels + c] = top * (1 - ty) + bottom * ty;
    }
  }
  relax(values, unknown, width, height, channels, SWEEPS);
}

/**
 * `source`'s texture where `hole` is set, its color matched to `dest` around
 * the hole. Both are the same box of the picture: `dest` where the stroke
 * is, `source` where it copies from. Outside the hole the result is `dest`.
 * Where either is clear its color counts for nothing, and a clear source
 * leaves the hole clear. Bytes come back rounded and clipped; levels
 * (floats) neither.
 */
export function healPatch<T extends Pixels | LevelPixels>(
  dest: T,
  source: T,
  hole: Uint8Array,
): T {
  const { width, height } = dest;
  const count = width * height;
  const difference = new Float32Array(count * 3);
  const known = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (hole[i]) continue;
    if (dest.data[i * 4 + 3] < CLEAR || source.data[i * 4 + 3] < CLEAR)
      continue;
    known[i] = 1;
    for (let c = 0; c < 3; c++) {
      difference[i * 3 + c] = dest.data[i * 4 + c] - source.data[i * 4 + c];
    }
  }
  solveMembrane(difference, known, width, height, 3);
  const data = dest.data.slice();
  for (let i = 0; i < count; i++) {
    if (!hole[i]) continue;
    for (let c = 0; c < 3; c++) {
      data[i * 4 + c] = source.data[i * 4 + c] + difference[i * 3 + c];
    }
    data[i * 4 + 3] = source.data[i * 4 + 3];
  }
  return { width, height, data } as T;
}
