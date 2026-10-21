import { MATTING_METHODS } from '../../filters/matting';
import { prop } from '../../schema';
import { defineLayer } from '../define';

/**
 * Photoshop's Layer › Matting on what is under it (on a layer, that
 * layer's contents): a cutout's soft edge loses what it was cut from.
 */
export const matting = defineLayer({
  kind: 'matting',
  label: 'Matting',
  description:
    'Cleans a cutout’s soft edge of what it was cut from: Defringe gives the pixels near its clear edge the colors of those farther in; Remove Black Matte and Remove White Matte take out the black or white it was mixed with.',
  role: 'pixel',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'defringe',
      options: MATTING_METHODS.map((value) => ({
        value,
        label:
          value === 'defringe'
            ? 'Defringe'
            : value === 'black'
              ? 'Remove black matte'
              : 'Remove white matte',
      })),
    }),
    width: prop.number({
      label: 'Width',
      hint: 'How far in from the clear edge the colors are replaced.',
      default: 1,
      min: 1,
      max: 200,
      unit: 'px',
      slider: true,
      visible: (values) => values.method === 'defringe',
    }),
  },
});
