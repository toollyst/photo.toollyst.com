import type { PixelBox } from '../../retouch/pixels';
import { FULL } from './cells';
import { eachRun, type PixelBlocks } from './pixels';
import { byte } from './plane';

/*
 * Straight lines from color to how much is in, one at each pixel, however
 * they were found (`guided.ts`, `find.ts`), and what they make of the
 * pixels of a picture as those are.
 */

/** Lines from color to how much is in, a pixel at a time: red, green, blue (of a byte each) and what is added (of 255). */
export type LineRows = {
  /** Those of the pixels `from` to `to` of row `y`, one after another. */
  row(y: number, from: number, to: number, out: Float64Array): void;
  /** Pixels a side of the cells they were found by. */
  cell: number;
};

/** A value 0–255 as cells hold it: a word. */
const word = (value: number) =>
  value <= 0 ? 0 : value >= 255 ? FULL : (value * 256 + 0.5) | 0;

/** From where to where of each row of a box something is asked: the same, and nothing is. */
export type Hull = { begin: Int32Array; end: Int32Array };

/** The rows of a box as `where` asks them: from the first to the last that isn't 0. */
export function hullOf(
  where: Uint8Array,
  { width, height }: { width: number; height: number },
): Hull {
  const out = { begin: new Int32Array(height), end: new Int32Array(height) };
  for (let j = 0; j < height; j++) {
    const row = j * width;
    let begin = 0;
    while (begin < width && !where[row + begin]) begin++;
    if (begin === width) continue;
    let end = width;
    while (!where[row + end - 1]) end--;
    out.begin[j] = begin;
    out.end[j] = end;
  }
  return out;
}

/** What the lines say of each pixel of `box`: a byte, or a word (`FULL`), into `out` (the box's own rows) where `where`, which `hull` tells the rows of, isn't 0. */
export function putOn(
  lines: LineRows,
  pixels: PixelBlocks,
  box: PixelBox,
  where: Uint8Array,
  out: Uint8Array | Uint16Array,
  hull: Hull = hullOf(where, box),
): void {
  const words = out instanceof Uint16Array;
  const line = new Float64Array(box.width * 4);
  for (let j = 0; j < box.height; j++) {
    const row = j * box.width;
    const [begin, end] = [hull.begin[j], hull.end[j]];
    if (begin >= end) continue;
    const y = box.y + j;
    const first = box.x + begin;
    lines.row(y, first, box.x + end, line);
    eachRun(pixels, y, first, box.x + end, (square, p, from, to) => {
      let at = row + from - box.x;
      let i = p;
      let o = (from - first) * 4;
      for (let x = from; x < to; x++, at++, i += 4, o += 4) {
        if (!where[at]) continue;
        const value =
          line[o] * square[i] +
          line[o + 1] * square[i + 1] +
          line[o + 2] * square[i + 2] +
          line[o + 3] * 255;
        out[at] = words ? word(value) : byte(value);
      }
    });
  }
}
