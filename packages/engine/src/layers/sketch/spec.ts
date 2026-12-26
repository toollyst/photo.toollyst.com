import { prop } from '../../schema';
import { defineLayer } from '../define';

export const sketch = defineLayer({
  kind: 'sketch',
  label: 'Pencil sketch',
  description:
    'Turns the photo into a pencil drawing from its edges and shading.',
  role: 'pixel',
  props: {
    detail: prop.number({
      of: 'short',
      label: 'Line width',
      hint: 'Small values give fine lines, larger ones soft, broad shading.',
      default: 0.6,
      min: 0.1,
      max: 3,
      step: 0.1,
      unit: '%',
      slider: true,
    }),
    darkness: prop.number({
      label: 'Darkness',
      default: 40,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    color: prop.boolean({
      label: 'Keep colors',
      hint: 'Colored pencil instead of graphite.',
      default: false,
    }),
  },
});
