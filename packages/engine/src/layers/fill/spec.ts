import { prop } from '../../schema';
import { defineLayer } from '../define';
import { fillVector } from './vector';

export const fill = defineLayer({
  kind: 'fill',
  label: 'Color fill',
  description:
    'Covers the image with one color. Lower its opacity or pick a blend mode to tint the photo.',
  role: 'pixel',
  content: true,
  vector: fillVector,
  overlay: true,
  props: {
    color: prop.color({ label: 'Color', default: '#1d4ed8' }),
  },
});
