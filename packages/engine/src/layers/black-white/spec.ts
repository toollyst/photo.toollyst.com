import { DEFAULT_GRAY_WEIGHTS } from '../../adjust/channels';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const weight = (key: keyof typeof DEFAULT_GRAY_WEIGHTS, label: string) =>
  prop.number({
    label,
    hint: 'How light this color turns in the gray.',
    default: DEFAULT_GRAY_WEIGHTS[key],
    min: -200,
    max: 300,
    unit: '%',
    slider: true,
  });

export const blackWhite = defineLayer({
  kind: 'black-white',
  label: 'Black & white',
  description:
    'Turns the photo gray, choosing how light each color becomes, with an optional tint.',
  role: 'pixel',
  keepsScene: true,
  props: {
    reds: weight('reds', 'Reds'),
    yellows: weight('yellows', 'Yellows'),
    greens: weight('greens', 'Greens'),
    cyans: weight('cyans', 'Cyans'),
    blues: weight('blues', 'Blues'),
    magentas: weight('magentas', 'Magentas'),
    tint: prop.boolean({ label: 'Tint', default: false }),
    tintHue: prop.number({
      label: 'Tint hue',
      default: 35,
      min: 0,
      max: 360,
      unit: '°',
      slider: true,
      visible: (values) => values.tint === true,
    }),
    tintSaturation: prop.number({
      label: 'Tint saturation',
      default: 25,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.tint === true,
    }),
  },
});
