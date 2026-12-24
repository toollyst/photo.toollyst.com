/*
 * The segments a JPEG starts with (its APPn, tables and sizes, before the
 * picture's data), and a second picture kept after the first (MPF, CIPA
 * DC-007: a gain map): where it is, and that it is still said to be there
 * once something is put into the first. Pure, on the file's bytes.
 */

type Bytes = Uint8Array<ArrayBuffer>;

export type JpegSegment = {
  marker: number;
  /** Where it starts (its 0xFF) and ends. */
  start: number;
  end: number;
  /** Where what it holds starts, past its length. */
  body: number;
};

/** The start of a picture's data. */
const SOS = 0xda;

/**
 * The segments of a JPEG up to its picture's data, or null when `bytes`
 * are no JPEG. Given only its start, `needs` is how many bytes to read to
 * go on (0: they were all here).
 */
export function jpegSegments(
  bytes: Uint8Array,
): { segments: JpegSegment[]; needs: number } | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const segments: JpegSegment[] = [];
  let at = 2;
  for (;;) {
    if (at + 4 > bytes.length) return { segments, needs: at + 4 };
    if (bytes[at] !== 0xff) return { segments, needs: 0 };
    const marker = bytes[at + 1];
    // Fill bytes before a marker.
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === SOS || marker === 0xd9) return { segments, needs: 0 };
    const end = at + 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
    if (end > bytes.length) return { segments, needs: end };
    segments.push({ marker, start: at, end, body: at + 4 });
    at = end;
  }
}

export const latin1 = (text: string): Bytes =>
  Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

/** True when what a segment holds starts with `mark`. */
export function startsWith(
  bytes: Uint8Array,
  segment: JpegSegment,
  mark: string,
): boolean {
  if (segment.end - segment.body < mark.length) return false;
  for (let i = 0; i < mark.length; i++) {
    if (bytes[segment.body + i] !== mark.charCodeAt(i)) return false;
  }
  return true;
}

/** A segment of `marker` holding `parts`. */
export function jpegSegment(marker: number, ...parts: Uint8Array[]): Bytes {
  const length = 2 + parts.reduce((sum, part) => sum + part.length, 0);
  if (length > 65535) throw new Error('Too much for one JPEG segment.');
  const out = new Uint8Array(length + 2);
  out.set([0xff, marker, length >> 8, length & 255]);
  let at = 4;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const MPF = 'MPF\0';

type Entry = {
  /** Where its size and its place are said. */
  sizeAt: number;
  placeAt: number;
  size: number;
  /** From the start of the MPF's own TIFF header; 0 for the first picture. */
  place: number;
};

/** What a JPEG's MPF segment says of its pictures; null when it has none, or a broken one. */
export function mpfOf(bytes: Uint8Array): {
  segment: JpegSegment;
  /** Where its TIFF header is: places count from it. */
  origin: number;
  little: boolean;
  entries: Entry[];
} | null {
  const segment = jpegSegments(bytes)?.segments.find(
    (each) => each.marker === 0xe2 && startsWith(bytes, each, MPF),
  );
  if (!segment) return null;
  const origin = segment.body + MPF.length;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (origin + 10 > segment.end) return null;
  const little = bytes[origin] === 0x49;
  const directory = origin + view.getUint32(origin + 4, little);
  if (directory + 2 > segment.end) return null;
  const count = view.getUint16(directory, little);
  for (let i = 0; i < count; i++) {
    const at = directory + 2 + i * 12;
    if (at + 12 > segment.end) return null;
    // The list of pictures, 16 bytes each.
    if (view.getUint16(at, little) !== 0xb002) continue;
    const length = view.getUint32(at + 4, little);
    const list = origin + view.getUint32(at + 8, little);
    if (length % 16 || list + length > segment.end) return null;
    const entries = Array.from({ length: length / 16 }, (_, k): Entry => {
      const from = list + k * 16;
      return {
        sizeAt: from + 4,
        placeAt: from + 8,
        size: view.getUint32(from + 4, little),
        place: view.getUint32(from + 8, little),
      };
    });
    return { segment, origin, little, entries };
  }
  return null;
}

/** How many bytes an MPF segment of two pictures takes. */
const MPF_BYTES = 90;

/** An MPF segment saying a picture of `second` bytes follows the first; `first` and its own place are set by `mpfSet`. */
export function mpfSegment(second: number): Bytes {
  const body = new Uint8Array(MPF_BYTES - 4 - MPF.length);
  const view = new DataView(body.buffer);
  body.set([0x4d, 0x4d, 0, 42, 0, 0, 0, 8]);
  view.setUint16(8, 3);
  // The version, "0100".
  body.set([0xb0, 0, 0, 7, 0, 0, 0, 4, 0x30, 0x31, 0x30, 0x30], 10);
  // Two pictures.
  body.set([0xb0, 1, 0, 4, 0, 0, 0, 1, 0, 0, 0, 2], 22);
  // Their list, 32 bytes at 50.
  body.set([0xb0, 2, 0, 7, 0, 0, 0, 32, 0, 0, 0, 50], 34);
  // The first: the one to show (the baseline primary picture).
  view.setUint32(50, 0x030000);
  view.setUint32(66 + 4, second);
  return jpegSegment(0xe2, latin1(MPF), body);
}

/** `bytes`' MPF set, in place, for a first picture that is `first` bytes. */
export function mpfSet(bytes: Uint8Array, first: number) {
  const mpf = mpfOf(bytes);
  if (!mpf || mpf.entries.length < 2) return;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const [one, two] = mpf.entries;
  view.setUint32(one.sizeAt, first, mpf.little);
  view.setUint32(two.placeAt, first - mpf.origin, mpf.little);
}

/** `parts` end to end. */
export function joined(parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/**
 * A JPEG with its bytes from `start` to `end` made `insert`, before its
 * picture's data: the pictures after the first are still found where they
 * went (its MPF's sizes and places moved with them).
 */
export function jpegSpliced(
  bytes: Uint8Array,
  start: number,
  end: number,
  insert: Uint8Array,
): Bytes {
  const out = joined([bytes.subarray(0, start), insert, bytes.subarray(end)]);
  const before = mpfOf(bytes);
  const now = mpfOf(out);
  const moved = insert.length - (end - start);
  if (!before || !now || !moved) return out;
  const view = new DataView(out.buffer);
  for (const [k, entry] of now.entries.entries()) {
    if (k === 0) {
      view.setUint32(entry.sizeAt, entry.size + moved, now.little);
    } else if (entry.place) {
      // Where it is now, from where the MPF's header is now.
      const at = before.origin + entry.place + moved;
      view.setUint32(entry.placeAt, at - now.origin, now.little);
    }
  }
  return out;
}
