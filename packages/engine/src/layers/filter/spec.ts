import { prop } from '../../schema';
import { defineLayer } from '../define';

export const FILTER_LOOKS = [
  { value: 'bw', label: 'Black & white' },
  { value: 'noir', label: 'Noir' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'vintage', label: 'Vintage' },
  { value: 'film', label: 'Film' },
  { value: 'fade', label: 'Faded' },
  { value: 'golden', label: 'Golden hour' },
  { value: 'warm', label: 'Warm' },
  { value: 'cool', label: 'Cool' },
  { value: 'vivid', label: 'Vivid' },
  { value: 'chrome', label: 'Chrome' },
  { value: 'invert', label: 'Invert' },
] as const;

export const filter = defineLayer({
  kind: 'filter',
  label: 'Filter',
  description: 'A ready-made color look, mixed in by strength.',
  role: 'pixel',
  keepsScene: true,
  variants: 'look',
  props: {
    look: prop.select({
      label: 'Look',
      default: 'film',
      options: FILTER_LOOKS,
    }),
    amount: prop.number({
      label: 'Strength',
      default: 100,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
  },
});
