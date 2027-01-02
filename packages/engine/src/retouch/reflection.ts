import { toLinearSigned, toSrgbSigned } from '../core/color/color-space';
import { boxBlur } from '../core/pixels/box-blur';
import type { LevelPixels } from './pixels';

/*
 * A reflection in a glass taken off what is behind it. Light adds: the
 * picture is the scene and, over it, what the glass shows, which is out of
 * focus when the scene is in it. So where the picture changes softly the
 * change is the reflection's, and where it changes sharply it isn't known
 * whose it is. What is taken away changes as the soft places round each
 * place do, is nothing at the edge of the area, and is never more light
 * than the darkest thing near by has. It is soft, so it is worked out on a
 * small copy and taken off the picture at its own size, whose detail stays.
 * Of a scene out of focus itself it can't be told apart. Pure.
 */

/** The longer side it is worked out at. */
const SIDE = 384;
/** Fine texture is no edge: gone over by the middle of each 7 × 7 pixels first. */
const MIDDLE = 3;
/** The edges of a copy are looked for after this much softening, and compared with those after the second. */
const FINE = 0.7;
const COARSE = 5;
/** How many times the fine edges are over the soft ones: under the first a place is soft, from the second it is sharp. */
const SOFT_TO = 1.2;
const SHARP_FROM = 2;
/** Where nothing near is soft, what is taken away changes as little as it can: this much of a soft place's say. */
const LEAST = 0.01;
/** The darkest place near by is looked for this far each way. */
const DARKEST = 6;
/** How far the soft places say how it goes on over what is sharp between them. */
const GOES_ON = 9;
const TURNS = 250;
/** Goes past the mean by this much each turn: there in far fewer. */
const PUSH = 1.9;

type Plane = { width: number; height: number; data: Float32Array };

const luma = (data: Float32Array, p: number) =>
  0.2126 * data[p * 3] + 0.7152 * data[p * 3 + 1] + 0.0722 * data[p * 3 + 2];

/** Linear light of a small copy, and how much of each of its pixels is in the hole. */
function smallCopy(
  { width, height, data }: LevelPixels,
  hole: Uint8Array,
): Plane & { inside: Uint8Array } {
  const by = Math.min(1, SIDE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * by));
  const h = Math.max(1, Math.round(height * by));
  const out = new Float32Array(w * h * 3);
  const weight = new Float32Array(w * h);
  const inside = new Uint8Array(w * h);
  for (let y = 0; y < height; y++) {
    const row = Math.min(h - 1, Math.floor(((y + 0.5) * h) / height)) * w;
    for (let x = 0; x < width; x++) {
      const at = row + Math.min(w - 1, Math.floor(((x + 0.5) * w) / width));
      const p = y * width + x;
      if (hole[p]) inside[at] = 1;
      weight[at]++;
      for (let c = 0; c < 3; c++) {
        out[at * 3 + c] += toLinearSigned(data[p * 4 + c] / 255);
      }
    }
  }
  for (let p = 0; p < weight.length; p++) {
    for (let c = 0; c < 3; c++) out[p * 3 + c] /= weight[p] || 1;
  }
  return { width: w, height: h, data: out, inside };
}

/** Each value the middle one of those `MIDDLE` round it. */
function middles({ width, height, data }: Plane): Plane {
  const out = new Float32Array(data.length);
  const side = MIDDLE * 2 + 1;
  const near = new Float32Array(side * side);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < 3; c++) {
        let n = 0;
        for (let j = -MIDDLE; j <= MIDDLE; j++) {
          const row = Math.min(height - 1, Math.max(0, y + j)) * width;
          for (let i = -MIDDLE; i <= MIDDLE; i++) {
            const at = row + Math.min(width - 1, Math.max(0, x + i));
            near[n++] = data[at * 3 + c];
          }
        }
        near.sort();
        out[(y * width + x) * 3 + c] = near[n >> 1];
      }
    }
  }
  return { width, height, data: out };
}

/**
 * The most that can have been laid over each pixel: the scene behind has
 * light of its own, none of it below nothing, so a soft thing over it is no
 * lighter than the darkest place near by.
 */
function mostOver({ width, height, data }: Plane): Plane {
  const pass = (
    from: Float32Array,
    along: number,
    count: number,
    other: number,
    turn: number,
  ) => {
    const out = new Float32Array(from.length);
    for (let j = 0; j < other; j++) {
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < 3; c++) {
          let least = Number.POSITIVE_INFINITY;
          for (
            let k = Math.max(0, i - DARKEST);
            k <= Math.min(count - 1, i + DARKEST);
            k++
          ) {
            least = Math.min(least, from[(j * turn + k * along) * 3 + c]);
          }
          out[(j * turn + i * along) * 3 + c] = Math.max(0, least);
        }
      }
    }
    return out;
  };
  const least = pass(
    pass(data, 1, width, height, width),
    width,
    height,
    width,
    1,
  );
  boxBlur(least, width, height, DARKEST / 2, 3);
  return { width, height, data: least };
}

/** How sharply each pixel changes, 0 (a soft place) to 1. */
function sharpness({ width, height, data }: Plane): Float32Array {
  const count = width * height;
  const light = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    light[p] = toSrgbSigned(Math.min(1, Math.max(0, luma(data, p))));
  }
  const edges = (soft: number) => {
    const of = light.slice();
    boxBlur(of, width, height, soft, 1);
    const out = new Float32Array(count);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const dx = of[x < width - 1 ? p + 1 : p] - of[x ? p - 1 : p];
        const dy = of[y < height - 1 ? p + width : p] - of[y ? p - width : p];
        out[p] = (dx * dx + dy * dy) / 4;
      }
    }
    return out;
  };
  const fine = edges(FINE);
  boxBlur(fine, width, height, COARSE, 1);
  const coarse = edges(COARSE);
  return Float32Array.from(fine, (value, p) => {
    const over = (value + 1e-7) / (coarse[p] + 1e-7);
    const t = Math.min(
      1,
      Math.max(0, (over - SOFT_TO) / (SHARP_FROM - SOFT_TO)),
    );
    return t * t * (3 - 2 * t);
  });
}

/**
 * What the glass shows: inside, a picture that changes as `from` does
 * where that is soft, of no more light than `most`; nothing outside. Least
 * squares, every other pixel at a time (Gauss–Seidel, pushed).
 */
function shownOver(
  from: Plane,
  sharp: Float32Array,
  inside: Uint8Array,
  most: Plane,
): Plane {
  const { width, height, data } = from;
  const count = width * height;
  // How much the step to the right and down has to say, and what it says.
  const right = new Float32Array(count);
  const down = new Float32Array(count);
  const sums = new Float32Array(count);
  const rest = new Float32Array(count * 3);
  for (const [say, next, across] of [
    [right, 1, true],
    [down, width, false],
  ] as const) {
    const isLast = (p: number) =>
      across ? p % width === width - 1 : p >= count - width;
    const soft = new Float32Array(count);
    const change = new Float32Array(count * 3);
    for (let p = 0; p < count; p++) {
      if (isLast(p)) continue;
      const q = p + next;
      soft[p] = 1 - Math.max(sharp[p], sharp[q]);
      for (let c = 0; c < 3; c++) {
        change[p * 3 + c] = (data[q * 3 + c] - data[p * 3 + c]) * soft[p];
      }
    }
    // Over what is sharp it goes on as in the soft places round it, and
    // what of an edge was taken for soft, this way and back, is nothing.
    boxBlur(soft, width, height, GOES_ON, 1);
    boxBlur(change, width, height, GOES_ON, 3);
    for (let p = 0; p < count; p++) {
      if (isLast(p)) continue;
      const q = p + next;
      say[p] = soft[p] + LEAST;
      sums[p] += say[p];
      sums[q] += say[p];
      for (let c = 0; c < 3; c++) {
        const by = change[p * 3 + c];
        rest[q * 3 + c] += by;
        rest[p * 3 + c] -= by;
      }
    }
  }
  const halves: [number[], number[]] = [[], []];
  for (let p = 0; p < count; p++) {
    if (inside[p]) halves[((p % width) + Math.floor(p / width)) % 2].push(p);
  }
  const out = new Float32Array(count * 3);
  for (let turn = 0; turn < TURNS; turn++) {
    for (const half of halves) {
      for (const p of half) {
        const x = p % width;
        for (let c = 0; c < 3; c++) {
          let sum = rest[p * 3 + c];
          if (x) sum += right[p - 1] * out[(p - 1) * 3 + c];
          if (x < width - 1) sum += right[p] * out[(p + 1) * 3 + c];
          if (p >= width) sum += down[p - width] * out[(p - width) * 3 + c];
          if (p < count - width) sum += down[p] * out[(p + width) * 3 + c];
          const was = out[p * 3 + c];
          out[p * 3 + c] = Math.min(
            most.data[p * 3 + c],
            Math.max(0, was + PUSH * (sum / sums[p] - was)),
          );
        }
      }
    }
  }
  return { width, height, data: out };
}

/** With nothing of its edge in the picture there is nothing to start from: the least there is, is none. */
function fromLeast({ data }: Plane, inside: Uint8Array) {
  if (inside.includes(0)) return;
  for (let c = 0; c < 3; c++) {
    const all: number[] = [];
    for (let p = 0; p < inside.length; p++) all.push(data[p * 3 + c]);
    all.sort((a, b) => a - b);
    const least = all[Math.floor(all.length * 0.01)];
    for (let p = 0; p < inside.length; p++) data[p * 3 + c] -= least;
  }
}

/**
 * `around` with the reflection over `hole` (1s) taken off, `amount` of it
 * (0–1). Outside the hole nothing changes.
 */
export function withoutReflection(
  around: LevelPixels,
  hole: Uint8Array,
  amount: number,
): LevelPixels {
  const { width, height } = around;
  const data = around.data.slice();
  if (amount <= 0 || !hole.includes(1)) return { width, height, data };
  const { inside, ...small } = smallCopy(around, hole);
  const even = middles(small);
  const most = mostOver(small);
  const over = shownOver(even, sharpness(even), inside, most);
  fromLeast(over, inside);
  for (let i = 0; i < over.data.length; i++) {
    over.data[i] = Math.min(most.data[i], amount * over.data[i]);
  }
  for (let y = 0; y < height; y++) {
    const fy = Math.min(
      over.height - 1,
      Math.max(0, ((y + 0.5) * over.height) / height - 0.5),
    );
    const y0 = Math.floor(fy);
    const y1 = Math.min(over.height - 1, y0 + 1);
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!hole[p]) continue;
      const fx = Math.min(
        over.width - 1,
        Math.max(0, ((x + 0.5) * over.width) / width - 0.5),
      );
      const x0 = Math.floor(fx);
      const x1 = Math.min(over.width - 1, x0 + 1);
      const at = (i: number, j: number, c: number) =>
        Math.max(0, over.data[(j * over.width + i) * 3 + c]);
      for (let c = 0; c < 3; c++) {
        const top = at(x0, y0, c) + (at(x1, y0, c) - at(x0, y0, c)) * (fx - x0);
        const low = at(x0, y1, c) + (at(x1, y1, c) - at(x0, y1, c)) * (fx - x0);
        const take = top + (low - top) * (fy - y0);
        if (!take) continue;
        const was = toLinearSigned(data[p * 4 + c] / 255);
        // Never below nothing, and no darker than it was there already.
        data[p * 4 + c] =
          255 * toSrgbSigned(Math.max(Math.min(was, 0), was - take));
      }
    }
  }
  return { width, height, data };
}
