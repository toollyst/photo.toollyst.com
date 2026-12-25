import { prop } from '../../schema';
import { defineLayer } from '../define';
import { RGB_SPACE_OPTIONS } from '../options';

export const convertProfile = defineLayer({
  kind: 'convert-profile',
  label: 'Convert to profile',
  description:
    'Photoshop’s Convert to Profile: the picture’s colors as another RGB space’s numbers, for a file tagged with that profile (Export does). Untagged on screen they look off.',
  role: 'pixel',
  keepsScene: true,
  props: {
    space: prop.select({
      label: 'Profile',
      default: 'srgb',
      options: RGB_SPACE_OPTIONS,
    }),
    intent: prop.select({
      label: 'Intent',
      default: 'relative',
      options: [
        { value: 'perceptual', label: 'Perceptual' },
        { value: 'relative', label: 'Relative colorimetric' },
        { value: 'saturation', label: 'Saturation' },
        { value: 'absolute', label: 'Absolute colorimetric' },
      ],
    }),
    blackPoint: prop.boolean({
      label: 'Black point compensation',
      default: true,
    }),
  },
});
