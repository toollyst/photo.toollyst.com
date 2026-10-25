import type { Pixels } from '../stack/panorama';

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
 * Pure: bytes, or floats (0–255) where nothing is to be rounded. The GPU
 * engine takes the seams as maps instead (`seamMaps`), the very ones, and
 * moves the pixels itself.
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
  const size = width * height;
  const rank = new Int32Array(size).fill(KEPT);
  // Each row as it now stands, the seams found so far taken out: the
  // pixels' original columns, their grays and what keeps seams off them.
  const at = new Int32Array(size);
  const value = gray.slice(0, size);
  const guard = new Float64Array(size);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      at[p] = x;
      if (protect) guard[p] = protect[p] * 1e3;
    }
  }
  const cost = new Float64Array(size);
  const from = new Int8Array(size);
  // Where the last seam left each row. Taking a seam out changes the costs
  // only near it and below what changed above, so after the first seam
  // only those are worked out again; the rest are the same numbers moved
  // along with their pixels.
  const seam = new Int32Array(height);
  let live = width;
  for (let k = 0; k < Math.min(seams, width - 1); k++) {
    const end = live - 1;
    // The changed costs in the row above: from `a` to `b`.
    let a = 0;
    let b = -1;
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let lo = 0;
      let hi = end;
      if (k > 0) {
        lo = seam[y] - 3;
        hi = seam[y] + 2;
        if (a <= b) {
          lo = Math.min(lo, a - 1);
          hi = Math.max(hi, b + 1);
        }
        lo = Math.max(0, lo);
        hi = Math.min(end, hi);
      }
      a = live;
      b = -1;
      for (let x = lo; x <= hi; x++) {
        const p = row + x;
        const here = value[p];
        // Past the row's ends: its end pixel.
        const left = x > 0 ? value[p - 1] : here;
        const right = x < end ? value[p + 1] : here;
        // What taking it out joins (forward energy), and its own detail.
        const up = Math.abs(right - left);
        const own = Math.abs(here - left) + Math.abs(here - right);
        if (y === 0) {
          const c = up + own + guard[p];
          if (!(c === cost[p])) {
            a = Math.min(a, x);
            b = x;
          }
          cost[p] = c;
          continue;
        }
        const above = value[p - width];
        let best = cost[p - width] + up;
        let way = 0;
        if (x > 0) {
          const c = cost[p - width - 1] + up + Math.abs(above - left);
          if (c < best) {
            best = c;
            way = -1;
          }
        }
        if (x < end) {
          const c = cost[p - width + 1] + up + Math.abs(above - right);
          if (c < best) {
            best = c;
            way = 1;
          }
        }
        const c = best + own + guard[p];
        if (!(c === cost[p])) {
          a = Math.min(a, x);
          b = x;
        }
        cost[p] = c;
        from[p] = way;
      }
    }
    let x = 0;
    const last = (height - 1) * width;
    for (let i = 1; i < live; i++) if (cost[last + i] < cost[last + x]) x = i;
    for (let y = height - 1; y >= 0; y--) {
      const row = y * width;
      const p = row + x;
      const way = from[p];
      rank[row + at[p]] = k;
      seam[y] = x;
      at.copyWithin(p, p + 1, row + live);
      value.copyWithin(p, p + 1, row + live);
      cost.copyWithin(p, p + 1, row + live);
      from.copyWithin(p, p + 1, row + live);
      if (protect) guard.copyWithin(p, p + 1, row + live);
      x = Math.max(0, Math.min(end, x + way));
    }
    live--;
  }
  return rank;
}

/** Where nothing of the picture goes in a carved row: it stays clear. */
export const NOTHING = -1;

/**
 * What `carveRows` makes of each row, worked out once for each row of
 * `rank` (`rankHeight` rows of `width`): for each new column, its column
 * in the `w` wide row × 2, plus 1 where it is a doubled seam (the average
 * of that pixel and its right neighbor); NOTHING where the seams fall
 * short. Row y of an `h` tall picture takes `rankRow(y, rankHeight, h)`.
 */
export function carveMap(
  rank: Int32Array,
  rankWidth: number,
  rankHeight: number,
  w: number,
  width: number,
): Int32Array {
  const change = w - width;
  const need = Math.abs(change);
  const map = new Int32Array(rankHeight * width).fill(NOTHING);
  const ranks = new Int32Array(w);
  const chosen = new Uint8Array(w);
  for (let row = 0; row < rankHeight; row++) {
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
    let o = row * width;
    for (let x = 0; x < w; x++) {
      if (change > 0 && chosen[x]) continue;
      map[o++] = x * 2;
      if (change < 0 && chosen[x]) map[o++] = x * 2 + 1;
    }
  }
  return map;
}

/** The row of a rank (`rankHeight` rows) that row `y` of an `h` tall picture takes. */
export const rankRow = (y: number, rankHeight: number, h: number) =>
  Math.min(rankHeight - 1, Math.floor((y * rankHeight) / h));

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
  const map = carveMap(rank, rankWidth, rankHeight, w, width);
  const out = like(pixels, width * h * 4);
  for (let y = 0; y < h; y++) {
    const row = rankRow(y, rankHeight, h) * width;
    for (let x = 0, o = y * width * 4; x < width; x++, o += 4) {
      const e = map[row + x];
      if (e === NOTHING) continue;
      const p = (y * w + (e >> 1)) * 4;
      if (e & 1) {
        // A seam doubled: between it and its right neighbor.
        const q = (y * w + Math.min(w - 1, (e >> 1) + 1)) * 4;
        for (let c = 0; c < 4; c++)
          out[o + c] = (data[p + c] + data[q + c]) / 2;
      } else {
        for (let c = 0; c < 4; c++) out[o + c] = data[p + c];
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

/** The small copy seams are found on, for a `width` × `height` picture. */
function workSize(width: number, height: number) {
  const scale = Math.min(1, WORK / Math.max(width, height));
  return {
    sw: Math.max(2, Math.round(width * scale)),
    sh: Math.max(2, Math.round(height * scale)),
  };
}

/** How many seams on a copy `sw` wide make an `along` wide row `target` wide. */
const seamsFor = (target: number, along: number, sw: number) =>
  Math.round((Math.abs(target - along) * sw) / along);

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
      const { sw, sh } = workSize(source.width, source.height);
      const gray = grayCopy(source, sw, sh);
      const small = protect ? smallCopy(source, sw, sh) : null;
      const rank = seamOrder(
        gray,
        sw,
        sh,
        seamsFor(target, along, sw),
        small && protect ? protect(small) : undefined,
      );
      source = carveRows(source, rank, sw, sh, target);
    }
    out = turn ? transposed(source) : source;
  }
  return out;
}

/**
 * A small RGBA copy in bytes, `width` × `height`, by nearest pixels of a
 * `w` × `h` picture (`read` puts pixel (x, y)'s levels in `into`): enough
 * to tell skin.
 */
function nearestCopy(
  width: number,
  height: number,
  w: number,
  h: number,
  read: (x: number, y: number, into: Float32Array) => void,
): Pixels {
  const out = new Uint8ClampedArray(width * height * 4);
  const pixel = new Float32Array(4);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.floor(((y + 0.5) * h) / height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(w - 1, Math.floor(((x + 0.5) * w) / width));
      read(sx, sy, pixel);
      out.set(pixel, (y * width + x) * 4);
    }
  }
  return { data: out, width, height };
}

/** A small RGBA copy of `pixels` in bytes, by nearest pixels. */
const smallCopy = (pixels: Raster, width: number, height: number) =>
  nearestCopy(width, height, pixels.width, pixels.height, (x, y, into) => {
    const p = (y * pixels.width + x) * 4;
    into.set(pixels.data.subarray(p, p + 4));
  });

/**
 * A picture as rows of RGBA floats, 0–1, straight (row y at `rows[y]`, at
 * least `width` × 4 long): as the GPU engine reads one back.
 */
export type FloatRows = {
  rows: readonly Float32Array[];
  width: number;
  height: number;
};

/**
 * One side's seams: `carveMap`'s map (`rows` rank rows, each `to` long),
 * taking lines `from` long to `to`.
 */
export type SeamCarve = {
  map: Int32Array;
  rows: number;
  from: number;
  to: number;
};

/**
 * The seams `contentAwareScale` takes out or doubles to make `picture`
 * `width` × `height`, as maps rather than a carved picture: `across` makes
 * each row `width` long (row y takes map row `rankRow(y, rows, h)`), then
 * `down` makes each column of that `height` long (column x takes
 * `rankRow(x, rows, width)`); null where a side stays. The very seams
 * `contentAwareScale` finds on the picture's levels (these floats × 255),
 * found on the same gray copies, bit for bit: the turned picture's are
 * worked out through `across` instead of from a carved, turned copy.
 */
export function seamMaps(
  picture: FloatRows,
  width: number,
  height: number,
  protect?: (small: Pixels) => Float32Array,
): { across: SeamCarve | null; down: SeamCarve | null } {
  const { width: w, height: h } = picture;
  let across: SeamCarve | null = null;
  if (width !== w) {
    const { sw, sh } = workSize(w, h);
    const rank = seamOrder(
      grayAcross(picture, sw, sh),
      sw,
      sh,
      seamsFor(width, w, sw),
      protect?.(
        nearestCopy(sw, sh, w, h, (x, y, into) =>
          carvedLevels(picture, null, y, x, into),
        ),
      ),
    );
    across = {
      map: carveMap(rank, sw, sh, w, width),
      rows: sh,
      from: w,
      to: width,
    };
  }
  let down: SeamCarve | null = null;
  if (height !== h) {
    // Turned, the carved picture is `h` wide and `width` tall.
    const { sw, sh } = workSize(h, width);
    const rank = seamOrder(
      grayDown(picture, across, sw, sh),
      sw,
      sh,
      seamsFor(height, h, sw),
      protect?.(
        nearestCopy(sw, sh, h, width, (x, y, into) =>
          carvedLevels(picture, across, x, y, into),
        ),
      ),
    );
    down = {
      map: carveMap(rank, sw, sh, h, height),
      rows: sh,
      from: h,
      to: height,
    };
  }
  return { across, down };
}

/**
 * The levels (0–255, as a Float32Array holds them) of pixel (`x`, `y`)
 * of `picture` carved by `across` (or as it is), in `into`.
 */
function carvedLevels(
  { rows, width: w, height: h }: FloatRows,
  across: SeamCarve | null,
  y: number,
  x: number,
  into: Float32Array,
) {
  const row = rows[y];
  const e = across
    ? across.map[rankRow(y, across.rows, h) * across.to + x]
    : x * 2;
  if (e === NOTHING) {
    into.fill(0);
    return;
  }
  const p = (e >> 1) * 4;
  const q = Math.min(w - 1, (e >> 1) + 1) * 4;
  for (let c = 0; c < 4; c++) {
    into[c] =
      e & 1
        ? (Math.fround(row[p + c] * 255) + Math.fround(row[q + c] * 255)) / 2
        : row[p + c] * 255;
  }
}

/**
 * The gray each pixel of row `y` of `picture`, carved by `across` (or as
 * it is), adds to `grayCopy`'s sums, into `into` from `at`, `step` apart.
 */
function rowTerms(
  { rows, width: w, height: h }: FloatRows,
  across: SeamCarve | null,
  y: number,
  into: Float64Array,
  at: number,
  step: number,
) {
  const f = Math.fround;
  const row = rows[y];
  if (!across) {
    for (let x = 0; x < w; x++) {
      const p = x * 4;
      into[at + x * step] =
        0.299 * f(row[p] * 255) +
        0.587 * f(row[p + 1] * 255) +
        0.114 * f(row[p + 2] * 255);
    }
    return;
  }
  const { map, to } = across;
  const start = rankRow(y, across.rows, h) * to;
  for (let x = 0; x < to; x++) {
    const e = map[start + x];
    let r = 0;
    let g = 0;
    let b = 0;
    if (e !== NOTHING) {
      const p = (e >> 1) * 4;
      r = f(row[p] * 255);
      g = f(row[p + 1] * 255);
      b = f(row[p + 2] * 255);
      if (e & 1) {
        const q = Math.min(w - 1, (e >> 1) + 1) * 4;
        r = f((r + f(row[q] * 255)) / 2);
        g = f((g + f(row[q + 1] * 255)) / 2);
        b = f((b + f(row[q + 2] * 255)) / 2);
      }
    }
    into[at + x * step] = 0.299 * r + 0.587 * g + 0.114 * b;
  }
}

/** A box's first and past-last line: `grayCopy`'s, line `k` of `n` over `size`. */
const boxOf = (k: number, n: number, size: number) => {
  const from = Math.floor((k * size) / n);
  return [from, Math.max(from + 1, Math.floor(((k + 1) * size) / n))];
};

/** `grayCopy` of `picture`'s levels, `width` × `height`. */
export function grayAcross(picture: FloatRows, width: number, height: number) {
  const { width: w, height: h } = picture;
  const out = new Float32Array(width * height);
  let terms = new Float64Array(0);
  for (let y = 0; y < height; y++) {
    const [y0, y1] = boxOf(y, height, h);
    if (terms.length < (y1 - y0) * w) terms = new Float64Array((y1 - y0) * w);
    for (let j = y0; j < y1; j++)
      rowTerms(picture, null, j, terms, (j - y0) * w, 1);
    for (let x = 0; x < width; x++) {
      const [x0, x1] = boxOf(x, width, w);
      let sum = 0;
      for (let j = y0; j < y1; j++) {
        const at = (j - y0) * w;
        for (let i = x0; i < x1; i++) sum += terms[at + i];
      }
      out[y * width + x] = sum / ((y1 - y0) * (x1 - x0) * 255);
    }
  }
  return out;
}

/**
 * `grayCopy` of `picture`'s levels carved by `across` (or as they are)
 * and turned, `width` × `height`: each box summed in the order the turned
 * copy's would be, column by column of the carved picture.
 */
export function grayDown(
  picture: FloatRows,
  across: SeamCarve | null,
  width: number,
  height: number,
) {
  const h = picture.height;
  const carved = across ? across.to : picture.width;
  const out = new Float32Array(width * height);
  let terms = new Float64Array(0);
  for (let x = 0; x < width; x++) {
    const [x0, x1] = boxOf(x, width, h);
    // The block's rows turned: each carved column's terms side by side,
    // so each box's sum runs in order along them.
    const n = x1 - x0;
    if (terms.length < n * carved) terms = new Float64Array(n * carved);
    for (let i = x0; i < x1; i++)
      rowTerms(picture, across, i, terms, i - x0, n);
    for (let y = 0; y < height; y++) {
      const [y0, y1] = boxOf(y, height, carved);
      let sum = 0;
      for (let k = y0 * n; k < y1 * n; k++) sum += terms[k];
      out[y * width + x] = sum / ((y1 - y0) * n * 255);
    }
  }
  return out;
}
