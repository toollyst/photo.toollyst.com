import { SELECTIVE_COLORS } from '../../adjust/selective-color';
import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

export const SELECTIVE_LABELS: Record<
  (typeof SELECTIVE_COLORS)[number],
  string
> = {
  reds: 'Reds',
  yellows: 'Yellows',
  greens: 'Greens',
  cyans: 'Cyans',
  blues: 'Blues',
  magentas: 'Magentas',
  whites: 'Whites',
  neutrals: 'Neutrals',
  blacks: 'Blacks',
};

export const SELECTIVE_INKS = [
  { id: 'Cyan', key: 'cyan', label: 'cyan' },
  { id: 'Magenta', key: 'magenta', label: 'magenta' },
  { id: 'Yellow', key: 'yellow', label: 'yellow' },
  { id: 'Black', key: 'black', label: 'black' },
] as const;

type Key =
  `${(typeof SELECTIVE_COLORS)[number]}${(typeof SELECTIVE_INKS)[number]['id']}`;

const inks = Object.fromEntries(
  SELECTIVE_COLORS.flatMap((color) =>
    SELECTIVE_INKS.map((ink) => [
      `${color}${ink.id}`,
      prop.number({
        label: `${SELECTIVE_LABELS[color]} ${ink.label}`,
        default: 0,
        min: -100,
        max: 100,
        unit: '%',
        slider: true,
      }),
    ]),
  ),
) as Record<Key, NumberProp>;

export const selectiveColor = defineLayer({
  kind: 'selective-color',
  label: 'Selective color',
  description:
    'Adds or takes away cyan, magenta, yellow and black in one color of the photo at a time: its reds, its blues, its whites.',
  role: 'pixel',
  keepsScene: true,
  props: {
    method: prop.select({
      label: 'Method',
      hint: 'Relative changes each color by how much ink it already has; absolute by the full amount.',
      default: 'relative',
      options: [
        { value: 'relative', label: 'Relative' },
        { value: 'absolute', label: 'Absolute' },
      ],
    }),
    ...inks,
  },
});
