import { prop } from '../../schema';
import { defineLayer } from '../define';

export const paint = defineLayer({
  kind: 'paint',
  label: 'Paint',
  description:
    'Brush strokes painted on the photo, each in its own color and softness. The eraser takes paint away.',
  role: 'pixel',
  content: true,
  overlay: true,
  props: {
    strokes: prop.strokes({ label: 'Strokes', default: [] }),
  },
});
