import { prop } from '../../schema';
import { defineLayer } from '../define';

const slider = (label: string, hint: string) =>
  prop.number({
    label,
    hint,
    default: 0,
    min: -50,
    max: 50,
    slider: true,
  });

/**
 * Photoshop's Colorize (a Neural Filter): a black-and-white photo in
 * color. With Auto color image the colorize item's model on the device
 * gives the colors, the photo's own lightness kept; focal points color by
 * hand, each its color over what is near it and of a like tone (off the
 * model, over the photo's own colors). Then saturation and three color
 * balance sliders, and how much the model's colors are smoothed.
 */
export const colorize = defineLayer({
  kind: 'colorize',
  label: 'Colorize',
  description:
    'Brings color to a black-and-white photo with an AI model that runs on the device, keeping its light and detail; focal points color parts by hand.',
  role: 'pixel',
  keepsScene: true,
  heavy: (props) => props.auto !== false,
  props: {
    auto: prop.boolean({
      label: 'Auto color image',
      hint: 'The model picks the colors. Off, the photo keeps its own and only the focal points color it.',
      default: true,
    }),
    points: prop.colorPoints({
      label: 'Focal points',
      hint: 'Colors you put at places: each colors what is near it and of a like tone, as far as its spread (a share of the shorter side).',
      default: [],
      whole: true,
    }),
    saturation: slider(
      'Saturation',
      'Less is grayer; more, twice as colorful.',
    ),
    cyanRed: slider('Cyan / Red', 'Moves the colors toward cyan or red.'),
    magentaGreen: slider(
      'Magenta / Green',
      'Moves the colors toward magenta or green.',
    ),
    yellowBlue: slider(
      'Yellow / Blue',
      'Moves the colors toward yellow or blue.',
    ),
    artifacts: prop.number({
      label: 'Color artifact reduction',
      hint: 'Smooths the model’s colors so stray blotches go.',
      default: 0,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
      visible: (values) => values.auto !== false,
    }),
  },
});
