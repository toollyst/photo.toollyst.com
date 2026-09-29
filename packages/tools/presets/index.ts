import { definePreset, type PresetDefinition } from '@photo/engine';
import {
  GlobeIcon,
  HeartIcon,
  MailIcon,
  MoonStarIcon,
  PartyPopperIcon,
  ShoppingBagIcon,
  SmartphoneIcon,
  UserRoundIcon,
} from 'lucide-react';

/**
 * Built-in presets: common jobs as ready-made steps. Values use each tool's
 * field keys; anything left out keeps the tool's default.
 */
export const presets: readonly PresetDefinition[] = [
  definePreset({
    id: 'instagram-post',
    name: 'Instagram Post',
    description:
      'A 4:5 portrait post with a little punch, sharpened and compressed for upload.',
    icon: SmartphoneIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'instagram-portrait' } },
      { toolId: 'adjust-colors', values: { contrast: 8, vibrance: 15 } },
      { toolId: 'sharpen-image', values: { amount: 50, radius: 0.8 } },
      {
        toolId: 'compress-image',
        values: { quality: 85, format: 'image/jpeg' },
      },
    ],
  }),
  definePreset({
    id: 'web-ready',
    name: 'Web Ready',
    description:
      'At most 1920 px, lightly sharpened and saved as a small WebP.',
    icon: GlobeIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 1920, enlarge: false },
      },
      { toolId: 'sharpen-image', values: { amount: 40, radius: 0.7 } },
      {
        toolId: 'convert-image',
        values: { format: 'image/webp', quality: 80 },
      },
    ],
  }),
  definePreset({
    id: 'vintage-memory',
    name: 'Vintage Memory',
    description:
      'Faded film color, dark corners and a date stamp, in an instant-print frame.',
    icon: HeartIcon,
    steps: [
      { toolId: 'film-effect', values: { look: 'vintage' } },
      { toolId: 'add-vignette', values: { amount: 35 } },
      { toolId: 'date-stamp' },
      { toolId: 'polaroid-frame' },
    ],
  }),
  definePreset({
    id: 'y2k-story',
    name: 'Y2K Story',
    description:
      'A 9:16 story with the early 2000s digicam look and a date stamp.',
    icon: PartyPopperIcon,
    steps: [
      { toolId: 'social-media-size', values: { preset: 'story' } },
      { toolId: 'y2k-digicam' },
    ],
  }),
  definePreset({
    id: 'profile-picture',
    name: 'Profile Picture',
    description: 'A round crop at 800 px with a touch of brightness and color.',
    icon: UserRoundIcon,
    steps: [
      { toolId: 'circle-crop' },
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 800, enlarge: false },
      },
      { toolId: 'adjust-colors', values: { brightness: 5, vibrance: 10 } },
    ],
  }),
  definePreset({
    id: 'product-listing',
    name: 'Product Listing',
    description: 'A bright, crisp square photo under 500 KB for marketplaces.',
    icon: ShoppingBagIcon,
    steps: [
      { toolId: 'crop-image', values: { aspect: '1:1' } },
      {
        toolId: 'adjust-colors',
        values: { exposure: 8, contrast: 10, temperature: -4 },
      },
      { toolId: 'sharpen-image', values: { amount: 60 } },
      { toolId: 'compress-to-size', values: { targetKB: 500 } },
    ],
  }),
  definePreset({
    id: 'moody-black-and-white',
    name: 'Moody Black & White',
    description: 'High-contrast noir with fine grain and dark corners.',
    icon: MoonStarIcon,
    steps: [
      { toolId: 'black-and-white', values: { look: 'noir', amount: 90 } },
      { toolId: 'add-grain', values: { amount: 15 } },
      { toolId: 'add-vignette', values: { amount: 30 } },
    ],
  }),
  definePreset({
    id: 'email-friendly',
    name: 'Email Friendly',
    description: 'At most 1600 px and under 300 KB, so it attaches anywhere.',
    icon: MailIcon,
    steps: [
      {
        toolId: 'resize-image',
        values: { mode: 'longest', longest: 1600, enlarge: false },
      },
      { toolId: 'compress-to-size', values: { targetKB: 300 } },
    ],
  }),
];
