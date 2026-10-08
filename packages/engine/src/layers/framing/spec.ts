import { prop } from '../../schema';
import { defineLayer } from '../define';
import { FIXED_ASPECT_OPTIONS } from '../options';

export const framing = defineLayer({
  kind: 'framing',
  label: 'Center subject',
  description:
    'Finds the main subject with an AI model that runs on the device, then makes the image a ratio around it, centred with the same margin on every side. Space past the photo is filled with a color.',
  role: 'geometry',
  heavy: true,
  props: {
    aspect: prop.select({
      label: 'Aspect ratio',
      hint: 'Any ratio written as width:height works, e.g. 1080:566.',
      default: '1:1',
      options: [
        { value: 'keep', label: 'Same as photo' },
        ...FIXED_ASPECT_OPTIONS,
      ],
      custom: true,
    }),
    margin: prop.number({
      label: 'Margin',
      hint: 'Space between the subject and the edges, a share of the shorter side. 7.5% makes the subject 85% of the image.',
      default: 7.5,
      min: 0,
      max: 40,
      step: 0.5,
      unit: '%',
      slider: true,
    }),
    align: prop.select({
      label: 'Position',
      hint: 'On the bottom margin suits shoes and bottles: they stand on the same line in every photo.',
      default: 'center',
      options: [
        { value: 'center', label: 'Centered' },
        { value: 'bottom', label: 'On the bottom margin' },
      ],
    }),
    background: prop.color({
      label: 'Background',
      hint: 'Fills the space past the edges of the photo.',
      default: '#ffffff',
      alpha: true,
    }),
  },
});
