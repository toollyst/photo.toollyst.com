import { prop } from '../../schema';
import { defineLayer } from '../define';

const shifting = (values: Record<string, unknown>) => values.mode === 'shift';
const coloring = (values: Record<string, unknown>) =>
  values.mode === 'colorize';

export const hue = defineLayer({
  kind: 'hue',
  label: 'Hue',
  description:
    'Turns every color around the color wheel, or tints the whole photo one color.',
  role: 'pixel',
  keepsScene: true,
  props: {
    mode: prop.select({
      label: 'Mode',
      default: 'shift',
      options: [
        { value: 'shift', label: 'Shift hue' },
        { value: 'colorize', label: 'Colorize' },
      ],
    }),
    shift: prop.number({
      label: 'Hue',
      default: 0,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: shifting,
    }),
    color: prop.number({
      label: 'Color',
      hint: 'A position on the color wheel: 0 is red, 120 green, 240 blue.',
      default: 30,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: coloring,
    }),
    saturation: prop.number({
      label: 'Saturation',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
      visible: shifting,
    }),
    strength: prop.number({
      label: 'Color strength',
      default: 45,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: coloring,
    }),
    lightness: prop.number({
      label: 'Lightness',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
  },
});
