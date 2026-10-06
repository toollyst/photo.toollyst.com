import {
  type BoundField,
  defineTool,
  type FormValues,
  MIXER_BANDS,
  prop,
} from '@photo/engine';
import { PaletteIcon } from 'lucide-react';

import { listChanges, signed } from '../labels';

const CHANNELS = [
  { value: 'Hue', label: 'Hue', short: 'hue' },
  { value: 'Saturation', label: 'Saturation', short: 'sat' },
  { value: 'Luminance', label: 'Luminance', short: 'lum' },
] as const;

/** One slider per color for each channel, shown while that channel is chosen. */
const sliders: Record<string, BoundField> = Object.fromEntries(
  CHANNELS.flatMap((channel) =>
    MIXER_BANDS.map((band) => [
      `${band.id}${channel.value}`,
      {
        bind: `mix.${band.id}${channel.value}`,
        label: band.label,
        visible: (values) => values.adjust === channel.value,
      } satisfies BoundField,
    ]),
  ),
);

export const hslColorMixer = defineTool({
  id: 'hsl-color-mixer',
  slug: 'hsl-color-mixer',
  name: 'HSL Color Mixer',
  description:
    'Change one color at a time: make a sky bluer, grass less yellow, or skin tones brighter, and leave the other colors alone.',
  category: 'adjust',
  icon: PaletteIcon,
  keywords: [
    'hsl',
    'color mixer',
    'selective color',
    'change one color',
    'hue saturation luminance',
    'sky color',
  ],
  layers: [{ id: 'mix', kind: 'mixer' }],
  fields: {
    adjust: {
      prop: prop.select({
        label: 'Adjust',
        default: 'Saturation',
        options: CHANNELS.map(({ value, label }) => ({ value, label })),
      }),
      // Only picks which sliders show, so switching it changes no pixels.
      apply: () => undefined,
    },
    ...sliders,
  },
  summarize: (values: FormValues, t) =>
    listChanges(
      MIXER_BANDS.flatMap((band) =>
        CHANNELS.flatMap((channel) => {
          const value = values[`${band.id}${channel.value}`];
          if (!value) return [];
          // "red sat": the color, then what of it changed.
          const label = t('{color} {channel}', {
            color: t(band.id),
            channel: t(channel.short),
          });
          return signed(label, value);
        }),
      ),
      t,
    ),
});
