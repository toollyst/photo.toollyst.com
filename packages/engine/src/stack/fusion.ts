import { boxBlur } from '../core/box-blur';
import { exposureWeight, focusRadius, focusWeight } from './merge-weights';
import { expandRows, halfOf, levelsFor, reduceRows } from './pyramid';

/*
 * Exposure fusion and focus stacking a shot at a time: however many shots
 * there are, only one is held with the picture they add up to. They go
 * through twice: once for what every pixel's weights add up to, once to
 * add each shot's detail at every size by its weights (a Laplacian
 * pyramid, a color and a level at a time). Pure.
 */

/** A shot in hand: its picture, lined up and as large as the first one. */
export type FusionShot = {
  /** Colors one after another, `channels` a pixel (the first three red, green, blue). */
  data: ArrayLike<number>;
  channels: number;
  /** What `data`'s white is. */
  white: number;
  /** Which pixels it has at all (0: not); left out: all. */
  covered?: ArrayLike<number>;
  /** How much of it may show where (0–1), a smaller map laid over it all; left out: everywhere. */
  share?: { data: Float32Array; width: number; height: number };
};

export type Fusion = {
  mode: 'hdr' | 'focus';
  width: number;
  height: number;
  count: number;
};

/** Which shot is wanted next, given as it is asked for: whoever goes through it reads them, and may stop between two. */
export type Fusing = Generator<number, Float32Array, FusionShot>;

/** `shot`'s gray (Rec. 601), 0–1. */
function grayOf(shot: FusionShot, count: number, out: Float32Array) {
  const { data, channels, white } = shot;
  for (let p = 0; p < count; p++) {
    const at = p * channels;
    out[p] =
      (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]) / white;
  }
}

/** |Laplacian| of a gray picture, its edges held. */
function contrastOf(
  gray: Float32Array,
  width: number,
  height: number,
  out: Float32Array,
) {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const above = Math.max(0, y - 1) * width;
    const below = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      out[row + x] = Math.abs(
        4 * gray[row + x] -
          gray[row + Math.min(width - 1, x + 1)] -
          gray[row + Math.max(0, x - 1)] -
          gray[below + x] -
          gray[above + x],
      );
    }
  }
}

/** What a shot counts at each pixel, before all are made to add up to one. */
function weigh(
  { mode, width, height }: Fusion,
  shot: FusionShot,
  gray: Float32Array,
  out: Float32Array,
) {
  const count = width * height;
  const { data, channels, white, covered, share } = shot;
  grayOf(shot, count, gray);
  contrastOf(gray, width, height, out);
  if (mode === 'focus') {
    boxBlur(out, width, height, focusRadius(width, height), 1);
    for (let p = 0; p < count; p++) out[p] = focusWeight(out[p]);
  } else {
    for (let p = 0; p < count; p++) {
      const at = p * channels;
      out[p] = exposureWeight(
        data[at] / white,
        data[at + 1] / white,
        data[at + 2] / white,
        out[p],
      );
    }
  }
  if (covered) for (let p = 0; p < count; p++) if (!covered[p]) out[p] = 0;
  if (share) {
    const row = new Float32Array(width);
    for (let y = 0; y < height; y++) {
      const top = 0;
      expandRows(
        share.data,
        top,
        share.width,
        share.height,
        1,
        width,
        height,
        y,
        y + 1,
        row,
      );
      for (let x = 0; x < width; x++) out[y * width + x] *= row[x];
    }
  }
}

/**
 * The shots as one picture: red, green, blue floats 0–1 (or as far past it
 * as they go). Asks for each shot twice, one after another.
 */
export function* fusing(fusion: Fusion): Fusing {
  const { width, height, count } = fusion;
  const pixels = width * height;
  const levels = levelsFor(width, height);
  const total = new Float32Array(pixels);
  const gray = new Float32Array(pixels);
  const weight = new Float32Array(pixels);
  let least = 0;
  let most = 1;
  for (let k = 0; k < count; k++) {
    const held = yield k;
    weigh(fusion, held, gray, weight);
    for (let p = 0; p < pixels; p++) total[p] += weight[p];
    if (!(held.data instanceof Uint8ClampedArray)) {
      for (let p = 0; p < pixels; p++) {
        for (let c = 0; c < 3; c++) {
          const v = held.data[p * held.channels + c] / held.white;
          if (v < least) least = v;
          if (v > most) most = v;
        }
      }
    }
  }
  const sizes = [{ width, height }];
  for (let l = 1; l < levels; l++) {
    const last = sizes[l - 1];
    sizes.push({ width: halfOf(last.width), height: halfOf(last.height) });
  }
  const sum = sizes.map(
    (size) => new Float32Array(size.width * size.height * 3),
  );
  for (let k = 0; k < count; k++) {
    const { data, channels, white } = weighed(
      fusion,
      yield k,
      gray,
      weight,
      total,
    );
    // A weight for every level, then each color's detail by them.
    const shares = [weight];
    for (let l = 1; l < levels; l++) {
      const from = sizes[l - 1];
      const to = sizes[l];
      const next = new Float32Array(to.width * to.height);
      reduceRows(
        shares[l - 1],
        0,
        from.width,
        from.height,
        1,
        0,
        to.height,
        next,
      );
      shares.push(next);
    }
    for (let c = 0; c < 3; c++) {
      let now = gray;
      for (let p = 0; p < pixels; p++) now[p] = data[p * channels + c] / white;
      for (let l = 0; l < levels; l++) {
        const size = sizes[l];
        const out = sum[l];
        const share = shares[l];
        if (l === levels - 1) {
          for (let p = 0; p < now.length; p++)
            out[p * 3 + c] += now[p] * share[p];
          break;
        }
        const half = sizes[l + 1];
        const next = new Float32Array(half.width * half.height);
        reduceRows(now, 0, size.width, size.height, 1, 0, half.height, next);
        const row = new Float32Array(size.width);
        for (let y = 0; y < size.height; y++) {
          expandRows(
            next,
            0,
            half.width,
            half.height,
            1,
            size.width,
            size.height,
            y,
            y + 1,
            row,
          );
          const from = y * size.width;
          for (let x = 0; x < size.width; x++) {
            const p = from + x;
            out[p * 3 + c] += (now[p] - row[x]) * share[p];
          }
        }
        now = next;
      }
    }
  }
  return collapsed(sum, sizes, least, most);
}

/** `held`, and in `weight` its share of each pixel: they add up to one. */
function weighed(
  fusion: Fusion,
  held: FusionShot,
  gray: Float32Array,
  weight: Float32Array,
  total: Float32Array,
): FusionShot {
  weigh(fusion, held, gray, weight);
  for (let p = 0; p < weight.length; p++) {
    weight[p] = total[p] > 0 ? weight[p] / total[p] : 1 / fusion.count;
  }
  return held;
}

/** The picture its levels add up to, kept within what the shots hold: a pyramid rings a little past it. */
function collapsed(
  sum: Float32Array[],
  sizes: { width: number; height: number }[],
  least: number,
  most: number,
): Float32Array {
  for (let l = sizes.length - 2; l >= 0; l--) {
    const size = sizes[l];
    const half = sizes[l + 1];
    const row = new Float32Array(size.width * 3);
    for (let y = 0; y < size.height; y++) {
      expandRows(
        sum[l + 1],
        0,
        half.width,
        half.height,
        3,
        size.width,
        size.height,
        y,
        y + 1,
        row,
      );
      const from = y * size.width * 3;
      for (let i = 0; i < row.length; i++) sum[l][from + i] += row[i];
    }
    sum[l + 1] = new Float32Array(0);
  }
  const [out] = sum;
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(least, Math.min(most, out[i]));
  }
  return out;
}

/** `fusing` with every shot at hand. */
export function fuse(
  fusion: Fusion,
  shot: (k: number) => FusionShot,
): Float32Array {
  const work = fusing(fusion);
  let next = work.next();
  while (!next.done) next = work.next(shot(next.value));
  return next.value;
}

/**
 * What a shot hasn't got (`covered` 0) filled in its pixels (one number
 * each) from beside it, along its rows and then from the rows by them: a
 * pyramid reads round every place, and nothing there would come in from
 * the sides as dark.
 */
export function fillSides(
  pixels: Uint32Array,
  covered: ArrayLike<number>,
  width: number,
  height: number,
) {
  let from = -1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let first = -1;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (!covered[row + x]) continue;
      if (first < 0) first = x;
      last = x;
    }
    if (first < 0) continue;
    pixels.fill(pixels[row + first], row, row + first);
    pixels.fill(pixels[row + last], row + last + 1, row + width);
    // The rows above the first with any are its.
    for (let above = from + 1; above < y; above++) {
      pixels.copyWithin(above * width, row, row + width);
    }
    from = y;
  }
  if (from < 0) return;
  for (let y = from + 1; y < height; y++) {
    pixels.copyWithin(y * width, from * width, (from + 1) * width);
  }
}
