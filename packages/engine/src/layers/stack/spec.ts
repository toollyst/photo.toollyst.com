import { prop } from '../../schema';
import { defineLayer } from '../define';

export const stack = defineLayer({
  kind: 'stack',
  label: 'Merge photos',
  description:
    'Merges this photo with other shots of the same scene, lined up first: HDR from a bracket of exposures (one mode evens them out, one keeps the light past white; camera RAW files are the most exact), focus stacking, or a stack that clears passers-by (median), smooths noise or makes a long exposure (mean), or keeps the lights (lighten) or the shadows (darken).',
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
      hint: 'HDR (keeps the light) puts the light of a bracket back together, past white too: lower the exposure to see it. RAW is the most exact, read from the camera’s data without the other photos’ edits; past white a JPEG’s is a guess.',
      default: 'hdr',
      options: [
        { value: 'hdr', label: 'HDR (exposure fusion)' },
        { value: 'light', label: 'HDR (keeps the light)' },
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
    cameras: prop.cameras({
      label: 'Camera data',
      default: [],
      visible: () => false,
    }),
  },
});
