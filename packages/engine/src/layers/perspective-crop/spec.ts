import { prop } from '../../schema';
import { defineLayer } from '../define';
import { ASPECT_OPTIONS } from '../options';

export const perspectiveCrop = defineLayer({
  kind: 'perspective-crop',
  label: 'Perspective crop',
  description:
    'Crops to four corners and makes them a straight rectangle: a sign, a page or a painting shot from the side, as seen face on.',
  role: 'geometry',
  props: {
    top: prop.line({
      label: 'Top edge',
      hint: 'From the top left corner to the top right one.',
      default: { x1: 0, y1: 0, x2: 1, y2: 0 },
    }),
    bottom: prop.line({
      label: 'Bottom edge',
      hint: 'From the bottom left corner to the bottom right one.',
      default: { x1: 0, y1: 1, x2: 1, y2: 1 },
    }),
    aspect: prop.select({
      label: 'Aspect ratio',
      hint: 'Free takes the shape the corners have; any ratio written as width:height works, e.g. 210:297 for A4.',
      default: 'free',
      options: ASPECT_OPTIONS,
      custom: true,
    }),
  },
});
