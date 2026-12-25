import { type NumberProp, prop } from '../../schema';
import { defineLayer } from '../define';

/** The color bands the mixer adjusts, with each band's center on the color wheel. */
export const MIXER_BANDS = [
  { id: 'red', label: 'Red', hue: 0 },
  { id: 'orange', label: 'Orange', hue: 30 },
  { id: 'yellow', label: 'Yellow', hue: 60 },
  { id: 'green', label: 'Green', hue: 120 },
  { id: 'aqua', label: 'Aqua', hue: 180 },
  { id: 'blue', label: 'Blue', hue: 240 },
  { id: 'purple', label: 'Purple', hue: 270 },
  { id: 'magenta', label: 'Magenta', hue: 300 },
] as const;

const MIXER_CHANNELS = [
  { id: 'Hue', label: 'hue', hint: 'Turns this color toward its neighbours.' },
  {
    id: 'Saturation',
    label: 'saturation',
    hint: 'Makes this color stronger or grayer.',
  },
  {
    id: 'Luminance',
    label: 'luminance',
    hint: 'Makes this color brighter or darker.',
  },
] as const;

type Key =
  `${(typeof MIXER_BANDS)[number]['id']}${(typeof MIXER_CHANNELS)[number]['id']}`;

const props = Object.fromEntries(
  MIXER_BANDS.flatMap((band) =>
    MIXER_CHANNELS.map((channel) => [
      `${band.id}${channel.id}`,
      prop.number({
        label: `${band.label} ${channel.label}`,
        hint: channel.hint,
        default: 0,
        min: -100,
        max: 100,
        slider: true,
      }),
    ]),
  ),
) as Record<Key, NumberProp>;

export const mixer = defineLayer({
  kind: 'mixer',
  label: 'Color mixer',
  description:
    'Changes the hue, saturation and brightness of one color at a time, like only the blues of a sky.',
  role: 'pixel',
  keepsScene: true,
  props,
});
