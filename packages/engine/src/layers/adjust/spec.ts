import { PROFILE_LABELS, PROFILES } from '../../adjust/profile';
import { prop } from '../../schema';
import { defineLayer } from '../define';

const amount = (label: string, hint?: string) =>
  prop.number({ label, hint, default: 0, min: -100, max: 100, slider: true });

export const adjust = defineLayer({
  kind: 'adjust',
  label: 'Adjust',
  description: 'Light and color corrections.',
  role: 'pixel',
  keepsScene: true,
  props: {
    profile: prop.select({
      label: 'Profile',
      hint: 'A starting look under every other setting, as Lightroom’s profiles. Standard leaves the photo as it is.',
      default: 'standard',
      options: PROFILES.map((value) => ({
        value,
        label: PROFILE_LABELS[value],
      })),
    }),
    profileAmount: prop.number({
      label: 'Amount',
      hint: 'How much of the profile: 100 as made, 0 none, 200 twice as much.',
      default: 100,
      min: 0,
      max: 200,
      unit: '%',
      slider: true,
      visible: (values) => values.profile !== 'standard',
    }),
    exposure: amount(
      'Exposure',
      'Brightens or darkens like more or less light.',
    ),
    brightness: amount('Brightness'),
    contrast: amount('Contrast'),
    saturation: amount('Saturation'),
    vibrance: amount('Vibrance', 'Boosts muted colors more than strong ones.'),
    temperature: amount('Temperature', 'Cooler (blue) or warmer (yellow).'),
    tint: amount('Tint', 'Greener or more magenta.'),
  },
});
