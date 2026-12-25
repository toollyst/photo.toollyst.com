import { prop } from '../../schema';
import { defineLayer } from '../define';

export const NO_LUT = { name: '', asset: '' };

export const lut = defineLayer({
  kind: 'lut',
  label: 'LUT',
  description:
    'Recolors the photo through a color lookup table from a .cube file, the format video and photo apps export looks in.',
  role: 'pixel',
  keepsScene: true,
  props: {
    lut: prop.lut({
      label: 'LUT file',
      hint: 'A .cube file, 3D or 1D, kept as it is: its own points (up to 256 a side) and colors, nothing rounded.',
      default: NO_LUT,
    }),
  },
});
