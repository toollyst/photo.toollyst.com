import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

export const GRADE_RANGES = [
  { id: 'shadows', label: 'Shadows' },
  { id: 'midtones', label: 'Midtones' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'global', label: 'Global' },
] as const;

type Key =
  `${(typeof GRADE_RANGES)[number]['id']}${'Hue' | 'Saturation' | 'Luminance'}`;

const grades = Object.fromEntries(
  GRADE_RANGES.flatMap((range) => [
    [
      `${range.id}Hue`,
      prop.number({
        label: `${range.label} hue`,
        default: 0,
        min: 0,
        max: 360,
        unit: '°',
        slider: true,
      }),
    ],
    [
      `${range.id}Saturation`,
      prop.number({
        label: `${range.label} saturation`,
        default: 0,
        min: 0,
        max: 100,
        slider: true,
      }),
    ],
    [
      `${range.id}Luminance`,
      prop.number({
        label: `${range.label} luminance`,
        default: 0,
        min: -100,
        max: 100,
        slider: true,
      }),
    ],
  ]),
) as Record<Key, NumberProp>;

export const colorGrading = defineLayer({
  kind: 'color-grading',
  label: 'Color grading',
  description:
    'Tints the shadows, midtones and highlights each their own color, like teal shadows and warm highlights, and changes their brightness.',
  role: 'pixel',
  keepsScene: true,
  props: {
    ...grades,
    blending: prop.number({
      label: 'Blending',
      hint: 'How far the shadows, midtones and highlights reach into each other.',
      default: 50,
      min: 0,
      max: 100,
      slider: true,
    }),
    balance: prop.number({
      label: 'Balance',
      hint: 'Gives more of the tones to the highlights (right) or the shadows (left).',
      default: 0,
      min: -100,
      max: 100,
      slider: true,
    }),
  },
});
