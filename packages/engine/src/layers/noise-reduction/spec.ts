import { prop } from '../../schema';
import { defineLayer } from '../define';

const slider = (label: string, hint: string, value: number) =>
  prop.number({ label, hint, default: value, min: 0, max: 100, slider: true });

export const noiseReduction = defineLayer({
  kind: 'noise-reduction',
  label: 'Noise reduction',
  description:
    'Lightroom’s Noise Reduction by hand: smooths grainy brightness and blotchy color while keeping edges, no model needed.',
  role: 'pixel',
  keepsScene: true,
  props: {
    luminance: slider('Luminance', 'How much grain in brightness goes.', 0),
    luminanceDetail: slider(
      'Luminance detail',
      'Higher keeps finer detail; lower smooths more.',
      50,
    ),
    luminanceContrast: slider(
      'Luminance contrast',
      'Gives back some of the local contrast smoothing takes.',
      0,
    ),
    color: slider('Color', 'How much color speckle goes.', 25),
    colorDetail: slider(
      'Color detail',
      'Higher keeps color to the picture’s edges.',
      50,
    ),
    colorSmoothness: slider(
      'Color smoothness',
      'Evens out larger blotches of color too.',
      50,
    ),
    jpeg: prop.boolean({
      label: 'Remove JPEG artifact',
      hint: 'Evens out the steps a JPEG’s 8 × 8 blocks leave in smooth parts, keeping real edges.',
      default: false,
    }),
  },
});
