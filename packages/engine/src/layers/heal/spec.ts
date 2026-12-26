import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FROM_PROPS, PLANE_PROPS, SAMPLE_PROP, samplesBelow } from '../retouch';

export const heal = defineLayer({
  kind: 'heal',
  label: 'Healing brush',
  description:
    'Brush over blemishes and spots: texture comes from a source, or from nearby, and takes on the color around the stroke so the fix doesn’t show.',
  role: 'pixel',
  keepsScene: true,
  retouch: true,
  seesThrough: samplesBelow,
  overlay: true,
  props: {
    strokes: prop.strokes({
      label: 'Strokes',
      holds: ['source'],
      copiesFrom: 'photos',
      hint: 'A stroke with a source copies its texture from there. Without one it finds a source nearby (spot healing).',
      default: [],
    }),
    sample: SAMPLE_PROP,
    ...FROM_PROPS,
    ...PLANE_PROPS,
  },
});
