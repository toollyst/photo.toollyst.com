import type { Pixels } from '../../src/stack/panorama';

/*
 * `src/filters/seam-carve.ts` as it was before the seam search was made
 * incremental and the GPU engine took the seams as maps (G5): what
 * `seam-maps.test.ts` holds the new code to, bit for bit. Never changed.
 */

/** RGBA floats, 0–255, straight: a picture not rounded to bytes. */
type Floats = { data: Float32Array; width: number; height: number };
type Raster = Pixels | Floats;

/** An array like `pixels`'s (bytes or floats), `length` long. */
const like = <T extends Raster>(pixels: T, length: number): T['data'] =>
  pixels.data instanceof Float32Array
    ? new Float32Array(length)
    : new Uint8ClampedArray(length);

/*
 * Photoshop's Content-Aware Scale: a picture made narrower (or wider) by
 * taking out (or doubling) the paths of least importance from top to
 * bottom, seams, rather than squeezing everything alike (Avidan and
 * Shamir's seam carving, with Rubinstein's forward energy so taking a seam
 * out leaves the fewest new edges). The seams are found on a small copy,
 * as the order each pixel would go in; the full picture takes out, row by
 * row, the pixels that would go first. Heights go the same way, turned.
 * Pure: bytes, or floats (0–255) where nothing is to be rounded.
 */

/** Never taken out: a rank past every seam. */
export const KEPT = 0x7fffffff;

/**
 * The order the pixels of a `width` × `height` gray picture go in, seam by
 * seam (`seams` of them; KEPT for the rest). `protect` (0–1 a pixel) keeps
 * seams off what it covers.
 */
export function seamOrder(
  gray: Float32Array,
  width: number,
  height: number,
  seams: number,
  protect?: Float32Array,
): Int32Array {
  const rank = new Int32Array(width * height).fill(KEPT);
  // Where each row's pixels now are: their original columns.
  const at = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) at[y * width + x] = x;
  }
  const cost = new Float64Array(width * height);
  const from = new Int8Array(width * height);
  let live = width;
  const value = (y: number, x: number) =>
    gray[y * width + at[y * width + Math.max(0, Math.min(live - 1, x))]];
  const guard = (y: number, x: number) =>
    protect ? protect[y * width + at[y * width + x]] * 1e3 : 0;
  for (let k = 0; k < Math.min(seams, width - 1); k++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < live; x++) {
        const left = value(y, x - 1);
        const right = value(y, x + 1);
        // What taking it out joins (forward energy), and its own detail.
        const up = Math.abs(right - left);
        const own =
          Math.abs(value(y, x) - left) + Math.abs(value(y, x) - right);
        const p = y * width + x;
        if (y === 0) {
          cost[p] = up + own + guard(y, x);
          continue;
        }
        const above = value(y - 1, x);
        let best = cost[p - width] + up;
        let way = 0;
        if (x > 0) {
          const c = cost[p - width - 1] + up + Math.abs(above - left);
          if (c < best) {
            best = c;
            way = -1;
          }
        }
        if (x < live - 1) {
          const c = cost[p - width + 1] + up + Math.abs(above - right);
          if (c < best) {
            best = c;
            way = 1;
          }
        }
        cost[p] = best + own + guard(y, x);
        from[p] = way;
      }
    }
    let x = 0;
    const last = (height - 1) * width;
    for (let i = 1; i < live; i++) if (cost[last + i] < cost[last + x]) x = i;
    for (let y = height - 1; y >= 0; y--) {
      const row = y * width;
      rank[row + at[row + x]] = k;
      at.copyWithin(row + x, row + x + 1, row + live);
      const next = x + from[row + x];
      x = Math.max(0, Math.min(live - 1, next));
    }
    live--;
  }
  return rank;
}

/**
 * `pixels` made `width` wide by taking out (or doubling) in each row the
 * pixels `rank` (found on a smaller copy, `rankWidth` × `rankHeight`) says
 * go first.
 */
export function carveRows<T extends Raster>(
  pixels: T,
  rank: Int32Array,
  rankWidth: number,
  rankHeight: number,
  width: number,
): T {
  const { data, width: w, height: h } = pixels;
  const change = w - width;
  const need = Math.abs(change);
  const out = like(pixels, width * h * 4);
  const ranks = new Int32Array(w);
  const chosen = new Uint8Array(w);
  for (let y = 0; y < h; y++) {
    const row = Math.min(rankHeight - 1, Math.floor((y * rankHeight) / h));
    let most = 0;
    for (let x = 0; x < w; x++) {
      ranks[x] =
        rank[
          row * rankWidth +
            Math.min(rankWidth - 1, Math.floor((x * rankWidth) / w))
        ];
      if (ranks[x] !== KEPT) most = Math.max(most, ranks[x]);
    }
    // The pixels that go first: whole ranks, then the next one's from the left.
    const count = new Int32Array(most + 2);
    for (let x = 0; x < w; x++) if (ranks[x] !== KEPT) count[ranks[x]]++;
    let taken = 0;
    let edge = 0;
    while (edge <= most && taken + count[edge] <= need) taken += count[edge++];
    let rest = need - taken;
    chosen.fill(0);
    for (let x = 0; x < w; x++) {
      if (ranks[x] < edge) chosen[x] = 1;
      else if (ranks[x] === edge && rest > 0) {
        chosen[x] = 1;
        rest--;
      }
    }
    // Too few seams for so many: the rest from the middle out.
    for (let x = Math.floor(w / 2), step = 0; rest > 0 && step < w; step++) {
      const at = (x + step) % w;
      if (!chosen[at]) {
        chosen[at] = 1;
        rest--;
      }
    }
    let o = y * width * 4;
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      if (change > 0 && chosen[x]) continue;
      out[o++] = data[p];
      out[o++] = data[p + 1];
      out[o++] = data[p + 2];
      out[o++] = data[p + 3];
      if (change < 0 && chosen[x]) {
        // A seam doubled: between it and its right neighbor.
        const q = (y * w + Math.min(w - 1, x + 1)) * 4;
        for (let c = 0; c < 4; c++) out[o++] = (data[p + c] + data[q + c]) / 2;
      }
    }
  }
  return { data: out, width, height: h } as T;
}

/** The picture turned on its diagonal: rows become columns. */
export function transposed<T extends Raster>(pixels: T): T {
  const { data, width, height } = pixels;
  const out = like(pixels, data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      const to = (x * height + y) * 4;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
      out[to + 3] = data[from + 3];
    }
  }
  return { data: out, width: height, height: width } as T;
}

/** A small gray copy of `pixels`, `width` × `height`, by box averaging. */
export function grayCopy(pixels: Raster, width: number, height: number) {
  const out = new Float32Array(width * height);
  const { data, width: w, height: h } = pixels;
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor((y * h) / height);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / height));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor((x * w) / width);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / width));
      let sum = 0;
      for (let j = y0; j < y1; j++) {
        for (let i = x0; i < x1; i++) {
          const p = (j * w + i) * 4;
          sum += 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        }
      }
      out[y * width + x] = sum / ((y1 - y0) * (x1 - x0) * 255);
    }
  }
  return out;
}

/** The side seams are found at: plenty for their shape, quick to find. */
const WORK = 480;

/**
 * `pixels` made `width` × `height` by seams, `protect` (a function from a
 * small copy to 0–1 a pixel) kept whole. More than half again as wide or
 * tall is past what doubled seams can carry; the caller scales the rest.
 */
export function contentAwareScale<T extends Raster>(
  pixels: T,
  width: number,
  height: number,
  protect?: (small: Pixels) => Float32Array,
): T {
  let out = pixels;
  for (const turn of [false, true]) {
    const target = turn ? height : width;
    let source = turn ? transposed(out) : out;
    const along = source.width;
    if (target !== along) {
      const scale = Math.min(1, WORK / Math.max(source.width, source.height));
      const sw = Math.max(2, Math.round(source.width * scale));
      const sh = Math.max(2, Math.round(source.height * scale));
      const gray = grayCopy(source, sw, sh);
      const small = protect ? smallCopy(source, sw, sh) : null;
      const seams = Math.round((Math.abs(target - along) * sw) / along);
      const rank = seamOrder(
        gray,
        sw,
        sh,
        seams,
        small && protect ? protect(small) : undefined,
      );
      source = carveRows(source, rank, sw, sh, target);
    }
    out = turn ? transposed(source) : source;
  }
  return out;
}

/** A small RGBA copy in bytes, by nearest pixels: enough to tell skin. */
function smallCopy(pixels: Raster, width: number, height: number): Pixels {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(
      pixels.height - 1,
      Math.floor(((y + 0.5) * pixels.height) / height),
    );
    for (let x = 0; x < width; x++) {
      const sx = Math.min(
        pixels.width - 1,
        Math.floor(((x + 0.5) * pixels.width) / width),
      );
      out.set(
        pixels.data.subarray(
          (sy * pixels.width + sx) * 4,
          (sy * pixels.width + sx) * 4 + 4,
        ),
        (y * width + x) * 4,
      );
    }
  }
  return { data: out, width, height };
}
