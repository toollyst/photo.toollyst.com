import { joined, latin1 } from './jpeg-segments';

/* The boxes of a HEIF file (ISO/IEC 14496-12), written: `heif-items.ts` reads them. Pure. */

export const u16 = (...values: number[]) =>
  Uint8Array.from(values.flatMap((v) => [(v >> 8) & 255, v & 255]));
export const u32 = (...values: number[]) =>
  Uint8Array.from(
    values.flatMap((v) => [
      (v >>> 24) & 255,
      (v >>> 16) & 255,
      (v >>> 8) & 255,
      v & 255,
    ]),
  );

export const box = (
  type: string,
  ...parts: Uint8Array[]
): Uint8Array<ArrayBuffer> => {
  const size = parts.reduce((sum, part) => sum + part.length, 8);
  return joined([u32(size), latin1(type), ...parts]);
};
/** A box that starts with its version and flags. */
export const full = (type: string, flags: number, ...parts: Uint8Array[]) =>
  box(type, u32(flags), ...parts);
