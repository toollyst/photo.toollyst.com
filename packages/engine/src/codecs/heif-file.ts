/*
 * What a HEIF file (HEIC from a phone, AVIF) says about its main picture,
 * read from its boxes (ISO/IEC 23008-12, ISO/IEC 14496-12) without
 * decoding it: which codec holds the picture, the bits a sample it has,
 * the colors it names (an nclx `colr`: ITU-T H.273's primaries, transfer
 * and matrix; or an ICC profile), and the turns and mirrors a viewer
 * applies (`irot`, `imir`) in their order. The decoder (libheif, libavif)
 * turns the samples into RGB; this tells the rest. Pure.
 */

import type { Cicp } from '../color/cicp';
import { type Box, heifItemsOf, boxText as text } from './heif-items';

/**
 * A turn (quarter turns anticlockwise) or a mirror: `axis` 0 swaps top and
 * bottom, 1 left and right (ISO/IEC 23008-12:2022, as libheif and libavif).
 */
export type HeifTransform =
  | { kind: 'turn'; quarters: number }
  | { kind: 'mirror'; axis: 0 | 1 };

export type HeifInfo = {
  /** The codec of the main picture (its tiles, for a grid). */
  codec: 'hevc' | 'av1';
  /** Bits a sample: 8, 10, 12 … */
  bits: number;
  cicp?: Cicp;
  /** The ICC profile it embeds (`prof` or `rICC`). */
  icc?: Uint8Array;
  /** What a viewer applies to the decoded picture, in order. */
  transforms: HeifTransform[];
};

/** HEIF's brands: HEVC pictures and AVIF. */
const HEVC_BRANDS = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx'];
const AV1_BRANDS = ['avif', 'avis'];
const ANY_BRANDS = [...HEVC_BRANDS, ...AV1_BRANDS, 'mif1', 'msf1', 'mif2'];

/** Whether `bytes` start as a HEIF file (its `ftyp` names a HEIF brand). */
export function isHeifFile(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || text(bytes, 4) !== 'ftyp') return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = Math.min(bytes.length, view.getUint32(0));
  for (let at = 8; at + 4 <= end; at += at === 8 ? 8 : 4) {
    if (ANY_BRANDS.includes(text(bytes, at))) return true;
  }
  return false;
}

/** A property's codec and bits: HEVC's `hvcC`, AV1's `av1C`, or `pixi`. */
function bitsOf(bytes: Uint8Array, box: Box): number | null {
  if (box.type === 'hvcC' && box.end - box.start > 17) {
    return (bytes[box.start + 17] & 7) + 8;
  }
  if (box.type === 'av1C' && box.end - box.start > 2) {
    const flags = bytes[box.start + 2];
    if (!(flags & 0x40)) return 8;
    return flags & 0x20 ? 12 : 10;
  }
  if (box.type === 'pixi' && box.end - box.start > 4) {
    const channels = bytes[box.start + 4];
    let most = 0;
    for (let c = 0; c < channels && box.start + 5 + c < box.end; c++) {
      most = Math.max(most, bytes[box.start + 5 + c]);
    }
    return most || null;
  }
  return null;
}

/**
 * What the file's main picture is, or null when `bytes` are no HEIF file,
 * hold no picture of a codec here (JPEG, uncompressed …), or are broken.
 * The start of a file will do while it holds the `meta` box.
 */
export function heifInfoOf(bytes: Uint8Array): HeifInfo | null {
  if (!isHeifFile(bytes)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const file = heifItemsOf(bytes);
  if (!file) return null;
  const { properties } = file;
  const own = (file.propertiesOf.get(file.primary) ?? [])
    .map(({ index }) => properties[index - 1])
    .filter(Boolean);

  // The codec and bits: the item's own, else (a grid) its tiles'.
  const codecs = own.some((box) => box.type === 'hvcC' || box.type === 'av1C')
    ? own
    : properties;
  const config = codecs.find(
    (box) => box.type === 'hvcC' || box.type === 'av1C',
  );
  if (!config) return null;
  const pixi = own.find((box) => box.type === 'pixi');
  const bits = (pixi && bitsOf(bytes, pixi)) || bitsOf(bytes, config);
  if (!bits) return null;

  const info: HeifInfo = {
    codec: config.type === 'hvcC' ? 'hevc' : 'av1',
    bits,
    transforms: [],
  };
  for (const box of own) {
    if (box.type === 'colr' && box.end - box.start >= 4) {
      const kind = text(bytes, box.start);
      if (kind === 'nclx' && box.end - box.start >= 11) {
        info.cicp = {
          primaries: view.getUint16(box.start + 4),
          transfer: view.getUint16(box.start + 6),
          matrix: view.getUint16(box.start + 8),
          fullRange: (bytes[box.start + 10] & 0x80) !== 0,
        };
      } else if ((kind === 'prof' || kind === 'rICC') && !info.icc) {
        info.icc = bytes.slice(box.start + 4, box.end);
      }
    } else if (box.type === 'irot' && box.end > box.start) {
      info.transforms.push({ kind: 'turn', quarters: bytes[box.start] & 3 });
    } else if (box.type === 'imir' && box.end > box.start) {
      info.transforms.push({
        kind: 'mirror',
        axis: (bytes[box.start] & 1) as 0 | 1,
      });
    }
  }
  return info;
}
