import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FROM_PROPS, PLANE_PROPS, SAMPLE_PROP, samplesBelow } from '../retouch';

export const clone = defineLayer({
  kind: 'clone',
  label: 'Clone stamp',
  description:
    'Copies pixels from one part of the photo onto another with soft brush strokes, e.g. to cover a blemish or double an object.',
  role: 'pixel',
  retouch: true,
  seesThrough: samplesBelow,
  overlay: true,
  props: {
    strokes: prop.strokes({
      label: 'Strokes',
      holds: ['source'],
      copiesFrom: 'photos',
      hint: 'Each stroke copies from the point it was sampled at, keeping the same offset.',
      default: [],
    }),
    sample: SAMPLE_PROP,
    ...FROM_PROPS,
    ...PLANE_PROPS,
  },
});
