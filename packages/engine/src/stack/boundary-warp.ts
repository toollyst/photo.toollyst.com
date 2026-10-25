import { largestBox, likeData, type StitchPixels } from './panorama';

/*
 * Lightroom's Boundary Warp: a stitched panorama's ragged edge bent out to
 * its rectangle, so cropping it loses little or nothing. Each column is
 * stretched from where the picture starts and ends in it to the full
 * height, then each row likewise across; how far is `amount`. The edges are
 * smoothed so straight lines bend gently, and kept inside the picture so
 * the stretch never pulls in the clear. Pure.
 */

/** Alpha from which a pixel counts as picture. */
const COVERED = 128;
/** How far the edges are smoothed: a share of the side. */
const SMOOTH = 0.04;
/** A line the picture covers less of than this share is a sliver: it follows its neighbours. */
const CORE = 0.3;

type Line = {
  /** Lines across, and pixels along each. */
  count: number;
  length: number;
  /** The byte of pixel `k` along line `line`. */
  at: (line: number, k: number) => number;
};

const columns = ({ width, height }: StitchPixels): Line => ({
  count: width,
  length: height,
  at: (line, k) => (k * width + line) * 4,
});

const rows = ({ width, height }: StitchPixels): Line => ({
  count: height,
  length: width,
  at: (line, k) => (line * width + k) * 4,
});

/** The running max (or min) of `values` over `radius` each way. */
function extreme(values: Float64Array, radius: number, most: boolean) {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let best = values[i];
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length - 1, i + radius);
    for (let j = from; j <= to; j++) {
      best = most ? Math.max(best, values[j]) : Math.min(best, values[j]);
    }
    out[i] = best;
  }
  return out;
}

function mean(values: Float64Array, radius: number) {
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const from = Math.max(0, i - radius);
    const to = Math.min(values.length - 1, i + radius);
    let sum = 0;
    for (let j = from; j <= to; j++) sum += values[j];
    out[i] = sum / (to - from + 1);
  }
  return out;
}

/**
 * Where the picture starts and ends along each line, smoothed and never
 * outside it; slivers take their neighbours'. Null when no line is more
 * than a sliver.
 */
function edges(data: ArrayLike<number>, line: Line) {
  const start = new Float64Array(line.count);
  const end = new Float64Array(line.count);
  const valid = new Uint8Array(line.count);
  for (let i = 0; i < line.count; i++) {
    let first = -1;
    let last = -1;
    for (let k = 0; k < line.length; k++) {
      if (data[line.at(i, k) + 3] < COVERED) continue;
      if (first < 0) first = k;
      last = k;
    }
    if (first < 0 || last - first + 1 < CORE * line.length) continue;
    start[i] = first;
    end[i] = last;
    valid[i] = 1;
  }
  const firstValid = valid.indexOf(1);
  if (firstValid < 0) return null;
  // Slivers carry the nearest line's edges, from the left and then back.
  let from = firstValid;
  for (let i = 0; i < line.count; i++) {
    if (valid[i]) from = i;
    else {
      start[i] = start[from];
      end[i] = end[from];
    }
  }
  for (let i = firstValid - 1; i >= 0; i--) {
    start[i] = start[firstValid];
    end[i] = end[firstValid];
  }
  // The max (min) first, so the smoothed edge stays inside the picture.
  const radius = Math.max(1, Math.round(line.count * SMOOTH));
  return {
    start: mean(extreme(start, radius, true), radius),
    end: mean(extreme(end, radius, false), radius),
  };
}

/** Each line of `pixels` stretched so its picture runs `amount` of the way to both ends. */
function stretch<T extends StitchPixels>(
  pixels: T,
  line: Line,
  amount: number,
): T {
  const { data } = pixels;
  const found = edges(data, line);
  if (!found) return pixels;
  const out = likeData(pixels, data.length);
  const last = line.length - 1;
  for (let i = 0; i < line.count; i++) {
    const a = found.start[i];
    const b = found.end[i];
    for (let k = 0; k < line.length; k++) {
      const filled = a + (last > 0 ? (k / last) * (b - a) : 0);
      const s = Math.max(0, Math.min(last, k + (filled - k) * amount));
      const k0 = Math.floor(s);
      const k1 = Math.min(last, k0 + 1);
      const t = s - k0;
      const p0 = line.at(i, k0);
      const p1 = line.at(i, k1);
      // Weighted by alpha, so the clear brings no black in.
      const w0 = data[p0 + 3] * (1 - t);
      const w1 = data[p1 + 3] * t;
      const alpha = w0 + w1;
      const to = line.at(i, k);
      if (alpha <= 0) continue;
      for (let c = 0; c < 3; c++) {
        out[to + c] = (data[p0 + c] * w0 + data[p1 + c] * w1) / alpha;
      }
      out[to + 3] = alpha;
    }
  }
  return { data: out, width: pixels.width, height: pixels.height } as T;
}

/**
 * The panorama with its edge warped `amount` (0–1) of the way out to its
 * rectangle: columns, then rows. 1 leaves little or no clear.
 */
export function boundaryWarp<T extends StitchPixels>(
  pixels: T,
  amount: number,
): T {
  const k = Math.max(0, Math.min(1, amount));
  if (k <= 0) return pixels;
  const tall = stretch(pixels, columns(pixels), k);
  return stretch(tall, rows(tall), k);
}

/** The side of the grid the filled box is looked for on. */
const GRID = 512;

/** `pixels` cropped to the largest box its picture fills: none of the clear left. */
export function cropToFilled<T extends StitchPixels>(pixels: T): T {
  const { data, width, height } = pixels;
  const g = Math.min(1, GRID / Math.max(width, height));
  const gw = Math.max(1, Math.floor(width * g));
  const gh = Math.max(1, Math.floor(height * g));
  // A cell is on when every pixel it covers is picture.
  const on = new Uint8Array(gw * gh).fill(1);
  for (let y = 0; y < height; y++) {
    const gy = Math.min(gh - 1, Math.floor(y * g));
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] >= COVERED) continue;
      on[gy * gw + Math.min(gw - 1, Math.floor(x * g))] = 0;
    }
  }
  const cells = largestBox(on, gw, gh);
  if (!cells.width || !cells.height) return pixels;
  const x0 = Math.ceil(cells.x / g);
  const y0 = Math.ceil(cells.y / g);
  const w = Math.max(
    1,
    Math.min(width - x0, Math.floor((cells.x + cells.width) / g) - x0),
  );
  const h = Math.max(
    1,
    Math.min(height - y0, Math.floor((cells.y + cells.height) / g) - y0),
  );
  if (x0 === 0 && y0 === 0 && w === width && h === height) return pixels;
  const out = likeData(pixels, w * h * 4);
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * width + x0) * 4;
    out.set(data.subarray(from, from + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h } as T;
}
