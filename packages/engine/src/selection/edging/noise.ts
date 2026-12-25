import type { Size } from '../../core/types';
import type { ReadPixels, Steps } from './plane';

/*
 * How much of a photo is only noise, by how bright it is: read from where
 * the photo is evenest, since what is there is the camera's and not the
 * scene's. An edge found again puts lines on the photo's own pixels, and a
 * pixel off by its noise comes out as so much more or less of the thing:
 * how much, these numbers say (`quiet.ts`).
 */

/** A photo's noise: at each brightness (0–1, rising), how far its colors are off, and how alike. */
export type PhotoNoise = {
  lights: number[];
  /** Six a brightness, of colors 0–1: red by red, by green, by blue, green by green, by blue, blue by blue. */
  spreads: number[];
};

/** What none was read of. */
export const NO_NOISE: PhotoNoise = { lights: [], spreads: [] };

/** The noise left of it in a picture made `by` its size (no more than 1): as many pixels made one have less. */
export const lessNoise = (
  { lights, spreads }: PhotoNoise,
  by: number,
): PhotoNoise =>
  by < 1
    ? { lights, spreads: spreads.map((value) => value * by * by) }
    : { lights, spreads };

/** Pixels a side of the pieces it is told by. */
const PIECE = 8;
const IN_PIECE = PIECE * PIECE;
/** What a piece's mean and slopes don't say. */
const FREE = IN_PIECE - 3;
/** At most this many squares of the photo are read, this many pixels a side. */
const MOST = 48;
const SQUARE = 256;
/** Kinds of brightness, and how many pieces of one tell anything. */
const LIGHTS = 12;
const ENOUGH = 60;
/** The evenest this share of them. */
const EVENEST = 0.1;
/** The share of a piece's values all black or all white it may have. */
const CUT = 0.02;
/** A brighter part has at most this much more of it than the darker ones: more is the scene. */
const MORE = 2;
const AND = 1 / 255;

/** The slope along a piece, of a length of 1. */
const SLOPE = (() => {
  const off = Array.from({ length: PIECE }, (_, i) => i - (PIECE - 1) / 2);
  const long = Math.sqrt(PIECE * off.reduce((sum, d) => sum + d * d, 0));
  return Float64Array.from(off, (d) => d / long);
})();

/** What was told of the pieces of one brightness: how far off, then the six. */
type Pieces = { off: number[]; six: number[] };

/** Tells the noise of every whole piece in a box of a picture (straight RGBA). */
function look(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  found: Pieces[],
) {
  const most = CUT * IN_PIECE * 3;
  for (let top = 0; top + PIECE <= height; top += PIECE) {
    for (let left = 0; left + PIECE <= width; left += PIECE) {
      let [r, g, b] = [0, 0, 0];
      let [rx, gx, bx, ry, gy, by] = [0, 0, 0, 0, 0, 0];
      let [rr, rg, rb, gg, gb, bb] = [0, 0, 0, 0, 0, 0];
      let cut = 0;
      for (let y = 0; y < PIECE; y++) {
        const down = SLOPE[y];
        let i = ((top + y) * width + left) * 4;
        for (let x = 0; x < PIECE; x++, i += 4) {
          const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
          if (red <= 1 || red >= 254) cut++;
          if (green <= 1 || green >= 254) cut++;
          if (blue <= 1 || blue >= 254) cut++;
          r += red;
          g += green;
          b += blue;
          const across = SLOPE[x];
          rx += red * across;
          gx += green * across;
          bx += blue * across;
          ry += red * down;
          gy += green * down;
          by += blue * down;
          rr += red * red;
          rg += red * green;
          rb += red * blue;
          gg += green * green;
          gb += green * blue;
          bb += blue * blue;
        }
      }
      if (cut > most) continue;
      const light = (r + g + b) / (3 * 255 * IN_PIECE);
      const at = found[Math.min(LIGHTS - 1, Math.floor(light * LIGHTS))];
      const six = [
        rr - (r * r) / IN_PIECE - rx * rx - ry * ry,
        rg - (r * g) / IN_PIECE - rx * gx - ry * gy,
        rb - (r * b) / IN_PIECE - rx * bx - ry * by,
        gg - (g * g) / IN_PIECE - gx * gx - gy * gy,
        gb - (g * b) / IN_PIECE - gx * bx - gy * by,
        bb - (b * b) / IN_PIECE - bx * bx - by * by,
      ];
      at.off.push(six[0] + six[3] + six[5]);
      at.six.push(...six);
    }
  }
}

/** The value under which a share of them are, between two where it falls between. */
function under(values: number[], share: number): number {
  const sorted = Float64Array.from(values).sort();
  const at = share * (sorted.length - 1);
  const low = Math.floor(at);
  const next = Math.min(sorted.length - 1, low + 1);
  return sorted[low] + (sorted[next] - sorted[low]) * (at - low);
}

/** The noise of a photo, read from squares of it spread evenly; one at a time. */
export function* noiseOf(
  { width, height }: Size,
  read: ReadPixels,
): Steps<PhotoNoise> {
  const found = Array.from(
    { length: LIGHTS },
    (): Pieces => ({ off: [], six: [] }),
  );
  const apart = Math.max(
    1,
    Math.ceil(Math.sqrt((width * height) / (MOST * SQUARE * SQUARE))),
  );
  for (let y = 0; y < height; y += SQUARE * apart) {
    for (let x = 0; x < width; x += SQUARE * apart) {
      const box = {
        x,
        y,
        width: Math.min(SQUARE, width - x),
        height: Math.min(SQUARE, height - y),
      };
      // Cut at the photo's side it is one more of them, unless it is all there is.
      if (
        apart > 1 &&
        ((box.width < SQUARE && x > 0) || (box.height < SQUARE && y > 0))
      ) {
        continue;
      }
      look(read(box), box.width, box.height, found);
      yield;
    }
  }
  const noise: PhotoNoise = { lights: [], spreads: [] };
  let least = Number.POSITIVE_INFINITY;
  found.forEach(({ off, six }, light) => {
    if (off.length < ENOUGH) return;
    const even = under(off, EVENEST);
    const sums = [0, 0, 0, 0, 0, 0];
    let many = 0;
    off.forEach((value, i) => {
      if (value > even) return;
      many++;
      for (let c = 0; c < 6; c++) sums[c] += six[i * 6 + c];
    });
    const spreads = sums.map((sum) => sum / (many * FREE * 255 * 255));
    // What is even to the last bit may come out a hair under nothing.
    const far = Math.sqrt(
      Math.max(0, spreads[0] + spreads[3] + spreads[5]) / 3,
    );
    const most = Number.isFinite(least) ? MORE * least + AND : far;
    const by = far > most ? (most / far) ** 2 : 1;
    least = Math.min(least, far, most);
    noise.lights.push((light + 0.5) / LIGHTS);
    noise.spreads.push(...spreads.map((value) => value * by));
  });
  return noise;
}

/** A photo's noise by how bright a pixel is, a byte, ready to be looked up. */
export type NoiseTable = {
  /** Six numbers a byte, as `PhotoNoise.spreads`. */
  spreads: Float64Array;
};

/** The same, looked up by brightness, in a picture made `by` its size. Null where there is none. */
export function noiseTable(photo: PhotoNoise, by = 1): NoiseTable | null {
  const { lights, spreads } = lessNoise(photo, by);
  // None but what adding up leaves.
  if (!spreads.some((value) => value > 1e-12)) return null;
  const table = new Float64Array(256 * 6);
  let next = 0;
  for (let value = 0; value < 256; value++) {
    const light = value / 255;
    while (next < lights.length && lights[next] < light) next++;
    const [a, b] = [Math.max(0, next - 1), Math.min(lights.length - 1, next)];
    const share = b > a ? (light - lights[a]) / (lights[b] - lights[a]) : 0;
    for (let c = 0; c < 6; c++) {
      const from = spreads[a * 6 + c];
      table[value * 6 + c] = from + (spreads[b * 6 + c] - from) * share;
    }
  }
  return { spreads: table };
}
