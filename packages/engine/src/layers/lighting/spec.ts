import { prop } from '../../schema';
import { defineLayer } from '../define';

type Values = Record<string, unknown>;
const kind =
  (...kinds: string[]) =>
  (values: Values) =>
    kinds.includes(String(values.light ?? 'spot'));

const place = (
  label: string,
  value: number,
  visible?: (v: Values) => boolean,
) =>
  prop.number({
    label,
    default: value,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
    visible,
  });

export const lighting = defineLayer({
  kind: 'lighting',
  label: 'Lighting effects',
  description:
    'Lights the photo with a lamp, as Photoshop’s Lighting Effects do: a spot, a point or the sun, its color and strength, and the photo’s brightness raised into a surface it falls on.',
  role: 'pixel',
  variants: 'light',
  props: {
    light: prop.select({
      label: 'Light',
      default: 'spot',
      options: [
        { value: 'spot', label: 'Spot' },
        { value: 'point', label: 'Point' },
        { value: 'infinite', label: 'Infinite' },
      ],
    }),
    x: place('Light across', 30),
    y: place('Light down', 20),
    toX: place('Aim across', 50, kind('spot')),
    toY: place('Aim down', 55, kind('spot')),
    spread: prop.number({
      label: 'Spread',
      hint: 'A spot’s cone, or how far a point light reaches.',
      default: 35,
      min: 1,
      max: 89,
      slider: true,
      visible: kind('spot', 'point'),
    }),
    intensity: prop.number({
      label: 'Intensity',
      default: 100,
      min: 0,
      max: 200,
      unit: '%',
      slider: true,
    }),
    ambience: prop.number({
      label: 'Ambience',
      hint: 'Light everywhere, before the lamp: below 0 the rest goes darker.',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
    color: prop.color({ label: 'Color', default: '#ffffff' }),
    height: prop.number({
      label: 'Texture',
      hint: 'How much the photo’s light parts stand up, so the lamp catches their sides.',
      default: 0,
      min: 0,
      max: 100,
      slider: true,
    }),
  },
  handles: {
    type: 'points',
    points: [
      {
        x: 'x',
        y: 'y',
        label: 'Where the light is',
        visible: kind('spot', 'point'),
      },
      {
        x: 'toX',
        y: 'toY',
        label: 'Where the light aims',
        visible: kind('spot'),
        line: { x: 'x', y: 'y' },
      },
      {
        x: 'x',
        y: 'y',
        label: 'Where the light comes from',
        visible: kind('infinite'),
        line: 'to-middle',
      },
    ],
  },
});
