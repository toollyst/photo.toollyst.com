import { prop } from '../../schema';
import { defineLayer } from '../define';
import { REGION_PROPS } from '../region';

export const pixelate = defineLayer({
  kind: 'pixelate',
  label: 'Pixelate',
  description:
    'Photoshop’s Pixelate filters: big square pixels (Mosaic), flat cells (Crystallize), dots (Pointillize), dots or lines of pure color (Mezzotint), clumps of like color (Facet), four offset copies (Fragment).',
  role: 'pixel',
  variants: 'method',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'mosaic',
      options: [
        { value: 'mosaic', label: 'Mosaic' },
        { value: 'crystallize', label: 'Crystallize' },
        { value: 'pointillize', label: 'Pointillize' },
        { value: 'mezzotint', label: 'Mezzotint' },
        { value: 'facet', label: 'Facet' },
        { value: 'fragment', label: 'Fragment' },
      ],
    }),
    // Photoshop's Mosaic cells are 2–200 px, Crystallize's and
    // Pointillize's 3–300 (RT-180; was 0.2–12%).
    size: prop.number({
      of: 'long',
      label: 'Pixel size',
      hint: 'A share of the longer side of the image.',
      default: 2,
      min: 0.01,
      max: 30,
      sliderMin: 0.2,
      sliderMax: 12,
      step: 0.1,
      unit: '%',
      slider: true,
      visible: (values) =>
        ['mosaic', 'crystallize', 'pointillize', undefined].includes(
          values.method as string | undefined,
        ),
    }),
    background: prop.color({
      label: 'Background',
      hint: 'Between the dots.',
      default: '#ffffff',
      visible: (values) => values.method === 'pointillize',
    }),
    mezzotint: prop.select({
      label: 'Type',
      default: 'dots',
      options: [
        { value: 'dots', label: 'Dots' },
        { value: 'lines', label: 'Lines' },
        { value: 'strokes', label: 'Strokes' },
      ],
      visible: (values) => values.method === 'mezzotint',
    }),
    levels: prop.number({
      label: 'Colors per channel',
      hint: '0 keeps every color. 2–8 gives a retro, poster look.',
      default: 0,
      min: 0,
      max: 16,
      slider: true,
      visible: (values) => (values.method ?? 'mosaic') === 'mosaic',
    }),
    ...REGION_PROPS,
  },
  handles: { type: 'rect', prop: 'area' },
});
