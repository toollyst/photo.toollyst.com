import { LINEAR_CURVE } from '../../core/color/curve';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const region = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

const split = (label: string, hint: string, value: number) =>
  prop.number({
    label,
    hint,
    default: value,
    min: 10,
    max: 90,
    unit: '%',
    slider: true,
  });

export const curve = defineLayer({
  kind: 'curve',
  label: 'Curves',
  description:
    'Remaps tones along a curve: an S shape adds contrast, raising the black end fades it, and a single channel tints the shadows or highlights. Lightroom’s parametric sliders move four ranges of tones first.',
  role: 'pixel',
  keepsScene: true,
  props: {
    curve: prop.curve({
      label: 'Curve',
      hint: 'Drag a point to bend the curve. Press on the line to add a point; drag one off the box, or press Delete, to remove it. The two ends stay.',
      default: LINEAR_CURVE,
    }),
    // Lightroom's parametric curve, before the points.
    highlights: region('Highlights', 'Lifts or lowers the brightest tones.'),
    lights: region('Lights', 'Lifts or lowers the light middle tones.'),
    darks: region('Darks', 'Lifts or lowers the dark middle tones.'),
    shadows: region('Shadows', 'Lifts or lowers the darkest tones.'),
    splitShadows: split(
      'Shadows split',
      'Where the shadows end and the darks begin.',
      25,
    ),
    splitMidtones: split(
      'Midtones split',
      'Where the darks end and the lights begin.',
      50,
    ),
    splitHighlights: split(
      'Highlights split',
      'Where the lights end and the highlights begin.',
      75,
    ),
  },
});
