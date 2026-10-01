import type { ToolPageContent } from '../../../shared/lib/seo';

export const gradientOverlay: ToolPageContent = {
  title: 'Add a gradient overlay to a photo',
  description:
    'Lay a two-color gradient over a photo, straight or from a point, and choose how it mixes: lighten, darken, soft light and more. Free, with no uploads.',
  intro:
    'Pick two colors and a direction, then choose how the gradient mixes with the photo. Soft light tints gently; screen brightens; multiply darkens.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick the colors, direction and mix mode.',
    'Download the photo.',
  ],
  features: [
    'Linear or radial gradients',
    'Two colors, either can be see-through',
    '16 mix modes and strength',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Which mix mode should I use?',
      'Soft light and overlay tint while keeping contrast. Screen makes the photo lighter and color makes it take on the gradient’s colors.',
    ],
    [
      'How do I fade a photo to one color at the bottom?',
      'Choose Linear, set the start color to see-through and the end color to your color, point it down, and use Normal mix.',
    ],
    [
      'Can the gradient be see-through?',
      'Yes. Either color can be set to None, and Strength lowers the whole gradient.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is overlaid in your browser and never leaves your device.',
    ],
  ],
  related: ['light-leak', 'duotone-effect', 'tint-photo'],
};
