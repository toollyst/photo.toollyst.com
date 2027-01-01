/*
 * Whether two pictures are the same one, kept twice: made smaller or
 * packed again, not merely alike. Each is read once, small and gray. Its
 * hash says who may be alike, among as many as there are; the two gray
 * pictures, laid on each other, say whether they are. A burst's next shot
 * is no copy: something moved in it, if only a leaf. Pure.
 */

/** A picture read to be compared: gray, at most `SAME_SIDE` long, and its hash. */
export type SmallLook = {
  gray: Uint8Array;
  width: number;
  height: number;
  /** 63 bits, in two whole numbers. */
  hash: readonly [number, number];
};

export const SAME_SIDE = 192;

/**
 * Each new pixel of a side: the old ones it is made of, and how much of
 * each, less the farther from its middle. Two sizes of one picture stay on
 * each other so, which a plain average of whole pixels doesn't keep.
 */
function shares(from: number, to: number) {
  const starts = new Int32Array(to + 1);
  const at: number[] = [];
  const share: number[] = [];
  const reach = Math.max(1, from / to);
  for (let n = 0; n < to; n++) {
    starts[n] = at.length;
    const middle = ((n + 0.5) * from) / to - 0.5;
    const first = Math.max(0, Math.ceil(middle - reach));
    const last = Math.min(from - 1, Math.floor(middle + reach));
    let sum = 0;
    for (let i = first; i <= last; i++) sum += reach - Math.abs(i - middle);
    for (let i = first; i <= last; i++) {
      at.push(i);
      share.push((reach - Math.abs(i - middle)) / sum);
    }
  }
  starts[to] = at.length;
  return { starts, at, share };
}

/** One plane made another size. */
function resized(
  plane: ArrayLike<number>,
  width: number,
  height: number,
  toWidth: number,
  toHeight: number,
): Float32Array {
  const across = shares(width, toWidth);
  const down = shares(height, toHeight);
  const rows = new Float32Array(toWidth * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < toWidth; x++) {
      let sum = 0;
      for (let i = across.starts[x]; i < across.starts[x + 1]; i++) {
        sum += plane[y * width + across.at[i]] * across.share[i];
      }
      rows[y * toWidth + x] = sum;
    }
  }
  const out = new Float32Array(toWidth * toHeight);
  for (let y = 0; y < toHeight; y++) {
    for (let i = down.starts[y]; i < down.starts[y + 1]; i++) {
      const from = down.at[i] * toWidth;
      const share = down.share[i];
      for (let x = 0; x < toWidth; x++) {
        out[y * toWidth + x] += rows[from + x] * share;
      }
    }
  }
  return out;
}

/** The side the hash is read at, and how many waves each way it has. */
const HASH_SIDE = 32;
const WAVES = 8;

const waves = Array.from({ length: WAVES }, (_, wave) =>
  Float64Array.from({ length: HASH_SIDE }, (_, at) =>
    Math.cos((Math.PI * (2 * at + 1) * wave) / (2 * HASH_SIDE)),
  ),
);

/** Which of its slow waves are more than most: kept by another size and packing. */
function hashOf(
  gray: ArrayLike<number>,
  width: number,
  height: number,
): [number, number] {
  const small = resized(gray, width, height, HASH_SIDE, HASH_SIDE);
  const found: number[] = [];
  for (let v = 0; v < WAVES; v++) {
    for (let u = 0; u < WAVES; u++) {
      if (!u && !v) continue;
      let sum = 0;
      for (let y = 0; y < HASH_SIDE; y++) {
        for (let x = 0; x < HASH_SIDE; x++) {
          sum += small[y * HASH_SIDE + x] * waves[u][x] * waves[v][y];
        }
      }
      found.push(sum);
    }
  }
  const middle = [...found].sort((a, b) => a - b)[found.length >> 1];
  const hash: [number, number] = [0, 0];
  found.forEach((each, n) => {
    if (each > middle) hash[n >> 5] |= 1 << (n & 31);
  });
  return [hash[0] >>> 0, hash[1] >>> 0];
}

/**
 * A picture read small (`data`: RGBA). `longest` is how long the photo
 * itself is: one that has few pixels is read smaller than it is, so its
 * packing says little.
 */
export function smallLook(
  data: ArrayLike<number>,
  width: number,
  height: number,
  longest = Math.max(width, height),
): SmallLook {
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const at = i * 4;
    // What is clear is white, as on a page.
    const clear = 255 - data[at + 3];
    gray[i] =
      (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]) *
        (data[at + 3] / 255) +
      clear;
  }
  const long = Math.max(width, height);
  const side = Math.min(SAME_SIDE, long, Math.max(16, longest / 2));
  const [toWidth, toHeight] = [width, height].map((each) =>
    Math.max(1, Math.round((each * side) / long)),
  );
  const small = resized(gray, width, height, toWidth, toHeight);
  return {
    gray: Uint8Array.from(small, Math.round),
    width: toWidth,
    height: toHeight,
    hash: hashOf(small, toWidth, toHeight),
  };
}

function bits(value: number): number {
  let n = value - ((value >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return Math.imul((n + (n >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/** Hashes this many bits apart are of pictures that may be one. */
const MAY_BE = 7;

/**
 * The pairs of pictures whose hashes are nearly one, by their place, the
 * first before the second. Hashes that near have one of their eight bytes
 * in common, so only those that do are compared. A step every while.
 */
export function* alikeHashes(
  hashes: readonly (readonly [number, number])[],
): Generator<void, [number, number][]> {
  const pairs: [number, number][] = [];
  for (let byte = 0; byte < 8; byte++) {
    const of = (hash: readonly [number, number], n: number) =>
      (hash[n >> 2] >>> ((n & 3) * 8)) & 255;
    const same = new Map<number, number[]>();
    hashes.forEach((hash, n) => {
      const key = of(hash, byte);
      const there = same.get(key);
      if (there) there.push(n);
      else same.set(key, [n]);
    });
    let done = 0;
    for (const places of same.values()) {
      for (let i = 0; i < places.length; i++) {
        const a = hashes[places[i]];
        for (let j = i + 1; j < places.length; j++) {
          const b = hashes[places[j]];
          const apart = bits(a[0] ^ b[0]) + bits(a[1] ^ b[1]);
          if (apart > MAY_BE) continue;
          // Found by an earlier byte already.
          let n = 0;
          while (of(a, n) !== of(b, n)) n++;
          if (n === byte) pairs.push([places[i], places[j]]);
        }
        done += places.length - i;
        if (done < 20_000) continue;
        done = 0;
        yield;
      }
    }
  }
  return pairs;
}

/** Both are compared smaller than they were read: how sharp each was made says less. */
const SMALLER = 2 / 3;
/** The parts they are compared by, pixels a side. */
const PART = 8;
/** A part with less than this much in it is plain: its noise says nothing. */
const PLAIN = 8;
/** How much of what is in a part may be another, and by how much (of 255). */
const OTHER = 0.5;
const OTHER_BY = 8;
/** How much one may be the longer for its height. */
const SHAPE = 0.025;

/** Whether two pictures read small are one picture. */
export function isSamePicture(a: SmallLook, b: SmallLook): boolean {
  const shape = (a.width * b.height) / (a.height * b.width);
  if (Math.abs(shape - 1) > SHAPE) return false;
  const small = a.width * a.height <= b.width * b.height ? a : b;
  const [width, height] = [small.width, small.height].map((each) =>
    Math.max(1, Math.round(each * SMALLER)),
  );
  const [one, other] = [a, b].map((each) =>
    resized(each.gray, each.width, each.height, width, height),
  );
  const count = one.length;
  let [meanOne, meanOther] = [0, 0];
  for (let i = 0; i < count; i++) {
    meanOne += one[i] / count;
    meanOther += other[i] / count;
  }
  let [both, own] = [0, 0];
  for (let i = 0; i < count; i++) {
    both += (one[i] - meanOne) * (other[i] - meanOther);
    own += (other[i] - meanOther) ** 2;
  }
  // A little lighter or flatter, as another profile makes it, is the same.
  const gain = own ? both / own : 1;
  const lift = meanOne - gain * meanOther;
  if (gain < 0.8 || gain > 1.25 || Math.abs(meanOne - meanOther) > 12) {
    return false;
  }
  const across = Math.max(1, Math.floor(width / PART));
  const down = Math.max(1, Math.floor(height / PART));
  for (let row = 0; row < down; row++) {
    const [top, bottom] = [row, row + 1].map((n) =>
      Math.round((n * height) / down),
    );
    for (let column = 0; column < across; column++) {
      const [left, right] = [column, column + 1].map((n) =>
        Math.round((n * width) / across),
      );
      let [sum, squares, apart, size] = [0, 0, 0, 0];
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) {
          const at = y * width + x;
          const value = one[at];
          sum += value;
          squares += value * value;
          apart += (value - gain * other[at] - lift) ** 2;
          size++;
        }
      }
      const within = squares / size - (sum / size) ** 2;
      const by = Math.sqrt(apart / size);
      if (by > OTHER_BY || by / Math.sqrt(within + PLAIN ** 2) > OTHER) {
        return false;
      }
    }
  }
  return true;
}
