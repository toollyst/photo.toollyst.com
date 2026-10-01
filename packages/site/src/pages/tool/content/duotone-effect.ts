import type { ToolPageContent } from '../../../shared/lib/seo';

export const duotoneEffect: ToolPageContent = {
  title: 'Make a duotone image',
  description:
    'Turn a photo into a two-color duotone online. Pick a ready palette or your own shadow and highlight colors, then set the contrast. Free, with no uploads.',
  intro:
    'Choose a palette, or Custom to pick your own two colors. Dark areas take the shadow color and light areas take the highlight color.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose a palette or your own colors, and set the contrast.',
    'Download the result.',
  ],
  features: [
    'Six palettes plus custom colors',
    'Contrast control',
    'Pick your own shadow and highlight colors',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What is a duotone?',
      'An image made of two colors instead of full color: one for the dark areas and one for the light. It’s common in posters and album covers.',
    ],
    [
      'Which photos work best?',
      'Photos with clear light and shadow, such as portraits against a plain background.',
    ],
    [
      'How do I use my own colors?',
      'Choose Custom under Colors, then set Shadows and Highlights.',
    ],
    [
      'Are my photos uploaded?',
      'No. The colors are changed in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['black-and-white', 'photo-filters', 'invert-colors'],
};
