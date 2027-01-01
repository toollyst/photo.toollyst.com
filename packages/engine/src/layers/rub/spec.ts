import { prop } from '../../schema';
import { defineLayer } from '../define';
import { SAMPLE_PROP, samplesBelow } from '../retouch';

export const rub = defineLayer({
  kind: 'rub',
  label: 'Rubbing',
  description:
    'Rubbed by a brush: smudge drags what is under it along like wet paint, blur softens, sharpen brings out detail without a halo. Each stroke works on what those before it left.',
  role: 'pixel',
  retouch: true,
  seesThrough: samplesBelow,
  props: {
    strokes: prop.strokes({
      label: 'Strokes',
      hint: 'Where to rub, each stroke its own way (rub) and strength.',
      holds: ['rub'],
      default: [],
    }),
    sample: SAMPLE_PROP,
  },
});
