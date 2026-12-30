import type { ProfileSpec } from '../color/icc';
import { RGB_SPACE_IDS, RGB_SPACES, type RgbSpaceId } from '../color/profiles';

/*
 * Which color space a picture file says its numbers are in: the ICC profile
 * in a JPEG's APP2 segments or a PNG's iCCP chunk, read from the start of
 * the file. The other way round of `icc-embed.ts`. Pure.
 */

type Bytes = Uint8Array<ArrayBuffer>;

/** A profile as the file has it: a PNG's is still deflated (zlib). */
export type EmbeddedIcc = { bytes: Bytes; deflated: boolean };

const text = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

const ICC_MARK = 'ICC_PROFILE\0';

/** A JPEG's profile, its pieces put together in their order. */
function jpegIcc(bytes: Bytes): Bytes | null {
  const pieces: { at: number; of: Bytes }[] = [];
  for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff; ) {
    const marker = bytes[at + 1];
    // The picture itself begins.
    if (marker === 0xda) break;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    const from = at + 4;
    if (marker === 0xe2 && text(bytes, from, ICC_MARK.length) === ICC_MARK) {
      const start = from + ICC_MARK.length;
      pieces.push({
        at: bytes[start],
        of: bytes.slice(start + 2, at + 2 + length),
      });
    }
    at += 2 + length;
  }
  if (!pieces.length) return null;
  pieces.sort((a, b) => a.at - b.at);
  const all = new Uint8Array(
    pieces.reduce((sum, { of }) => sum + of.length, 0),
  );
  let to = 0;
  for (const { of } of pieces) {
    all.set(of, to);
    to += of.length;
  }
  return all;
}

/** A PNG's, after its name and how it is packed. */
function pngIcc(bytes: Bytes): Bytes | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = view.getUint32(at);
    const type = text(bytes, at + 4, 4);
    if (type === 'IDAT') return null;
    if (type === 'iCCP') {
      const chunk = bytes.subarray(at + 8, at + 8 + length);
      return chunk.slice(chunk.indexOf(0) + 2);
    }
    at += length + 12;
  }
  return null;
}

/** The profile in a picture file, by its first bytes; null when it says none, or is of another kind. */
export function embeddedIcc(bytes: Bytes): EmbeddedIcc | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    const found = jpegIcc(bytes);
    return found && { bytes: found, deflated: false };
  }
  if (text(bytes, 1, 3) === 'PNG') {
    const found = pngIcc(bytes);
    return found && { bytes: found, deflated: true };
  }
  return null;
}

/** The RGB space here that a profile is, by its primaries and its curve half way; null for any other. */
export function spaceOfProfile({ shaper }: ProfileSpec): RgbSpaceId | null {
  const primaries = shaper?.primaries;
  if (!primaries) return null;
  // Rounded to 16 bits in the file, and adapted a little otherwise by some.
  return (
    RGB_SPACE_IDS.find((id) =>
      RGB_SPACES[id].shaper?.primaries?.every((of, i) =>
        of.every((v, k) => Math.abs(v - primaries[i][k]) < 2e-3),
      ),
    ) ?? null
  );
}
