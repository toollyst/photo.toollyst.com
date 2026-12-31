import type { PathData } from '../core/path/vector-path';
import { mapped } from '../core/pixels/mapped';
import { maskOutline } from '../trace/outline';
import type { Ink } from './ink';
import type { Strip } from './strip';

/*
 * What is taken away of a picture where a line of text was, and whether
 * what is behind it can simply run on. Pure.
 */

/** How far past the letters' edge they are taken away, in shares of the strip's height, and at least, in its pixels. */
const PAST = 0.02;
const LEAST = 1.5;
/** A shadow or an outline of the letters reaches so far, in shares of the strip's height, and stands out by this. */
const ROUND = 0.1;
const STANDS = 14;

/** Each pixel's largest, `reach` pixels each way. */
function widened(
  data: Uint8Array,
  width: number,
  height: number,
  reach: number,
): Uint8Array {
  const pass = (
    from: Uint8Array,
    count: number,
    lines: number,
    step: number,
    next: number,
  ) => {
    const to = new Uint8Array(from.length);
    for (let line = 0; line < lines; line++)
      for (let i = 0; i < count; i++) {
        let most = 0;
        const last = Math.min(count - 1, i + reach);
        for (let j = Math.max(0, i - reach); j <= last; j++)
          most = Math.max(most, from[line * next + j * step]);
        to[line * next + i * step] = most;
      }
    return to;
  };
  return pass(pass(data, width, height, 1, width), height, width, width, 1);
}

/**
 * The outline of the letters, 0–1 of the strip; over something `plain` with
 * the shadow or the outline they have, which nothing else there is.
 */
export function lettersHole(strip: Strip, ink: Ink, plain: boolean): PathData {
  const { width, height, data } = strip;
  const letters = mapped(new Uint8Array(ink.cover.length), ink.cover, (each) =>
    each > 40 ? 255 : 0,
  );
  const round = widened(letters, width, height, Math.round(height * ROUND));
  for (let i = 0; i < letters.length; i++) {
    if (!plain || !round[i] || letters[i]) continue;
    const off = [0, 1, 2].reduce(
      (sum, c) => sum + Math.abs(data[i * 4 + c] - ink.ground[i * 3 + c]),
      0,
    );
    if (off > STANDS * 3) letters[i] = 255;
  }
  const reach = Math.ceil(Math.max(LEAST, height * PAST));
  return maskOutline({
    width,
    height,
    data: widened(letters, width, height, reach),
  });
}

/** Behind letters this uneven at most, in levels (`unevenness`), what is there runs on as it is. */
export const PLAIN = 4;

/** The sums of each box of (2 × reach + 1)² values round a pixel, of `values`. */
function boxSums(
  values: Float32Array,
  width: number,
  height: number,
  reach: number,
): Float32Array {
  const pass = (
    from: Float32Array,
    count: number,
    lines: number,
    step: number,
    next: number,
  ) => {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      let sum = 0;
      const at = line * next;
      for (let i = 0; i < Math.min(reach, count); i++)
        sum += from[at + i * step];
      for (let i = 0; i < count; i++) {
        if (i + reach < count) sum += from[at + (i + reach) * step];
        if (i > reach) sum -= from[at + (i - reach - 1) * step];
        to[at + i * step] = sum;
      }
    }
    return to;
  };
  return pass(pass(values, width, height, 1, width), height, width, width, 1);
}

/**
 * How uneven what is behind the letters is, in levels, but for its grain:
 * what changes within the width of their strokes, which is all that is
 * filled from edge to edge. A wall, paper or a sky is next to nothing.
 */
export function unevenness(strip: Strip, ink: Ink): number {
  const { width, height, data } = strip;
  const inked = mapped(new Uint8Array(ink.cover.length), ink.cover, (each) =>
    each > 127 ? 1 : 0,
  );
  let [area, edge] = [0, 0];
  for (let i = 0; i < inked.length; i++) {
    if (!inked[i]) continue;
    area += 1;
    for (const to of [i - 1, i + 1, i - width, i + width])
      if (!inked[to]) edge += 1;
  }
  const stroke = Math.max(2, Math.round((2 * area) / (edge || 1)));
  const letters = mapped(new Uint8Array(ink.cover.length), ink.cover, (each) =>
    each > 20 ? 1 : 0,
  );
  const near = widened(letters, width, height, 3);
  const free = mapped(new Float32Array(near.length), near, (each) =>
    each ? 0 : 1,
  );
  const [few, many] = [1, stroke].map((reach) =>
    boxSums(free, width, height, reach),
  );
  let [sum, count] = [0, 0];
  for (let c = 0; c < 3; c++) {
    const seen = free.map((each, i) => (each ? data[i * 4 + c] : 0));
    const [fine, coarse] = [1, stroke].map((reach) =>
      boxSums(seen, width, height, reach),
    );
    for (let i = 0; i < free.length; i++) {
      if (few[i] < 9) continue;
      const off = fine[i] / few[i] - coarse[i] / many[i];
      sum += off * off;
      count += 1;
    }
  }
  return count ? Math.sqrt(sum / count) : 0;
}
