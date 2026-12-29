import { prop } from '../../schema';
import { defineLayer } from '../define';

/** The most shots merged with one: no more than a phone's burst or a deep focus stack holds. */
export const MOST_SHOTS = 199;

export const stack = defineLayer({
  kind: 'stack',
  label: 'Merge photos',
  description:
    'Merges this photo with other shots of the same scene, lined up first: HDR from a bracket of exposures, focus stacking, or a stack that clears passers-by (median), smooths noise or makes a long exposure (mean), or keeps the lights (lighten) or the shadows (darken).',
  role: 'pixel',
  heavy: true,
  oneByOne: true,
  props: {
    photos: prop.photos({
      label: 'Other shots',
      hint: 'This photo is the reference the others line up to. Pick the other open shots of the same scene.',
      default: [],
      max: MOST_SHOTS,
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
    ghosts: prop.select({
      label: 'Remove ghosts',
      hint: 'HDR: what moved between the shots shows once, as it is in this photo.',
      default: 'off',
      options: [
        { value: 'off', label: 'Off' },
        { value: 'low', label: 'Low' },
        { value: 'medium', label: 'Standard' },
        { value: 'high', label: 'High' },
      ],
    }),
    showGhosts: prop.boolean({
      label: 'Show what is removed',
      hint: 'Red where only this photo shows, to look at while choosing.',
      default: false,
    }),
  },
});
