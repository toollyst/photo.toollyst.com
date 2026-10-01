import { prop } from '../../schema';
import { defineLayer } from '../define';

export const NO_LUT = { name: '', data: '' };

export const lut = defineLayer({
  kind: 'lut',
  label: 'LUT',
  description:
    'Recolors the photo through a color lookup table from a .cube file, the format video and photo apps export looks in.',
  role: 'pixel',
  props: {
    lut: prop.lut({
      label: 'LUT file',
      hint: 'A .cube file, 3D or 1D. Big tables are resampled to 17 points per side, a common LUT size.',
      default: NO_LUT,
    }),
  },
});
