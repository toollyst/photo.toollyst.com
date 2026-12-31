import { boxBlur, boxRadii } from '../core/pixels/box-blur';
import {
  exposureWeight,
  FOCUS_STEP,
  focusRadius,
  focusWeight,
  WELL,
  wellExposed,
} from './merge-weights';
import {
  expandedFrom,
  expandRows,
  halfOf,
  levelsFor,
  reduceRows,
} from './pyramid';

/*
 * Exposure fusion and focus stacking a shot at a time: however many shots
 * there are, only one is held with the picture they add up to. They go
 * through twice: once for what every pixel's weights add up to, once to
 * add each shot's detail at every size by its weights (a Laplacian
 * pyramid). The fine levels, nearly all of the work, are made in strips of
 * rows that know nothing of each other (`FusionStrip`, so several threads
 * make them), the coarse ones, a hundredth of the picture, in one piece
 * (`CoarseFusion`). Pure.
 */

/** A shot in hand: its picture, lined up and as large as the first one, or the rows of it a strip reads. */
export type FusionShot = {
  /** Colors one after another, `channels` a pixel (the first three red, green, blue). */
  data: ArrayLike<number>;
  channels: number;
  /** What `data`'s white is. */
  white: number;
  /** Which pixels it has at all (0: not); left out: all. */
  covered?: ArrayLike<number>;
  /** How much of it may show where (0–1), a smaller map laid over all of the picture; left out: everywhere. */
  share?: { data: Float32Array; width: number; height: number };
};

export type Fusion = {
  mode: 'hdr' | 'focus';
  width: number;
  height: number;
  count: number;
};

type Size = { width: number; height: number };
/** Rows from the first up to the second. */
type Rows = readonly [number, number];

const lengthOf = ([from, to]: Rows) => to - from;

/** The levels strips make; the rest is one piece. */
const FINE = 4;

/** Which rows of a merge a strip makes, and those it goes by: at each level, the first the picture's own. */
export type StripPlan = {
  /** The rows of the picture it makes. */
  rows: Rows;
  /** The rows of each shot it reads. */
  read: Rows;
  /** The rows of each level blurred, down to the first coarse one. */
  soft: Rows[];
  /** The rows of each level its own come out of. */
  sums: Rows[];
  /** The rows of the first coarse level it gives. */
  own: Rows;
};

/** The sizes of a merge's levels, and how many of them strips make. */
function levelsOf({ width, height }: Fusion): { sizes: Size[]; fine: number } {
  const sizes = [{ width, height }];
  for (let l = 1; l < levelsFor(width, height); l++) {
    const last = sizes[l - 1];
    sizes.push({ width: halfOf(last.width), height: halfOf(last.height) });
  }
  return { sizes, fine: Math.min(FINE, sizes.length - 1) };
}

/** How many rows round it a shot's weight at a pixel looks at. */
const seenRound = ({ mode, width, height }: Fusion) =>
  mode === 'hdr'
    ? 1
    : FOCUS_STEP +
      1 +
      boxRadii(focusRadius(width, height)).reduce((sum, r) => sum + r, 0);

/** The merge's rows as up to `count` strips, about as high as each other. */
export function stripsOf(fusion: Fusion, count: number): StripPlan[] {
  const { sizes, fine } = levelsOf(fusion);
  const { height } = fusion;
  const block = 2 ** fine;
  const blocks = Math.ceil(height / block);
  const strips = Math.max(1, Math.min(count, blocks));
  const around = seenRound(fusion);
  return Array.from({ length: strips }, (_, k): StripPlan => {
    const first = Math.round((k * blocks) / strips);
    const last = Math.round(((k + 1) * blocks) / strips);
    const at = (row: number, l: number) =>
      row === blocks ? sizes[l].height : row * 2 ** (fine - l);
    const rows: Rows = [at(first, 0), at(last, 0)];
    const sums: Rows[] = [rows];
    for (let l = 0; l < fine; l++) {
      sums.push([
        expandedFrom(sizes[l + 1].height, sizes[l].height, ...sums[l])[0],
        expandedFrom(sizes[l + 1].height, sizes[l].height, ...sums[l])[1] + 1,
      ]);
    }
    const soft: Rows[] = [...sums];
    for (let l = fine - 1; l >= 0; l--) {
      const [from, to] = soft[l + 1];
      soft[l] = [
        Math.max(0, Math.min(sums[l][0], from * 2 - 2)),
        Math.min(sizes[l].height, Math.max(sums[l][1], (to - 1) * 2 + 3)),
      ];
    }
    return {
      rows,
      read: [
        Math.max(0, soft[0][0] - around),
        Math.min(height, soft[0][1] + around),
      ],
      soft,
      sums,
      own: [at(first, fine), at(last, fine)],
    };
  });
}

/** `shot`'s gray (Rec. 601), 0–1. */
function grayOf(shot: FusionShot, out: Float32Array) {
  const { data, channels, white } = shot;
  for (let p = 0, at = 0; p < out.length; p++, at += channels) {
    out[p] =
      (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]) / white;
  }
}

/** |Laplacian| of a gray picture (of pixels `step` apart), its edges held. */
function contrastOf(
  gray: Float32Array,
  width: number,
  height: number,
  out: Float32Array,
  step = 1,
) {
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const above = Math.max(0, y - step) * width;
    const below = Math.min(height - 1, y + step) * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      out[p] = Math.abs(
        4 * gray[p] -
          gray[row + Math.min(width - 1, x + step)] -
          gray[row + Math.max(0, x - step)] -
          gray[below + x] -
          gray[above + x],
      );
    }
  }
}

/** A strip's level kept between shots, so that none is made anew for each. */
type Kept = { soft: Float32Array; share: Float32Array; up: Float32Array };

/** One strip of a merge. Every shot goes through `weigh`, then every one through `add`, then `made` gives its rows. */
export class FusionStrip {
  private readonly sizes: Size[];
  private readonly fine: number;
  private readonly total: Float32Array;
  private readonly sums: Float32Array[];
  private readonly levels: Kept[];
  private readonly gray: Float32Array;
  private readonly seen: Float32Array;
  /** Focus stacking's alone: the broader detail. */
  private readonly broad: Float32Array | null;
  /** The least and most any shot holds in it, past 0–1 alone. */
  least = 0;
  most = 1;

  constructor(
    private readonly fusion: Fusion,
    private readonly plan: StripPlan,
  ) {
    const { sizes, fine } = levelsOf(fusion);
    this.sizes = sizes;
    this.fine = fine;
    const { width } = fusion;
    this.total = new Float32Array(lengthOf(plan.soft[0]) * width);
    this.gray = new Float32Array(lengthOf(plan.read) * width);
    this.seen = new Float32Array(this.gray.length);
    this.broad =
      fusion.mode === 'focus' ? new Float32Array(this.gray.length) : null;
    this.sums = plan.sums
      .slice(0, fine)
      .map((rows, l) => new Float32Array(lengthOf(rows) * sizes[l].width * 3));
    this.levels = plan.soft.map((rows, l) => {
      const size = lengthOf(rows) * sizes[l].width;
      return {
        soft: new Float32Array(size),
        share: new Float32Array(size),
        up: new Float32Array(
          l < fine ? lengthOf(plan.sums[l]) * sizes[l].width : 0,
        ),
      };
    });
  }

  /** What the shot (its `read` rows) counts at each pixel, before all are made to add up to one: left in the first level's shares. */
  private weights(shot: FusionShot): Float32Array {
    const { fusion, plan, gray, seen, broad } = this;
    const { mode, width, height } = fusion;
    const high = lengthOf(plan.read);
    grayOf(shot, gray);
    contrastOf(gray, width, high, seen);
    if (broad) {
      // Each pixel's with those round it.
      boxBlur(gray, width, high, 1, 1);
      contrastOf(gray, width, high, broad, FOCUS_STEP);
      for (let p = 0; p < seen.length; p++) seen[p] += broad[p];
      boxBlur(seen, width, high, focusRadius(width, height), 1);
    }
    const out = this.levels[0].share;
    const { data, channels, white, covered, share } = shot;
    const [top] = plan.read;
    const [from, to] = plan.soft[0];
    const start = (from - top) * width;
    if (mode === 'focus') {
      for (let p = 0; p < out.length; p++)
        out[p] = focusWeight(seen[start + p]);
    } else if (data instanceof Uint8ClampedArray && white === 255) {
      // Bytes are few: how well exposed each is is known.
      for (let p = 0; p < out.length; p++) {
        const at = (start + p) * channels;
        const r = data[at];
        const g = data[at + 1];
        const b = data[at + 2];
        out[p] = exposureWeight(
          r / 255,
          g / 255,
          b / 255,
          seen[start + p],
          WELL[r] * WELL[g] * WELL[b],
        );
      }
    } else {
      for (let p = 0; p < out.length; p++) {
        const at = (start + p) * channels;
        const r = data[at] / white;
        const g = data[at + 1] / white;
        const b = data[at + 2] / white;
        out[p] = exposureWeight(r, g, b, seen[start + p], wellExposed(r, g, b));
      }
    }
    if (covered) {
      for (let p = 0; p < out.length; p++) if (!covered[start + p]) out[p] = 0;
    }
    if (share) {
      const map = new Float32Array(out.length);
      expandRows(
        share.data,
        0,
        share.width,
        share.height,
        1,
        width,
        height,
        from,
        to,
        map,
      );
      for (let p = 0; p < out.length; p++) out[p] *= map[p];
    }
    return out;
  }

  weigh(shot: FusionShot) {
    const weights = this.weights(shot);
    const { total } = this;
    for (let p = 0; p < total.length; p++) total[p] += weights[p];
    const { data, channels, white } = shot;
    if (data instanceof Uint8ClampedArray) return;
    for (let at = 0; at < data.length; at += channels) {
      for (let c = 0; c < 3; c++) {
        const v = data[at + c] / white;
        if (v < this.least) this.least = v;
        if (v > this.most) this.most = v;
      }
    }
  }

  /** Adds the shot's fine detail, and gives what is broad of it: its share and colors at the first coarse level, `own` rows of them. */
  add(shot: FusionShot): { share: Float32Array; color: Float32Array } {
    const { fusion, plan, sizes, fine, levels, total, sums } = this;
    const { width } = fusion;
    const weights = this.weights(shot);
    for (let p = 0; p < weights.length; p++) {
      weights[p] = total[p] > 0 ? weights[p] / total[p] : 1 / fusion.count;
    }
    const lower = (key: 'share' | 'soft', l: number) =>
      reduceRows(
        levels[l][key],
        plan.soft[l][0],
        sizes[l].width,
        sizes[l].height,
        1,
        ...plan.soft[l + 1],
        levels[l + 1][key],
      );
    for (let l = 0; l < fine; l++) lower('share', l);
    const wide = sizes[fine].width;
    const count = lengthOf(plan.own) * wide;
    const start = (plan.own[0] - plan.soft[fine][0]) * wide;
    const broad = {
      share: levels[fine].share.slice(start, start + count),
      color: new Float32Array(count * 3),
    };
    const { data, channels, white } = shot;
    const first = (plan.soft[0][0] - plan.read[0]) * width * channels;
    for (let c = 0; c < 3; c++) {
      const { soft } = levels[0];
      for (let p = 0, at = first + c; p < soft.length; p++, at += channels) {
        soft[p] = data[at] / white;
      }
      for (let l = 0; l < fine; l++) {
        lower('soft', l);
        const { soft: here, share, up } = levels[l];
        const rows = plan.sums[l];
        expandRows(
          levels[l + 1].soft,
          plan.soft[l + 1][0],
          sizes[l + 1].width,
          sizes[l + 1].height,
          1,
          sizes[l].width,
          sizes[l].height,
          ...rows,
          up,
        );
        const sum = sums[l];
        const from = (rows[0] - plan.soft[l][0]) * sizes[l].width;
        for (let i = 0, to = c; i < up.length; i++, to += 3) {
          sum[to] += (here[from + i] - up[i]) * share[from + i];
        }
      }
      const { soft: last } = levels[fine];
      for (let p = 0; p < count; p++) broad.color[p * 3 + c] = last[start + p];
    }
    return broad;
  }

  /** Its rows of the picture, from all that is broad of it (`CoarseFusion.made`), kept within what the shots hold: a pyramid rings a little past it. */
  made(broad: Float32Array, least = this.least, most = this.most) {
    const { plan, sizes, fine, sums } = this;
    let below = broad;
    let top = 0;
    for (let l = fine - 1; l >= 0; l--) {
      const up = new Float32Array(sums[l].length);
      expandRows(
        below,
        top,
        sizes[l + 1].width,
        sizes[l + 1].height,
        3,
        sizes[l].width,
        sizes[l].height,
        ...plan.sums[l],
        up,
      );
      const sum = sums[l];
      for (let i = 0; i < up.length; i++) up[i] += sum[i];
      below = up;
      top = plan.sums[l][0];
    }
    // With no fine level, its rows are the broad ones.
    const out = fine
      ? below
      : below.slice(
          plan.rows[0] * this.fusion.width * 3,
          plan.rows[1] * this.fusion.width * 3,
        );
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.max(least, Math.min(most, out[i]));
    }
    return out;
  }
}

/** What is broad of a merge, in one piece: the levels strips don't make. */
export class CoarseFusion {
  private readonly sizes: Size[];
  private readonly sums: Float32Array[];

  constructor(fusion: Fusion) {
    const { sizes, fine } = levelsOf(fusion);
    this.sizes = sizes.slice(fine);
    this.sums = this.sizes.map(
      (size) => new Float32Array(size.width * size.height * 3),
    );
  }

  /** Adds what is broad of a shot, the strips' rows of it one after another. */
  add(strips: readonly { share: Float32Array; color: Float32Array }[]) {
    const joined = (key: 'share' | 'color') => {
      const all = strips.map((strip) => strip[key]);
      const out = new Float32Array(all.reduce((sum, a) => sum + a.length, 0));
      let at = 0;
      for (const each of all) {
        out.set(each, at);
        at += each.length;
      }
      return out;
    };
    let share = joined('share');
    let color = joined('color');
    for (const [l, { width, height }] of this.sizes.entries()) {
      const sum = this.sums[l];
      const next = this.sizes[l + 1];
      if (!next) {
        for (let i = 0; i < sum.length; i++) {
          sum[i] += color[i] * share[Math.floor(i / 3)];
        }
        return;
      }
      const half = (data: Float32Array, channels: number) => {
        const out = new Float32Array(next.width * next.height * channels);
        reduceRows(data, 0, width, height, channels, 0, next.height, out);
        return out;
      };
      const softer = half(color, 3);
      const up = new Float32Array(sum.length);
      expandRows(
        softer,
        0,
        next.width,
        next.height,
        3,
        width,
        height,
        0,
        height,
        up,
      );
      for (let i = 0; i < sum.length; i++) {
        sum[i] += (color[i] - up[i]) * share[Math.floor(i / 3)];
      }
      share = half(share, 1);
      color = softer;
    }
  }

  /** The picture as the first of these levels has it. */
  made(): Float32Array {
    let below = this.sums[this.sums.length - 1];
    for (let l = this.sums.length - 2; l >= 0; l--) {
      const { width, height } = this.sizes[l];
      const from = this.sizes[l + 1];
      const up = new Float32Array(this.sums[l].length);
      expandRows(
        below,
        0,
        from.width,
        from.height,
        3,
        width,
        height,
        0,
        height,
        up,
      );
      for (let i = 0; i < up.length; i++) up[i] += this.sums[l][i];
      below = up;
    }
    return below;
  }
}

/** The shots as one picture, every one at hand: red, green, blue floats 0–1, or as far past it as they go. */
export function fuse(
  fusion: Fusion,
  shot: (k: number) => FusionShot,
): Float32Array {
  const strip = new FusionStrip(fusion, stripsOf(fusion, 1)[0]);
  const coarse = new CoarseFusion(fusion);
  for (let k = 0; k < fusion.count; k++) strip.weigh(shot(k));
  for (let k = 0; k < fusion.count; k++) coarse.add([strip.add(shot(k))]);
  return strip.made(coarse.made());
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
