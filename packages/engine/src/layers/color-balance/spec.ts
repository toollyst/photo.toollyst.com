import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

export const BALANCE_RANGES = [
  { id: 'shadows', label: 'Shadows' },
  { id: 'midtones', label: 'Midtones' },
  { id: 'highlights', label: 'Highlights' },
] as const;

export const BALANCE_AXES = [
  { id: 'Red', key: 'red', label: 'cyan – red' },
  { id: 'Green', key: 'green', label: 'magenta – green' },
  { id: 'Blue', key: 'blue', label: 'yellow – blue' },
] as const;

type Key =
  `${(typeof BALANCE_RANGES)[number]['id']}${(typeof BALANCE_AXES)[number]['id']}`;

const shifts = Object.fromEntries(
  BALANCE_RANGES.flatMap((range) =>
    BALANCE_AXES.map((axis) => [
      `${range.id}${axis.id}`,
      prop.number({
        label: `${range.label} ${axis.label}`,
        default: 0,
        min: -100,
        max: 100,
        slider: true,
      }),
    ]),
  ),
) as Record<Key, NumberProp>;

export const colorBalance = defineLayer({
  kind: 'color-balance',
  label: 'Color balance',
  description:
    'Moves the colors of the shadows, midtones and highlights each toward red or cyan, green or magenta, blue or yellow.',
  role: 'pixel',
  keepsScene: true,
  props: {
    ...shifts,
    preserveLuminosity: prop.boolean({
      label: 'Preserve luminosity',
      hint: 'Keeps each pixel as light as it was, so only the color changes.',
      default: true,
    }),
  },
});
