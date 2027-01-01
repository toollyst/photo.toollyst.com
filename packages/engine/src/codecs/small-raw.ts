import type { RawPixels } from '../core/color/raw-develop';
import { deflate, inflateAtMost } from './deflate';

/*
 * A camera RAW's linear pixels made small, to be kept where the RAW itself
 * may be away (Lightroom's Smart Previews): every setting that needs the
 * camera's data still has it. Each value is 12 bits along a square root, as
 * fine as light is seen at any brightness, each told from the one before
 * it, then Deflate: a tenth or so of the RAW, and no model or decoder to
 * load to read it. Pure but for the platform's Deflate.
 */

const MAGIC = 'TRAS';
/** The mark, how large the RAW is, how large this is. */
const HEAD = 20;
const MOST = 4095;

const code = (linear: number) => Math.round(Math.sqrt(linear / 65535) * MOST);
const linearOf = (value: number) => (value / MOST) ** 2 * 65535;

/** What part of each pixel of a longer row each of a shorter one takes, as light adds up. */
function shares(from: number, to: number) {
  const step = from / to;
  return Array.from({ length: to }, (_, i) => {
    const [start, end] = [i * step, Math.min(from, (i + 1) * step)];
    const first = Math.floor(start);
    const weights: number[] = [];
    for (let at = first; at < end; at++) {
      weights.push((Math.min(end, at + 1) - Math.max(start, at)) / step);
    }
    return { first, weights };
  });
}

/** The RAW with its long side at most `side`, as a file. */
export async function packSmallRaw(
  raw: RawPixels,
  side: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const scale = Math.min(1, side / Math.max(raw.width, raw.height));
  const width = Math.max(1, Math.round(raw.width * scale));
  const height = Math.max(1, Math.round(raw.height * scale));
  const across = shares(raw.width, width);
  const down = shares(raw.height, height);
  const row = new Float64Array(width * 3);
  const wide = new Float64Array(width * 3);
  const last = new Int32Array(3);
  // Low bytes, then what is over them: each alike, so each packs well.
  const planes = new Uint8Array(width * height * 6);
  const half = width * height * 3;
  let at = 0;
  for (const { first, weights } of down) {
    row.fill(0);
    weights.forEach((weight, k) => {
      const start = (first + k) * raw.width * 3;
      wide.fill(0);
      across.forEach((of, x) => {
        of.weights.forEach((part, j) => {
          const i = start + (of.first + j) * 3;
          wide[x * 3] += raw.data[i] * part;
          wide[x * 3 + 1] += raw.data[i + 1] * part;
          wide[x * 3 + 2] += raw.data[i + 2] * part;
        });
      });
      for (let i = 0; i < row.length; i++) row[i] += wide[i] * weight;
    });
    last.fill(0);
    for (let i = 0; i < row.length; i++) {
      const value = code(row[i]);
      const told = (value - last[i % 3]) & MOST;
      last[i % 3] = value;
      planes[at] = told & 0xff;
      planes[half + at++] = told >> 8;
    }
  }
  const packed = await deflate(planes);
  const file = new Uint8Array(HEAD + packed.length);
  const view = new DataView(file.buffer);
  for (let i = 0; i < 4; i++) file[i] = MAGIC.charCodeAt(i);
  [raw.width, raw.height, width, height].forEach((size, i) => {
    view.setUint32(4 + i * 4, size, true);
  });
  file.set(packed, HEAD);
  return file;
}

/** Whether a file, by its first bytes, is one `packSmallRaw` made. */
export const isSmallRaw = (start: Uint8Array) =>
  start.length >= HEAD &&
  [...MAGIC].every((letter, i) => start[i] === letter.charCodeAt(0));

/** Such a file read, as large as the RAW it stands in for. Throws when it isn't one. */
export async function unpackSmallRaw(file: Uint8Array): Promise<RawPixels> {
  if (!isSmallRaw(file)) throw new Error('This is no small RAW.');
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [width, height, w, h] = [4, 8, 12, 16].map((i) =>
    view.getUint32(i, true),
  );
  const half = w * h * 3;
  const planes = await inflateAtMost(file.subarray(HEAD), half * 2);
  if (!w || !h || w > width || h > height || planes.length !== half * 2) {
    throw new Error('This small RAW is damaged.');
  }
  const small = new Float32Array(half);
  const last = new Int32Array(3);
  for (let i = 0; i < half; i++) {
    if (i % (w * 3) === 0) last.fill(0);
    const value = (last[i % 3] + planes[i] + (planes[half + i] << 8)) & MOST;
    last[i % 3] = value;
    small[i] = linearOf(value);
  }
  const data = new Uint16Array(width * height * 3);
  // Where each pixel falls among the small ones, between which two.
  const places = (to: number, from: number) =>
    Array.from({ length: to }, (_, i) => {
      const place = ((i + 0.5) * from) / to - 0.5;
      const first = Math.min(from - 1, Math.max(0, Math.floor(place)));
      return {
        first,
        next: Math.min(from - 1, first + 1),
        part: Math.min(1, Math.max(0, place - first)),
      };
    });
  const columns = places(width, w);
  const row = new Float32Array(w * 3);
  let at = 0;
  for (const { first, next, part } of places(height, h)) {
    for (let i = 0; i < row.length; i++) {
      const top = small[first * w * 3 + i];
      row[i] = top + (small[next * w * 3 + i] - top) * part;
    }
    for (const column of columns) {
      for (let c = 0; c < 3; c++) {
        const left = row[column.first * 3 + c];
        data[at++] = Math.round(
          left + (row[column.next * 3 + c] - left) * column.part,
        );
      }
    }
  }
  return { width, height, data };
}
