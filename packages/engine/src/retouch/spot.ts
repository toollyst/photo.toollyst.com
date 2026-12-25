import {
  type BoxValues,
  boundsOf,
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
  valuesIn,
} from './pixels';

/*
 * Spot healing chooses its own source: of the places around the spot, the
 * one whose surroundings look most like the spot's surroundings (texture
 * with its mean color taken out, since healing fixes the color anyway) and
 * whose inside is as busy as the surroundings (so a clean patch of skin
 * doesn't bring another blemish along). Nearer places win ties.
 *
 * A place is judged by some thousands of pixels alone (`SAMPLES`), so what
 * is round the spot is given whole, or as only those pixels of the places
 * asked for (`SpotSearch`: round a large spot it is most of the photo).
 * Both choose the same place, and the very one always chosen (E-25, held in
 * `spot-same.test.ts`): a photo healed before looks as it did. So each
 * place's sums are added up in one order, whatever is added beside them.
 */

/** Directions tried around the spot. */
const DIRECTIONS = 16;
/** Distances tried, in brush sizes (plus the ring) away. */
const DISTANCES = [1.1, 1.6, 2.3, 3.2];
/** Pixels each way tried around the best place found. */
const REFINE = 4;
/** Pixels sampled for each comparison, evenly: under twice as many. */
const SAMPLES = 4000;

/** `mask` grown by `radius` pixels each way (a square brush), as 0/1. */
export function dilate(
  mask: Uint8Array,
  width: number,
  height: number,
  radius: number,
): Uint8Array {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    let count = 0;
    const row = y * width;
    for (let x = 0; x < Math.min(radius, width); x++) count += mask[row + x];
    for (let x = 0; x < width; x++) {
      if (x + radius < width) count += mask[row + x + radius];
      if (x - radius - 1 >= 0) count -= mask[row + x - radius - 1];
      rows[row + x] = count > 0 ? 1 : 0;
    }
  }
  // Down the columns, all of them a row at a time: a column alone would
  // read across the whole mask for every pixel.
  const out = new Uint8Array(mask.length);
  const counts = new Int32Array(width);
  for (let y = 0; y < Math.min(radius, height); y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) counts[x] += rows[row + x];
  }
  for (let y = 0; y < height; y++) {
    if (y + radius < height) {
      const row = (y + radius) * width;
      for (let x = 0; x < width; x++) counts[x] += rows[row + x];
    }
    if (y - radius - 1 >= 0) {
      const row = (y - radius - 1) * width;
      for (let x = 0; x < width; x++) counts[x] -= rows[row + x];
    }
    const row = y * width;
    for (let x = 0; x < width; x++) out[row + x] = counts[x] > 0 ? 1 : 0;
  }
  return out;
}

/** Where to copy from, in whole pixels: added to a pixel of the spot, it gives the pixel copied. */
export type SpotPlace = { dx: number; dy: number };

/** What a pixel round the spot is: of the ring, or of the spot. */
const RING = 1;
const INSIDE = 2;

/** Every so manieth pixel of `box` that is `kind`, of the `count` that are: their numbers in a picture `width` wide. */
function sampled(
  kinds: Uint8Array,
  kind: number,
  count: number,
  box: PixelBox,
  width: number,
): Int32Array {
  const step = Math.max(1, Math.floor(count / SAMPLES));
  const out = new Int32Array(Math.ceil(count / step));
  let seen = 0;
  let kept = 0;
  for (let y = 0, i = 0; y < box.height; y++) {
    const row = (y + box.y) * width + box.x;
    for (let x = 0; x < box.width; x++, i++) {
      if (kinds[i] === kind && seen++ % step === 0) out[kept++] = row + x;
    }
  }
  return out;
}

/** The smallest box holding `pixels`, by number in a picture `width` wide. */
function boxHolding(pixels: Int32Array, width: number): PixelBox {
  let left = width;
  let right = 0;
  let top = Number.POSITIVE_INFINITY;
  let bottom = 0;
  for (let k = 0; k < pixels.length; k++) {
    const x = pixels[k] % width;
    const y = (pixels[k] - x) / width;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  return {
    x: left,
    y: top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
}

/** RGBA levels (0–255), and where in them each sample of the ring and of the inside is. */
type Levels = {
  data: Uint8ClampedArray | Float32Array;
  ring: Int32Array;
  inside: Int32Array;
};

/** What two places' sums come back in. */
const sums = new Float64Array(2);

/**
 * How far the colors at `at` are from their mean, squared and added up,
 * for a place moved by `a` and one moved by `b`: each its own sum, added
 * in the order it would be alone.
 */
function spreads(
  data: Uint8ClampedArray | Float32Array,
  at: Int32Array,
  a: number,
  b: number,
) {
  const count = at.length;
  let [a0, a1, a2, b0, b1, b2] = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < count; k++) {
    const i = at[k] + a;
    const j = at[k] + b;
    a0 += data[i];
    a1 += data[i + 1];
    a2 += data[i + 2];
    b0 += data[j];
    b1 += data[j + 1];
    b2 += data[j + 2];
  }
  a0 /= count;
  a1 /= count;
  a2 /= count;
  b0 /= count;
  b1 /= count;
  b2 /= count;
  let [sumA, sumB] = [0, 0];
  for (let k = 0; k < count; k++) {
    const i = at[k] + a;
    const j = at[k] + b;
    const r = data[i] - a0;
    const g = data[i + 1] - a1;
    const l = data[i + 2] - a2;
    sumA += r * r;
    sumA += g * g;
    sumA += l * l;
    const s = data[j] - b0;
    const h = data[j + 1] - b1;
    const m = data[j + 2] - b2;
    sumB += s * s;
    sumB += h * h;
    sumB += m * m;
  }
  sums[0] = sumA;
  sums[1] = sumB;
}

/** How far `own` (the spot's ring, its mean taken out) is from the same of each of two places, as `spreads` adds up. */
function apart(
  data: Uint8ClampedArray | Float32Array,
  at: Int32Array,
  own: Float64Array,
  a: number,
  b: number,
) {
  const count = at.length;
  let [a0, a1, a2, b0, b1, b2] = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < count; k++) {
    const i = at[k] + a;
    const j = at[k] + b;
    a0 += data[i];
    a1 += data[i + 1];
    a2 += data[i + 2];
    b0 += data[j];
    b1 += data[j + 1];
    b2 += data[j + 2];
  }
  a0 /= count;
  a1 /= count;
  a2 /= count;
  b0 /= count;
  b1 /= count;
  b2 /= count;
  let [sumA, sumB] = [0, 0];
  for (let k = 0, c = 0; k < count; k++, c += 3) {
    const i = at[k] + a;
    const j = at[k] + b;
    const r = own[c] - (data[i] - a0);
    const g = own[c + 1] - (data[i + 1] - a1);
    const l = own[c + 2] - (data[i + 2] - a2);
    sumA += r * r;
    sumA += g * g;
    sumA += l * l;
    const s = own[c] - (data[j] - b0);
    const h = own[c + 1] - (data[j + 1] - b1);
    const m = own[c + 2] - (data[j + 2] - b2);
    sumB += s * s;
    sumB += h * h;
    sumB += m * m;
  }
  sums[0] = sumA;
  sums[1] = sumB;
}

/** A spot in a picture, and what it is judged by. */
type Spot = {
  picture: { width: number; height: number };
  /** 1 in the spot, over at least `bounds`, the smallest box with all of it. */
  hole: BoxValues<Uint8Array>;
  bounds: PixelBox;
  /** One brush away, its ring too. */
  reach: number;
  /** The pixels compared of the ring and of the inside, by number. */
  ring: Int32Array;
  inside: Int32Array;
};

/**
 * RGBA levels (0–255, unrounded) of a search's `samples` moved by each of
 * `places`, a place after the other, the first `count` of them.
 */
export type SampleReader = (
  places: readonly SpotPlace[],
  count: number,
) => Promise<Float32Array>;

/**
 * The search for one spot's source: the places all around judged first,
 * then those beside the best of them, to fall in step with a pattern.
 */
export class SpotSearch {
  /** The places all around that hold every sample, none of it the spot. Without one there is nothing to look at. */
  readonly around: readonly SpotPlace[];
  /** The pixels compared at every place, by number in the picture searched: the ring's, then the inside's. */
  readonly samples: Int32Array;
  /** The box with all of `samples`. */
  private readonly held: PixelBox;
  private best: SpotPlace | null = null;
  private bestScore = Number.POSITIVE_INFINITY;
  /** The spot's own ring, its mean taken out, and how busy it is. */
  private readonly own: Float64Array;
  private busy = 0;

  private constructor(private readonly spot: Spot) {
    const { ring, inside, reach, picture } = spot;
    this.samples = new Int32Array(ring.length + inside.length);
    this.samples.set(ring);
    this.samples.set(inside, ring.length);
    this.held = boxHolding(this.samples, picture.width);
    this.own = new Float64Array(ring.length * 3);
    this.around = DISTANCES.flatMap((distance) =>
      Array.from({ length: DIRECTIONS }, (_, d) => {
        const angle = (d / DIRECTIONS) * Math.PI * 2;
        return {
          dx: Math.round(Math.cos(angle) * distance * reach),
          dy: Math.round(Math.sin(angle) * distance * reach),
        };
      }),
    ).filter((place) => this.fits(place));
  }

  /**
   * For the spot where `hole` is 1 in a picture `width` × `height`, by a
   * brush `brush` pixels wide. Null without a spot, or a ring round it.
   */
  static of(
    hole: BoxValues<Uint8Array>,
    width: number,
    height: number,
    brush: number,
  ): SpotSearch | null {
    const within = boundsOf(hole.values, hole.box.width, hole.box.height);
    if (!within) return null;
    const bounds = {
      ...within,
      x: within.x + hole.box.x,
      y: within.y + hole.box.y,
    };
    const band = Math.max(3, Math.round(brush * 0.35));
    // None of the ring is farther out than the band.
    const box = clipBox(
      {
        x: bounds.x - band,
        y: bounds.y - band,
        width: bounds.width + 2 * band,
        height: bounds.height + 2 * band,
      },
      width,
      height,
    );
    if (!box) return null;
    const values = valuesIn(hole, box);
    const kinds = dilate(values, box.width, box.height, band);
    let near = 0;
    let filled = 0;
    for (let i = 0; i < kinds.length; i++) {
      near += kinds[i];
      filled += values[i];
      kinds[i] += values[i];
    }
    if (near === filled) return null;
    return new SpotSearch({
      picture: { width, height },
      hole: { box, values },
      bounds,
      reach: brush + band,
      ring: sampled(kinds, RING, near - filled, box, width),
      inside: sampled(kinds, INSIDE, filled, box, width),
    });
  }

  /** The most samples `bySamples` reads. */
  get mostRead(): number {
    const places = this.around.length + (2 * REFINE + 1) ** 2;
    return places * this.samples.length + this.spot.ring.length;
  }

  /** The best place, everything in the picture searched given. */
  within({ data }: Pixels | LevelPixels): SpotPlace | null {
    const { ring, inside, picture } = this.spot;
    const levels = {
      data,
      ring: ring.map((i) => i * 4),
      inside: inside.map((i) => i * 4),
    };
    const from = ({ dx, dy }: SpotPlace) => (dy * picture.width + dx) * 4;
    this.look(levels, 0);
    this.judge(this.around, levels, from);
    this.judge(this.beside(), levels, from);
    return this.best;
  }

  /** The same place, only its samples read: all around at once, then beside the best. */
  async bySamples(read: SampleReader): Promise<SpotPlace | null> {
    const { around, samples } = this;
    if (!around.length) return null;
    const each = samples.length;
    const at = Int32Array.from({ length: each }, (_, k) => k * 4);
    const ring = at.subarray(0, this.spot.ring.length);
    const inside = at.subarray(ring.length);
    const from = (_: SpotPlace, i: number) => i * each * 4;
    // The spot's own place comes last, its ring alone.
    const own = around.length * each;
    const all = await read([...around, { dx: 0, dy: 0 }], own + ring.length);
    this.look({ data: all, ring, inside }, own * 4);
    this.judge(around, { data: all, ring, inside }, from);
    const beside = this.beside();
    if (!beside.length) return this.best;
    const data = await read(beside, beside.length * each);
    this.judge(beside, { data, ring, inside }, from);
    return this.best;
  }

  /** Whether a copy from there comes from the picture, and from outside the spot. */
  private fits({ dx, dy }: SpotPlace): boolean {
    const { held } = this;
    const { picture, bounds, hole, inside } = this.spot;
    const { width, height } = picture;
    if (
      held.x + dx < 0 ||
      held.y + dy < 0 ||
      held.x + held.width + dx > width ||
      held.y + held.height + dy > height
    ) {
      return false;
    }
    if (Math.abs(dx) >= bounds.width || Math.abs(dy) >= bounds.height) {
      return true;
    }
    const { box, values } = hole;
    for (let k = 0; k < inside.length; k++) {
      const column = inside[k] % width;
      const x = column + dx - box.x;
      const y = (inside[k] - column) / width + dy - box.y;
      if (x < 0 || y < 0 || x >= box.width || y >= box.height) continue;
      if (values[y * box.width + x]) return false;
    }
    return true;
  }

  /** The places beside the best one that fit; none when there is none. */
  private beside(): SpotPlace[] {
    const { best } = this;
    if (!best) return [];
    const side = 2 * REFINE + 1;
    return Array.from({ length: side ** 2 }, (_, i) => ({
      dx: best.dx + (i % side) - REFINE,
      dy: best.dy + Math.floor(i / side) - REFINE,
    })).filter((place) => this.fits(place));
  }

  /** Looks at the ring round the spot itself, `from` on in the levels. */
  private look({ data, ring }: Levels, from: number) {
    const mean = [0, 0, 0];
    for (const i of ring) {
      for (let c = 0; c < 3; c++) mean[c] += data[i + from + c];
    }
    for (let c = 0; c < 3; c++) mean[c] /= ring.length;
    let busy = 0;
    for (let k = 0; k < this.own.length; k++) {
      const c = k % 3;
      const value = data[ring[(k - c) / 3] + from + c] - mean[c];
      this.own[k] = value;
      busy += value * value;
    }
    this.busy = Math.sqrt(busy / ring.length / 3);
  }

  /**
   * Judges how well copying from each of `places` would fit, the i-th
   * `from(place, i)` on in the levels; the best is kept, if better than
   * the best before.
   */
  private judge(
    places: readonly SpotPlace[],
    { data, ring, inside }: Levels,
    from: (place: SpotPlace, i: number) => number,
  ) {
    // Two side by side: a processor adds up both in little more than the
    // time of one. The last of an odd number goes beside itself.
    for (let i = 0; i < places.length; i += 2) {
      const j = Math.min(i + 1, places.length - 1);
      const a = from(places[i], i);
      const b = from(places[j], j);
      spreads(data, inside, a, b);
      const [insideA, insideB] = sums;
      apart(data, ring, this.own, a, b);
      const [ringA, ringB] = sums;
      this.consider(places[i], insideA, ringA);
      if (j > i) this.consider(places[j], insideB, ringB);
    }
  }

  private consider(place: SpotPlace, insideSum: number, ringSum: number) {
    const { ring, inside, reach } = this.spot;
    // How busy the copied inside is, against the ring.
    const spread = Math.sqrt(insideSum / inside.length / 3);
    // How alike the rings are, their mean colors taken out.
    const texture = ringSum / (ring.length * 3);
    const far = Math.hypot(place.dx, place.dy) / reach;
    const score = (texture + (spread - this.busy) ** 2) * (1 + 0.05 * far);
    if (score < this.bestScore) {
      this.bestScore = score;
      this.best = place;
    }
  }
}

/**
 * The offset, in whole pixels, a spot-healing stroke copies from: added to
 * a pixel of the spot, it gives the pixel copied. `picture` holds the spot
 * and room around it; `hole` marks the spot (1 inside); `brush` is the
 * brush diameter in pixels. Null when no place nearby fits.
 */
export function spotOffset(
  picture: Pixels | LevelPixels,
  hole: Uint8Array,
  brush: number,
): SpotPlace | null {
  const { width, height } = picture;
  const box = { x: 0, y: 0, width, height };
  const search = SpotSearch.of({ box, values: hole }, width, height, brush);
  return search?.within(picture) ?? null;
}
