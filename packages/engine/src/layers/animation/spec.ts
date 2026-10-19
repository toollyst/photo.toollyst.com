import { prop } from '../../schema';
import { defineLayer } from '../define';

export const animation = defineLayer({
  kind: 'animation',
  label: 'Animation',
  description:
    'Frames, as Photoshop’s frame animation: each shows for its delay and hides, shows, moves or fades layers; saved as an animated GIF or PNG. The pixels pass through.',
  role: 'output',
  props: {
    frames: prop.frames({
      label: 'Frames',
      hint: 'In order: how long each shows, and how its layers differ from the document.',
      default: [],
    }),
    loop: prop.number({
      label: 'Plays',
      hint: 'How many times it plays; 0 forever.',
      default: 0,
      min: 0,
      max: 100,
    }),
    format: prop.select({
      label: 'Format',
      default: 'gif',
      options: [
        { value: 'gif', label: 'GIF' },
        { value: 'apng', label: 'Animated PNG' },
      ],
    }),
    dither: prop.boolean({
      label: 'Dither',
      hint: 'Mixes the GIF’s 256 colors in a fine pattern for smoother shades.',
      default: true,
      visible: (values) => values.format !== 'apng',
    }),
  },
});
