import { FULL_RECT } from '../../core/place/geometry';
import { prop } from '../../schema';
import { defineLayer } from '../define';

export const balance = defineLayer({
  kind: 'balance',
  label: 'White balance',
  description:
    'Makes a part that should be white or grey neutral, which takes the color cast off the whole photo.',
  role: 'pixel',
  keepsScene: true,
  props: {
    area: prop.rect({
      label: 'Neutral area',
      free: 'anywhere',
      hint: 'Drag the frame onto something that should be white or grey, like a white background or a wall. The lightest part inside it turns neutral, so the frame can be loose.',
      default: FULL_RECT,
    }),
  },
  handles: { type: 'rect', prop: 'area' },
});
