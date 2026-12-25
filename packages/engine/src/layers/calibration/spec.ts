import { prop } from '../../schema';
import { defineLayer } from '../define';

const slider = (label: string, hint: string) =>
  prop.number({
    label,
    hint,
    default: 0,
    min: -100,
    max: 100,
    slider: true,
  });

export const calibration = defineLayer({
  kind: 'calibration',
  label: 'Calibration',
  description:
    'Lightroom’s camera calibration: moves the red, green and blue primaries every color is made of, and tints the shadows. White stays white.',
  role: 'pixel',
  keepsScene: true,
  props: {
    shadowsTint: slider(
      'Shadows tint',
      'Green to the left, magenta to the right, most in the darkest parts.',
    ),
    redHue: slider(
      'Red primary hue',
      'Turns reds toward magenta (left) or orange (right), and every color with red in it.',
    ),
    redSaturation: slider(
      'Red primary saturation',
      'Makes the red in every color weaker or stronger.',
    ),
    greenHue: slider(
      'Green primary hue',
      'Turns greens toward yellow (left) or cyan (right).',
    ),
    greenSaturation: slider(
      'Green primary saturation',
      'Makes the green in every color weaker or stronger.',
    ),
    blueHue: slider(
      'Blue primary hue',
      'Turns blues toward cyan (left) or purple (right).',
    ),
    blueSaturation: slider(
      'Blue primary saturation',
      'Makes the blue in every color weaker or stronger.',
    ),
  },
});
