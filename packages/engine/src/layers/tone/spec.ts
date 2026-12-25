import { prop } from '../../schema';
import { defineLayer } from '../define';

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

const width = (label: string, hint: string) =>
  prop.number({
    label,
    hint,
    default: 50,
    min: 0,
    max: 100,
    unit: '%',
    slider: true,
  });

export const tone = defineLayer({
  kind: 'tone',
  label: 'Tone',
  description:
    'Brightens or darkens the dark and bright parts of a photo separately: Photoshop’s Shadows/Highlights, with how wide a range of tones each moves and how large an area it judges by.',
  role: 'pixel',
  keepsScene: true,
  props: {
    highlights: amount(
      'Highlights',
      'Brings back detail in bright areas like skies (left), or brightens them (right).',
    ),
    shadows: amount(
      'Shadows',
      'Lifts detail out of dark areas (right), or deepens them (left).',
    ),
    shadowsTone: width(
      'Shadows tone',
      'How far up from black Shadows reaches: low moves only the darkest areas.',
    ),
    highlightsTone: width(
      'Highlights tone',
      'How far down from white Highlights reaches: low moves only the brightest areas.',
    ),
    radius: prop.number({
      label: 'Radius',
      hint: 'How large an area counts as dark or bright, as a share of the long side: small keeps to fine detail, large to whole regions.',
      default: 1.2,
      // Photoshop's Shadows/Highlights radius goes to 2500 px (RT-180;
      // was 10%).
      min: 0,
      max: 250,
      sliderMax: 10,
      step: 0.1,
      unit: '%',
      of: 'long',
      slider: true,
    }),
    whites: amount('Whites', 'Sets how bright the brightest parts get.'),
    blacks: amount('Blacks', 'Sets how dark the darkest parts get.'),
  },
});
