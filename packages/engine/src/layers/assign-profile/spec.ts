import { prop } from '../../schema';
import { defineLayer } from '../define';
import { RGB_SPACE_OPTIONS } from '../options';

export const assignProfile = defineLayer({
  kind: 'assign-profile',
  label: 'Assign profile',
  description:
    'Photoshop’s Assign Profile: the numbers in the photo’s file stay, and are taken for another RGB space’s: for a file that says no profile, or the wrong one, and looks dull or too strong.',
  role: 'pixel',
  keepsScene: true,
  props: {
    space: prop.select({
      label: 'Profile',
      hint: 'The space the file’s numbers were meant in.',
      default: 'adobe-rgb',
      options: RGB_SPACE_OPTIONS,
    }),
    was: prop.select({
      label: 'The file’s own profile',
      hint: 'The one it was opened by: sRGB when it says none.',
      default: 'srgb',
      options: RGB_SPACE_OPTIONS,
    }),
  },
});
