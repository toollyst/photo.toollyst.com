import { mapped } from '../pixels/mapped';
import { type LutTable, sampleLut } from './lut';

/*
 * The small table a LUT is looked at by: what the library keeps of every
 * LUT, for its picture and its look on the photo, so neither reads the file
 * (a 256-point one is 453 MB). Bytes over 0–1, by three rules measured on
 * 692 real LUTs and made ones (docs/build/items/S-13.md): a 3D table of up
 * to 33 points a side keeps its own grid (within a level of the file's), a
 * larger one is read at 33 points, curves at a photo's own 256 levels. What
 * is put on a photo and exported is always the file's own table. Pure.
 */

/** The points a side of the largest small 3D table: the size most LUTs have. */
const SMALL_SIDE = 33;
/** The points of a small table's curves: one a level of a byte. */
const SMALL_POINTS = 256;

/** RGB bytes over 0–1, laid out as `LutTable.data`. */
export type SmallLut = { dimensions: 1 | 3; size: number; data: Uint8Array };

const byteOf = (v: number) => Math.round(Math.min(Math.max(v, 0), 1) * 255);

/** The small table of a LUT. */
export function smallLut(table: LutTable): SmallLut {
  const { dimensions } = table;
  const whole =
    table.min.every((low) => low === 0) && table.max.every((top) => top === 1);
  if (dimensions === 3 && whole && table.size <= SMALL_SIDE) {
    return {
      dimensions,
      size: table.size,
      data: mapped(new Uint8Array(table.data.length), table.data, byteOf),
    };
  }
  const size =
    dimensions === 1 ? SMALL_POINTS : Math.min(table.size, SMALL_SIDE);
  const last = size - 1;
  const data = new Uint8Array((dimensions === 3 ? size ** 3 : size) * 3);
  let at = 0;
  const put = (r: number, g: number, b: number) => {
    for (const v of sampleLut(table, r / last, g / last, b / last)) {
      data[at++] = byteOf(v);
    }
  };
  if (dimensions === 1) {
    for (let i = 0; i < size; i++) put(i, i, i);
  } else {
    for (let b = 0; b < size; b++) {
      for (let g = 0; g < size; g++) {
        for (let r = 0; r < size; r++) put(r, g, b);
      }
    }
  }
  return { dimensions, size, data };
}

/** The same colors as a table `applyLut` and the LUT layer read. */
export const tableOfSmallLut = ({
  dimensions,
  size,
  data,
}: SmallLut): LutTable => ({
  dimensions,
  size,
  data: mapped(new Float32Array(data.length), data, (v) => v / 255),
  min: [0, 0, 0],
  max: [1, 1, 1],
});

const MAGIC = 'LUTS';
/** Magic, dimensions, size. */
const HEADER = 12;

/** A small table as a file. */
export function smallLutBytes({
  dimensions,
  size,
  data,
}: SmallLut): Uint8Array {
  const bytes = new Uint8Array(HEADER + data.length);
  for (let i = 0; i < 4; i++) bytes[i] = MAGIC.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  view.setUint32(4, dimensions, true);
  view.setUint32(8, size, true);
  bytes.set(data, HEADER);
  return bytes;
}

/** The small table a file holds; null when it is not one. */
export function readSmallLut(bytes: Uint8Array): SmallLut | null {
  if (bytes.length < HEADER) return null;
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== MAGIC.charCodeAt(i)) return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dimensions = view.getUint32(4, true);
  const size = view.getUint32(8, true);
  const known =
    dimensions === 1
      ? size === SMALL_POINTS
      : dimensions === 3 && size >= 2 && size <= SMALL_SIDE;
  if (!known) return null;
  const count = (dimensions === 3 ? size ** 3 : size) * 3;
  if (bytes.length !== HEADER + count) return null;
  return {
    dimensions: dimensions as 1 | 3,
    size,
    data: bytes.slice(HEADER),
  };
}
