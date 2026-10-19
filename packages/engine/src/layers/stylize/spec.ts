import { prop } from '../../schema';
import { defineLayer } from '../define';

type Values = Record<string, unknown>;
const method =
  (...methods: string[]) =>
  (values: Values) =>
    methods.includes(String(values.method ?? 'emboss'));

export const stylize = defineLayer({
  kind: 'stylize',
  label: 'Stylize',
  description:
    'Photoshop’s Stylize filters: emboss, find edges, solarize and oil paint.',
  role: 'pixel',
  props: {
    method: prop.select({
      label: 'Method',
      default: 'emboss',
      options: [
        { value: 'emboss', label: 'Emboss' },
        { value: 'edges', label: 'Find edges' },
        { value: 'solarize', label: 'Solarize' },
        { value: 'oil', label: 'Oil paint' },
      ],
    }),
    angle: prop.number({
      label: 'Angle',
      hint: 'Where the light comes from.',
      default: 135,
      min: -180,
      max: 180,
      unit: '°',
      slider: true,
      visible: method('emboss'),
    }),
    height: prop.number({
      label: 'Height',
      hint: 'How deep the relief is.',
      default: 3,
      min: 1,
      max: 10,
      unit: 'px',
      slider: true,
      visible: method('emboss'),
    }),
    amount: prop.number({
      label: 'Amount',
      default: 100,
      min: 1,
      max: 500,
      unit: '%',
      slider: true,
      visible: method('emboss'),
    }),
    brush: prop.number({
      label: 'Brush size',
      hint: 'How wide the strokes are.',
      default: 4,
      min: 1,
      max: 30,
      unit: 'px',
      slider: true,
      visible: method('oil'),
    }),
  },
});
