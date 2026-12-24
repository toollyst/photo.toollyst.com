import { PSD_TYPE } from '../../codecs/psd-writer';
import type { OutputSettings } from '../../core/types';
import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FORMAT_OPTIONS, RGB_SPACE_OPTIONS } from '../options';

const lossy = (values: Record<string, unknown>) =>
  values.format !== 'image/png' &&
  values.format !== 'image/gif' &&
  values.format !== EXR;

/** OpenEXR's type: floats of linear light, 16 (half) or 32 bits a sample. */
export const EXR = 'image/x-exr';

/** A palette file: GIF, or PNG-8. */
const indexed = (values: Record<string, unknown>) =>
  values.format === 'image/gif' ||
  (values.format === 'image/png' && values.png8 === true);

/**
 * Formats "Same as original" keeps. Not GIF: an edited photo in 256 colors
 * is a loss to choose (a GIF source saves as PNG).
 */
const KEPT = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/tiff',
];

/** The file type an output of `format` is: `keep` the source's when that can be written, else PNG. */
export function outputTypeOf(format: string, sourceType: string): string {
  if (format !== 'keep') return format;
  return KEPT.includes(sourceType) ? sourceType : 'image/png';
}

/** How a photo without an output layer saves: as its source, at 92%. */
export const DEFAULT_OUTPUT: OutputSettings = {
  format: 'keep',
  quality: 92,
  targetKB: 0,
  shrink: false,
  matte: '#ffffff',
};

/** Bits a sample the output layer can ask for; Auto is the source's. */
export type OutputDepth = 'auto' | 8 | 16 | 32;

/**
 * Bits a sample of a source whose own aren't told: 8. Auto is the bits of
 * the file the photo came from, which the photo keeps from the day it
 * opens (the editor's `Photo.sourceBits`, given to the worker with the
 * file: `renderEngine.open`).
 */
export const SOURCE_BITS = 8;

/** A Photoshop file's type: 8, 16 or 32 bits a channel (its layers kept). */
export const PSD = PSD_TYPE;

/**
 * The most bits a sample a file of `type` holds: a 16-bit PNG (not
 * PNG-8), a 32-bit float TIFF, OpenEXR or Photoshop file; every other
 * file 8.
 */
export function mostBitsOf(type: string, png8 = false): 8 | 16 | 32 {
  if (type === 'image/tiff' || type === EXR || type === PSD) return 32;
  return type === 'image/png' && !png8 ? 16 : 8;
}

/** The fewest bits a sample a file of `type` holds: OpenEXR's half floats, 16; every other file 8. */
export const leastBitsOf = (type: string): 8 | 16 => (type === EXR ? 16 : 8);

/** A source's bits as a file's: 8, 16 or 32 (a 10- or 12-bit file is kept in 16). */
const sourceBitsOf = (bits: number): 8 | 16 | 32 =>
  bits > 16 ? 32 : bits > 8 ? 16 : 8;

/**
 * The bits a sample a file of `type` is written at for `depth`: Auto the
 * source's, and never more than the type holds (`cut` when it holds
 * fewer than asked: a PNG asked for 32 is 16), nor fewer (an OpenEXR is
 * at least half floats: 8 bits asked are 16).
 */
export function outputBitsOf(
  type: string,
  depth: OutputDepth = 'auto',
  png8 = false,
  sourceBits: number = SOURCE_BITS,
): { bits: 8 | 16 | 32; cut: boolean } {
  const most = mostBitsOf(type, png8);
  const asked = Math.max(
    depth === 'auto' ? sourceBitsOf(sourceBits) : depth,
    leastBitsOf(type),
  );
  return asked <= most
    ? { bits: asked as 8 | 16 | 32, cut: false }
    : { bits: most, cut: depth !== 'auto' };
}

export const encode = defineLayer({
  kind: 'encode',
  label: 'Output format',
  description:
    'Sets the file format and compression of the result. Pixels pass through.',
  role: 'output',
  props: {
    format: prop.select({
      label: 'Format',
      default: 'keep',
      options: FORMAT_OPTIONS,
    }),
    png8: prop.boolean({
      label: 'PNG-8',
      hint: 'At most 256 colors: smaller for flat art, logos and icons.',
      default: false,
      visible: (values) => values.format === 'image/png',
    }),
    depth: prop.select<OutputDepth>({
      label: 'Bit depth',
      hint: 'Bits a color sample. Auto keeps the original’s. PNG holds 8 or 16, TIFF 8, 16 or 32 (floating point, nothing cut), OpenEXR 16 or 32 (floating point), the Photoshop file Export saves 8, 16 or 32 (its layers kept), other formats 8.',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Auto' },
        { value: 8, label: '8 bits' },
        { value: 16, label: '16 bits' },
        { value: 32, label: '32 bits' },
      ],
      visible: (values) =>
        values.format === 'keep' ||
        values.format === 'image/tiff' ||
        values.format === EXR ||
        (values.format === 'image/png' && values.png8 !== true),
    }),
    profile: prop.select({
      label: 'Embedded profile',
      hint: 'The RGB space the numbers are in, its profile embedded in a JPEG, PNG or TIFF (none for sRGB); a 32-bit TIFF holds its linear light. Convert to profile puts the numbers in it; Export’s color space sets both.',
      default: 'srgb',
      options: RGB_SPACE_OPTIONS,
      visible: () => false,
    }),
    hdr: prop.boolean({
      label: 'HDR',
      hint: 'A JPEG or AVIF of a photo with light brighter than white holds that light too (a gain map): brighter than white on an HDR screen, its SDR picture everywhere else. Any other photo’s file is as without it.',
      default: false,
      visible: (values) =>
        values.format === 'image/jpeg' || values.format === 'image/avif',
    }),
    colors: prop.number({
      label: 'Colors',
      hint: 'At most this many colors in the file.',
      default: 256,
      min: 2,
      max: 256,
      slider: true,
      visible: indexed,
    }),
    dither: prop.boolean({
      label: 'Dither',
      hint: 'Mixes the colors in a fine pattern for shades the palette lacks.',
      default: true,
      visible: indexed,
    }),
    mode: prop.select({
      label: 'Compress by',
      default: 'quality',
      options: [
        { value: 'quality', label: 'Quality' },
        { value: 'size', label: 'Target size' },
      ],
      visible: lossy,
    }),
    quality: prop.number({
      label: 'Quality',
      hint: 'Lower is smaller. Around 80% is hard to tell apart from the original.',
      default: 82,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => lossy(values) && values.mode === 'quality',
    }),
    targetKB: prop.number({
      label: 'Target size',
      hint: 'The file ends up at or just under this size.',
      default: 200,
      min: 5,
      max: 50000,
      unit: 'KB',
      visible: (values) => lossy(values) && values.mode === 'size',
    }),
    shrink: prop.boolean({
      label: 'Shrink if needed',
      hint: 'Reduces the pixel size when quality alone can’t reach the target.',
      default: true,
      visible: (values) => lossy(values) && values.mode === 'size',
    }),
    matte: prop.color({
      label: 'Background',
      hint: 'JPEG has no transparency, so transparent areas get this color.',
      default: '#ffffff',
      visible: (values) =>
        values.format === 'image/jpeg' || values.format === 'keep',
    }),
  },
});
