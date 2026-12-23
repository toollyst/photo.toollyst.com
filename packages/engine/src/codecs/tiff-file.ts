import { BlobParts } from './blob-parts';

/*
 * What goes around a TIFF's pieces (strips or tiles) in every TIFF written
 * here: the header before them, and after them the directory with the
 * values that don't fit in its entries. Classic TIFF, whose offsets hold 4
 * GiB, while the whole file fits in it; past that by even a byte, BigTIFF
 * (8-byte offsets), which Photoshop writes past 4 GiB too. Pure.
 */

/** TIFF's types: their codes. */
export const SHORT = 3;
export const LONG = 4;
/** Two LONGs, one over the other. */
export const RATIONAL = 5;
/** Bytes as they are (UNDEFINED). */
export const BYTES = 7;
/** BigTIFF's 8-byte whole number. */
export const LONG8 = 16;

/** Bytes a value of each type takes. */
const SIZE: Record<number, number> = {
  [SHORT]: 2,
  [LONG]: 4,
  [RATIONAL]: 8,
  [BYTES]: 1,
  [LONG8]: 8,
};

/** A directory entry; a RATIONAL's values come in twos. */
export type TiffEntry = {
  tag: number;
  type: number;
  values: readonly number[] | Uint8Array;
};

/** The most bytes a classic TIFF holds. */
export const CLASSIC_MOST = 2 ** 32 - 1;

/** A TIFF's pieces as they are made, in order, each at an even place. */
export class TiffPieces {
  readonly counts: number[] = [];
  readonly parts: BlobParts;
  constructor(part?: number) {
    this.parts = new BlobParts(part);
  }
  add(bytes: Uint8Array) {
    this.counts.push(bytes.length);
    this.parts.push(bytes);
    if (bytes.length & 1) this.parts.push(new Uint8Array(1));
  }
}

const countOf = ({ type, values }: TiffEntry) =>
  type === RATIONAL ? values.length / 2 : values.length;

/** Bytes the directory takes with the values after it. */
function directorySize(entries: readonly TiffEntry[], big: boolean) {
  const inline = big ? 8 : 4;
  let size = (big ? 8 : 2) + entries.length * (big ? 20 : 12) + (big ? 8 : 4);
  for (const entry of entries) {
    const bytes = countOf(entry) * SIZE[entry.type];
    if (bytes > inline) size += bytes + (bytes & 1);
  }
  return size;
}

/** The directory at `at`, the values that don't fit in their entries after it. */
function directoryOf(
  entries: readonly TiffEntry[],
  at: number,
  big: boolean,
): Uint8Array<ArrayBuffer> {
  const entrySize = big ? 20 : 12;
  const inline = big ? 8 : 4;
  const out = new Uint8Array(directorySize(entries, big));
  const view = new DataView(out.buffer);
  const put = (where: number, type: number, value: number) => {
    if (type === SHORT) view.setUint16(where, value, true);
    else if (type === LONG8) view.setBigUint64(where, BigInt(value), true);
    else view.setUint32(where, value, true);
  };
  if (big) view.setBigUint64(0, BigInt(entries.length), true);
  else view.setUint16(0, entries.length, true);
  let far = (big ? 8 : 2) + entries.length * entrySize + (big ? 8 : 4);
  entries.forEach((each, k) => {
    const { tag, type, values } = each;
    const entry = (big ? 8 : 2) + k * entrySize;
    view.setUint16(entry, tag, true);
    view.setUint16(entry + 2, type, true);
    put(entry + 4, big ? LONG8 : LONG, countOf(each));
    const valuesAt = entry + (big ? 12 : 8);
    const bytes = countOf(each) * SIZE[type];
    let where = valuesAt;
    if (bytes > inline) {
      where = far;
      put(valuesAt, big ? LONG8 : LONG, at + far);
      far += bytes + (bytes & 1);
    }
    if (type === BYTES) {
      out.set(values, where);
      return;
    }
    // A RATIONAL's two are 4 bytes each.
    const step = type === RATIONAL ? 4 : SIZE[type];
    for (let i = 0; i < values.length; i++) {
      put(where + i * step, type, values[i]);
    }
  });
  // No next directory: the next offset stays 0.
  return out;
}

/**
 * The header and the directory around pieces of `counts` bytes, each at an
 * even place after the header, `entries` made for where they are (their
 * offsets, and the type those are written as). A BigTIFF when `big`, or
 * when a classic file would be past `CLASSIC_MOST` bytes.
 */
export function tiffEnds(
  counts: readonly number[],
  entries: (offsets: number[], offsetType: number) => TiffEntry[],
  big = false,
): {
  head: Uint8Array<ArrayBuffer>;
  directory: Uint8Array<ArrayBuffer>;
  offsets: number[];
  big: boolean;
} {
  const header = big ? 16 : 8;
  const offsets: number[] = [];
  let at = header;
  for (const count of counts) {
    offsets.push(at);
    at += count + (count % 2);
  }
  const made = entries(offsets, big ? LONG8 : LONG);
  if (!big && at + directorySize(made, false) > CLASSIC_MOST) {
    return tiffEnds(counts, entries, true);
  }
  const head = new Uint8Array(header);
  const view = new DataView(head.buffer);
  head.set([0x49, 0x49]);
  if (big) {
    view.setUint16(2, 43, true);
    view.setUint16(4, 8, true);
    view.setBigUint64(8, BigInt(at), true);
  } else {
    view.setUint16(2, 42, true);
    view.setUint32(4, at, true);
  }
  return { head, directory: directoryOf(made, at, big), offsets, big };
}
