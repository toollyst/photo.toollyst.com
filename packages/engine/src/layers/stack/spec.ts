import { prop } from '../../schema';
import { defineLayer } from '../define';

export const stack = defineLayer({
  kind: 'stack',
  label: 'Merge photos',
  description:
    'Merges this photo with other shots of the same scene, lined up first: HDR from a bracket of exposures, focus stacking, or a stack that clears passers-by (median), smooths noise or makes a long exposure (mean), or keeps the lights (lighten) or the shadows (darken).',
  role: 'pixel',
  heavy: true,
  linesUp: true,
  props: {
    photos: prop.photos({
      label: 'Other shots',
      hint: 'This photo is the reference the others line up to. Pick the other open shots of the same scene.',
      default: [],
      max: Number.POSITIVE_INFINITY,
    }),
    mode: prop.select({
      label: 'Merge',
      default: 'hdr',
      options: [
        { value: 'hdr', label: 'HDR (exposure fusion)' },
        { value: 'focus', label: 'Focus stack' },
        { value: 'median', label: 'Median' },
        { value: 'mean', label: 'Mean' },
        { value: 'lighten', label: 'Lighten' },
        { value: 'darken', label: 'Darken' },
      ],
    }),
    align: prop.boolean({
      label: 'Align',
      hint: 'Lines the shots up first, for photos taken by hand.',
      default: true,
    }),
  },
});
