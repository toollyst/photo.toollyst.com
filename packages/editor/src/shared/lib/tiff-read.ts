/*
 * A TIFF's directories, as cameras write what they say in: EXIF, the raw
 * files built on it, and the makers' own notes inside. Pure.
 */

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
const latin1 = new TextDecoder('latin1');

/** Text as cameras write it: UTF-8, or Latin-1 (a © byte) when it isn't. */
function decode(bytes: Uint8Array): string {
  try {
    return strictUtf8.decode(bytes);
  } catch {
    return latin1.decode(bytes);
  }
}

export const textOf = (bytes: Uint8Array) =>
  decode(bytes)
    .replace(/\0+$/g, '')
    .replace(/[\0\s]+/g, ' ')
    .trim();

export const startsWith = (bytes: Uint8Array, at: number, ascii: string) => {
  if (at + ascii.length > bytes.length) return false;
  for (let i = 0; i < ascii.length; i++) {
    if (bytes[at + i] !== ascii.charCodeAt(i)) return false;
  }
  return true;
};

export type Tiff = {
  view: DataView;
  little: boolean;
  /** Where the places it tells of are counted from: a maker's own directory may have one of its own. */
  base?: number;
};

export type Entry = { tag: number; type: number; count: number; at: number };

const SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  13: 4,
};

/** An IFD's entries by tag; `at` is where each value is. */
export function readIfd(
  { view, little, base = 0 }: Tiff,
  offset: number,
): Map<number, Entry> {
  const entries = new Map<number, Entry>();
  if (offset < 8 || offset + 2 > view.byteLength) return entries;
  const count = view.getUint16(offset, little);
  for (let i = 0; i < count; i++) {
    const at = offset + 2 + i * 12;
    if (at + 12 > view.byteLength) break;
    const tag = view.getUint16(at, little);
    const type = view.getUint16(at + 2, little);
    const many = view.getUint32(at + 4, little);
    const size = (SIZES[type] ?? 1) * many;
    const value = size <= 4 ? at + 8 : base + view.getUint32(at + 8, little);
    if (value < 0 || value + size > view.byteLength) continue;
    entries.set(tag, { tag, type, count: many, at: value });
  }
  return entries;
}

export function numberAt(
  tiff: Tiff,
  entry: Entry,
  index = 0,
): number | undefined {
  const { view, little } = tiff;
  const at = entry.at + index * (SIZES[entry.type] ?? 1);
  switch (entry.type) {
    case 1:
    case 7:
      return view.getUint8(at);
    case 3:
      return view.getUint16(at, little);
    case 8:
      return view.getInt16(at, little);
    case 4:
    case 13:
      return view.getUint32(at, little);
    case 9:
      return view.getInt32(at, little);
    case 5: {
      const below = view.getUint32(at + 4, little);
      return below ? view.getUint32(at, little) / below : undefined;
    }
    case 10: {
      const below = view.getInt32(at + 4, little);
      return below ? view.getInt32(at, little) / below : undefined;
    }
    default:
      return undefined;
  }
}

export function textAt({ view }: Tiff, entry: Entry): string | undefined {
  if (entry.type !== 2 && entry.type !== 7 && entry.type !== 1) {
    return undefined;
  }
  const bytes = new Uint8Array(
    view.buffer,
    view.byteOffset + entry.at,
    entry.count,
  );
  return textOf(bytes) || undefined;
}

/** What follows the byte order: a TIFF's 42, or Olympus' own ("RO", "RS"). */
const TIFF_MARKS = new Set([42, 0x4f52, 0x5352]);

/** Bytes that begin with a TIFF header; null when they don't. */
export function tiffOf(bytes: Uint8Array): Tiff | null {
  if (bytes.length < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  return TIFF_MARKS.has(view.getUint16(2, little)) ? { view, little } : null;
}
