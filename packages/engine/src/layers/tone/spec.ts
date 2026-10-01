import { prop } from '../../schema';
import { defineLayer } from '../define';

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const tone = defineLayer({
  kind: 'tone',
  label: 'Tone',
  description:
    'Brightens or darkens the dark and bright parts of a photo separately.',
  role: 'pixel',
  props: {
    highlights: amount(
      'Highlights',
      'Brings back detail in bright areas like skies (left), or brightens them (right).',
    ),
    shadows: amount(
      'Shadows',
      'Lifts detail out of dark areas (right), or deepens them (left).',
    ),
    whites: amount('Whites', 'Sets how bright the brightest parts get.'),
    blacks: amount('Blacks', 'Sets how dark the darkest parts get.'),
  },
});
