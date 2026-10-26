import { prop } from '../../schema';
import { defineLayer } from '../define';

/** Paper sizes in points (1/72 inch), portrait. */
export const PAGE_SIZES: Record<string, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
  a5: [419.53, 595.28],
};

const onPaper = (values: Record<string, unknown>) => values.size !== 'fit';

export const pdf = defineLayer({
  kind: 'pdf',
  label: 'Save as PDF',
  description:
    'Saves the result as a PDF, one photo per page, with other open photos as the pages after it. The pixels pass through.',
  role: 'output',
  props: {
    photos: prop.photos({
      label: 'More pages',
      hint: 'This photo is page 1. Pick open photos for the pages after it.',
      default: [],
      max: Number.POSITIVE_INFINITY,
    }),
    size: prop.select({
      label: 'Page size',
      default: 'a4',
      options: [
        { value: 'a4', label: 'A4' },
        { value: 'letter', label: 'US Letter' },
        { value: 'legal', label: 'US Legal' },
        { value: 'a5', label: 'A5' },
        { value: 'fit', label: 'Same as photo' },
      ],
    }),
    orientation: prop.select({
      label: 'Orientation',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Match each photo' },
        { value: 'portrait', label: 'Portrait' },
        { value: 'landscape', label: 'Landscape' },
      ],
      visible: onPaper,
    }),
    margin: prop.select({
      label: 'Margin',
      default: 'small',
      options: [
        { value: 'none', label: 'None' },
        { value: 'small', label: 'Small' },
        { value: 'large', label: 'Large' },
      ],
      visible: onPaper,
    }),
    quality: prop.number({
      label: 'Image quality',
      hint: 'Lower makes a smaller PDF.',
      default: 85,
      min: 10,
      max: 100,
      unit: '%',
      slider: true,
    }),
    ppi: prop.number({
      label: 'Resolution',
      hint: "Pixels an inch of a page the same as the photo: the document's resolution, filled in as it is.",
      default: 0,
      min: 0,
      max: 10000,
      unit: 'ppi',
      visible: () => false,
    }),
  },
});
