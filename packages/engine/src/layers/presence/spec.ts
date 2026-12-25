import { prop } from '../../schema';
import { defineLayer } from '../define';

const amount = (label: string, hint: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const presence = defineLayer({
  kind: 'presence',
  label: 'Texture & clarity',
  description:
    'Brings out or softens detail: texture for the fine detail of skin and foliage, clarity for local contrast, dehaze for the haze of distance.',
  role: 'pixel',
  keepsScene: true,
  props: {
    texture: amount(
      'Texture',
      'More (right) or less (left) of the middle-sized detail, like pores or leaves; less smooths skin.',
    ),
    clarity: amount(
      'Clarity',
      'More punch in the midtones from local contrast (right), or a soft glow (left).',
    ),
    dehaze: amount(
      'Dehaze',
      'Takes the haze of distance out (right), or adds mist (left).',
    ),
  },
});
