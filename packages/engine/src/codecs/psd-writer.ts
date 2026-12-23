/*
 * A Photoshop file as it is written: numbers big-endian, every one checked
 * to fit its field (a length that doesn't fit throws, never wraps), big
 * parts kept as they are and never joined into one buffer, since a window
 * holds an ArrayBuffer of at most about 2 GB (Electron 44: 2 GiB − 2 MiB)
 * and a PSB can be far larger (RT-188). Pure.
 */

import { type FilePart, sizeOf } from './blob-parts';

/** Photoshop's media type. */
export const PSD_TYPE = 'image/vnd.adobe.photoshop';

/** The most a PSD holds, the whole file and every length in it (Photoshop's 2 GB); past it the file is a PSB. */
export const PSD_MOST = 2 ** 31 - 1;

/** A PSD that would hold more than a PSD does: it must be a PSB. */
export class PsdTooLarge extends Error {
  constructor() {
    super('Past 2 GB, a Photoshop file must be a PSB.');
  }
}

/** Bytes written in order, as a list of parts joined only into a Blob. */
export class PsdWriter {
  readonly parts: FilePart[] = [];
  length = 0;
  /** Bytes, or a Blob of them (a channel's, handed to the browser as it was made). */
  push(part: FilePart) {
    this.parts.push(part);
    this.length += sizeOf(part);
  }
  private number(
    size: number,
    value: number,
    [least, most]: [number, number],
    set: (view: DataView) => void,
  ) {
    if (!Number.isInteger(value) || value < least || value > most) {
      throw new RangeError(
        `${value} does not fit a ${size * 8}-bit field of a Photoshop file.`,
      );
    }
    const bytes = new Uint8Array(size);
    set(new DataView(bytes.buffer));
    this.push(bytes);
  }
  u8(value: number) {
    this.number(1, value, [0, 255], (v) => v.setUint8(0, value));
  }
  u16(value: number) {
    this.number(2, value, [0, 0xffff], (v) => v.setUint16(0, value));
  }
  i16(value: number) {
    this.number(2, value, [-0x8000, 0x7fff], (v) => v.setInt16(0, value));
  }
  u32(value: number) {
    this.number(4, value, [0, 0xffffffff], (v) => v.setUint32(0, value));
  }
  i32(value: number) {
    this.number(4, value, [-0x80000000, 0x7fffffff], (v) =>
      v.setInt32(0, value),
    );
  }
  /**
   * A length the format widens in a PSB: 8 bytes there; 4 in a PSD, which
   * holds at most PSD_MOST (else PsdTooLarge).
   */
  size(value: number, big: boolean) {
    if (!big) {
      if (value > PSD_MOST) throw new PsdTooLarge();
      this.u32(value);
      return;
    }
    this.number(8, value, [0, Number.MAX_SAFE_INTEGER], (v) =>
      v.setBigUint64(0, BigInt(value)),
    );
  }
  text(value: string) {
    this.push(Uint8Array.from(value, (c) => c.charCodeAt(0)));
  }
  pad(multiple: number) {
    const missing = (multiple - (this.length % multiple)) % multiple;
    if (missing) this.push(new Uint8Array(missing));
  }
  append(other: PsdWriter) {
    for (const part of other.parts) this.push(part);
  }
  /** The file: its parts as one Blob (never one buffer). */
  blob(): Blob {
    return new Blob(this.parts as BlobPart[], { type: PSD_TYPE });
  }
}

/**
 * The file `write` lays out: a PSB when `big`, a PSD when not; unsaid, a
 * PSD unless it would hold more than a PSD does (any length, or the whole
 * file, past PSD_MOST), then a PSB, as Photoshop saves one. The sizes that
 * decide are the encoded ones, so `write` only lays out what is encoded.
 */
export function laidOut(
  write: (big: boolean) => PsdWriter,
  big?: boolean,
): PsdWriter {
  const as = (psb: boolean) => {
    const file = write(psb);
    if (!psb && file.length > PSD_MOST) throw new PsdTooLarge();
    return file;
  };
  if (big !== undefined) return as(big);
  try {
    return as(false);
  } catch (error) {
    if (error instanceof PsdTooLarge) return as(true);
    throw error;
  }
}
