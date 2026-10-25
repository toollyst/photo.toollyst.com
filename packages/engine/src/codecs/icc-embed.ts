/*
 * A picture file saying which color space its numbers are in, as
 * Photoshop's Embed Color Profile and Lightroom's export do: the ICC
 * profile in a JPEG's APP2 "ICC_PROFILE" segments, or a PNG's iCCP chunk
 * (zlib with stored blocks, valid for any reader). The pixels stay as they
 * are. Pure, on the file's bytes.
 */

import { writeIcc } from '../color/icc-file';
import { RGB_SPACES, type RgbSpaceId } from '../color/profiles';
import { chunkBytes, pngChunks } from './apng';

type Bytes = Uint8Array<ArrayBuffer>;

const spaceProfiles = new Map<RgbSpaceId, { icc: Uint8Array; name: string }>();

/**
 * The ICC profile a file whose numbers are in `space` embeds, and its
 * name; null for sRGB, which a file without one already means.
 */
export function spaceProfile(
  space: RgbSpaceId = 'srgb',
): { icc: Uint8Array; name: string } | null {
  if (space === 'srgb' || !(space in RGB_SPACES)) return null;
  let made = spaceProfiles.get(space);
  if (!made) {
    made = { icc: writeIcc(RGB_SPACES[space]), name: RGB_SPACES[space].name };
    spaceProfiles.set(space, made);
  }
  return made;
}

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const ICC_MARK = 'ICC_PROFILE\0';
/** Profile bytes one APP2 segment holds: 65535 less its length, mark and numbers. */
const SEGMENT = 65535 - 2 - ICC_MARK.length - 2;

const concat = (parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const latin1 = (text: string) =>
  Uint8Array.from(text, (c) => c.charCodeAt(0) & 255);

/** A JPEG's bytes with `icc` in APP2 segments after its JFIF and Exif ones; any it had dropped. */
function jpegWithIcc(bytes: Bytes, icc: Uint8Array): Bytes {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  let placeAt = 1;
  // The APPn segments at its start: kept, but an old profile.
  while (at + 4 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1];
    if (marker < 0xe0 || marker > 0xef) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const segment = bytes.subarray(at, at + 2 + length);
    const isIcc =
      marker === 0xe2 &&
      String.fromCharCode(...segment.subarray(4, 4 + ICC_MARK.length)) ===
        ICC_MARK;
    if (!isIcc) {
      kept.push(segment);
      if (marker <= 0xe1) placeAt = kept.length;
    }
    at += 2 + length;
  }
  const count = Math.max(1, Math.ceil(icc.length / SEGMENT));
  const segments: Uint8Array[] = [];
  for (let n = 0; n < count; n++) {
    const data = icc.subarray(n * SEGMENT, (n + 1) * SEGMENT);
    const length = 2 + ICC_MARK.length + 2 + data.length;
    segments.push(
      concat([
        Uint8Array.of(0xff, 0xe2, length >> 8, length & 255),
        latin1(ICC_MARK),
        Uint8Array.of(n + 1, count),
        data,
      ]),
    );
  }
  kept.splice(placeAt, 0, ...segments);
  kept.push(bytes.subarray(at));
  return concat(kept);
}

/** zlib bytes of `data` in stored (uncompressed) blocks. */
export function zlibStored(data: Uint8Array): Uint8Array {
  const blocks: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  const most = 65535;
  for (let at = 0; at < data.length || at === 0; at += most) {
    const part = data.subarray(at, at + most);
    const last = at + most >= data.length;
    blocks.push(
      Uint8Array.of(
        last ? 1 : 0,
        part.length & 255,
        part.length >> 8,
        ~part.length & 255,
        (~part.length >> 8) & 255,
      ),
      part,
    );
    if (last) break;
  }
  let a = 1;
  let b = 0;
  for (const byte of data) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const sum = ((b << 16) | a) >>> 0;
  blocks.push(
    Uint8Array.of(sum >>> 24, (sum >> 16) & 255, (sum >> 8) & 255, sum & 255),
  );
  return concat(blocks);
}

/** A PNG's iCCP chunk of `icc`, named `name` (printable Latin-1, at most 79 characters). */
export function iccpChunk(icc: Uint8Array, name: string): Uint8Array {
  const label = latin1(name.slice(0, 79).replace(/[^\x20-\x7e]/g, '') || 'ICC');
  return chunkBytes(
    'iCCP',
    concat([label, Uint8Array.of(0, 0), zlibStored(icc)]),
  );
}

/** A PNG's bytes with `icc` as its iCCP chunk before its pixels; sRGB, gAMA and cHRM, which would contradict it, dropped. */
function pngWithIcc(bytes: Bytes, icc: Uint8Array, name: string): Bytes {
  if (!SIGNATURE.every((b, i) => bytes[i] === b)) return bytes;
  const chunk = iccpChunk(icc, name);
  const parts: Uint8Array[] = [Uint8Array.from(SIGNATURE)];
  let placed = false;
  for (const { type, data } of pngChunks(bytes)) {
    if (['iCCP', 'sRGB', 'gAMA', 'cHRM'].includes(type)) continue;
    if (!placed && (type === 'IDAT' || type === 'PLTE')) {
      parts.push(chunk);
      placed = true;
    }
    parts.push(chunkBytes(type, data));
  }
  return concat(parts);
}

/** A JPEG's or PNG's bytes with the ICC profile `icc` (named `name`) embedded; others as they are. */
export function withIcc(
  bytes: Bytes,
  type: string,
  icc: Uint8Array,
  name = 'ICC profile',
): Bytes {
  if (type === 'image/jpeg') return jpegWithIcc(bytes, icc);
  if (type === 'image/png') return pngWithIcc(bytes, icc, name);
  return bytes;
}
