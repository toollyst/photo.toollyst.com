import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SAMPLE_PROP, samplesBelow } from '../retouch';

export const dodge = defineLayer({
  kind: 'dodge',
  label: 'Dodge & burn',
  description:
    'Lightens (dodge) or darkens (burn) where you brush, or takes color out or adds it (sponge). Strokes build up.',
  role: 'pixel',
  keepsScene: true,
  retouch: true,
  seesThrough: samplesBelow,
  overlay: true,
  props: {
    mode: prop.select({
      label: 'Tool',
      default: 'dodge',
      options: [
        { value: 'dodge', label: 'Dodge: lighten' },
        { value: 'burn', label: 'Burn: darken' },
        { value: 'desaturate', label: 'Sponge: less color' },
        { value: 'saturate', label: 'Sponge: more color' },
      ],
    }),
    range: prop.select({
      label: 'Range',
      hint: 'The tones changed most. The others change less.',
      default: 'midtones',
      options: [
        { value: 'shadows', label: 'Shadows' },
        { value: 'midtones', label: 'Midtones' },
        { value: 'highlights', label: 'Highlights' },
      ],
      visible: (values) => values.mode === 'dodge' || values.mode === 'burn',
    }),
    exposure: prop.number({
      label: 'Strength',
      default: 50,
      min: 1,
      max: 100,
      unit: '%',
      slider: true,
    }),
    strokes: prop.strokes({
      label: 'Strokes',
      hint: 'Where to lighten, darken or change color. Overlapping strokes build up.',
      default: [],
    }),
    sample: SAMPLE_PROP,
  },
});
