import { LINEAR_CURVE } from '../../core/curve';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const curve = defineLayer({
  kind: 'curve',
  label: 'Curves',
  description:
    'Remaps tones along a curve: an S shape adds contrast, raising the black end fades it, and a single channel tints the shadows or highlights.',
  role: 'pixel',
  props: {
    curve: prop.curve({
      label: 'Curve',
      hint: 'Drag a point to bend the curve. Press on the line to add a point; drag one off the box, or press Delete, to remove it. The two ends stay.',
      default: LINEAR_CURVE,
    }),
  },
});
