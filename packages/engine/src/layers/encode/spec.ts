import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FORMAT_OPTIONS } from '../options';

const lossy = (values: Record<string, unknown>) =>
  values.format !== 'image/png' && values.format !== 'image/gif';

/** A palette file: GIF, or PNG-8. */
const indexed = (values: Record<string, unknown>) =>
  values.format === 'image/gif' ||
  (values.format === 'image/png' && values.png8 === true);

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
