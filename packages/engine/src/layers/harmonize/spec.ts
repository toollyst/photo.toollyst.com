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
 * Photoshop's Harmonization (a Neural Filter), no model: on a layer over a
 * new background, what the layer holds takes the background's colors and
 * light (Match Color's transfer, the background counted where the layer
 * doesn't cover it), or as if it were lit by the light that is there, as
 * far as `strength`, then brightness, saturation and three color balance
 * sliders.
 */
export const harmonize = defineLayer({
  kind: 'harmonize',
  label: 'Harmonize',
  description:
    'On a layer over a new background: gives what is on the layer the background’s colors and light, so a cut-out looks as if it was taken there.',
  role: 'pixel',
  seesThrough: true,
  props: {
    strength: prop.number({
      label: 'Strength',
      hint: 'How far its colors and light move to the background’s.',
      default: 50,
      min: 0,
      max: 100,
      unit: '%',
      slider: true,
    }),
    how: prop.select({
      label: 'Way',
      hint: 'Its colors gives it the average and spread of the background’s. Its light lights it as the place does: what is dark or red stays dark or red.',
      default: 'colors',
      options: [
        { value: 'colors', label: 'Its colors' },
        { value: 'light', label: 'Its light' },
      ],
    }),
    brightness: slider('Brightness', 'Darker or lighter.'),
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
  },
});
