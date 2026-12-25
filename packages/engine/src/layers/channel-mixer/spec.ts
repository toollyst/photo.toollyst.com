import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

export const MIX_OUTPUTS = [
  { id: 'red', label: 'Red output' },
  { id: 'green', label: 'Green output' },
  { id: 'blue', label: 'Blue output' },
] as const;

export const MIX_SOURCES = [
  { id: 'Red', key: 'red', label: 'from red' },
  { id: 'Green', key: 'green', label: 'from green' },
  { id: 'Blue', key: 'blue', label: 'from blue' },
  { id: 'Constant', key: 'constant', label: 'constant' },
] as const;

type Key =
  `${(typeof MIX_OUTPUTS)[number]['id']}${(typeof MIX_SOURCES)[number]['id']}`;

const rows = Object.fromEntries(
  MIX_OUTPUTS.flatMap((output) =>
    MIX_SOURCES.map((source) => [
      `${output.id}${source.id}`,
      prop.number({
        label: `${output.label} ${source.label}`,
        // Each output starts as itself: red from red, and so on.
        default: source.key === output.id ? 100 : 0,
        min: -200,
        max: 200,
        unit: '%',
        slider: true,
        visible:
          output.id === 'red' ? undefined : (values) => !values.monochrome,
      }),
    ]),
  ),
) as Record<Key, NumberProp>;

export const channelMixer = defineLayer({
  kind: 'channel-mixer',
  label: 'Channel mixer',
  description:
    'Builds each color channel from a mix of the red, green and blue channels; in monochrome, one gray from a mix.',
  role: 'pixel',
  keepsScene: true,
  props: {
    monochrome: prop.boolean({
      label: 'Monochrome',
      hint: 'One gray from the red output’s mix.',
      default: false,
    }),
    linear: prop.boolean({
      label: 'In linear light',
      hint: 'Mixes the light itself rather than the stored values, as SVG filters do; the constant is a share of full light.',
      default: false,
    }),
    ...rows,
  },
});
