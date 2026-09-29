import type { ToolPageContent } from '@/src/shared/lib/seo';

export const changeHue: ToolPageContent = {
  title: 'Change the hue of a photo',
  description:
    'Turn every color in a photo around the color wheel, making blues green or reds purple, and set how rich they are. Free in your browser, and nothing is uploaded.',
  intro:
    'Move the Hue slider to turn all colors around the color wheel together. Saturation makes them richer or more muted, and Lightness brightens or darkens.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Move the Hue slider until the colors look right.',
    'Download the recolored photo.',
  ],
  features: [
    'Hue shift of up to 180° either way',
    'Saturation and lightness',
    'All colors move together, so they stay in harmony',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I change the color of something in a photo?',
      'Hue shifts every color at once. It works best when the object is the main color in the photo; other colors change too.',
    ],
    [
      'What does a 180° hue shift do?',
      'It swaps every color for its opposite on the color wheel, while keeping light and dark the same.',
    ],
    [
      'Does changing hue affect gray and white?',
      'No. Grays, black and white have no hue, so they stay as they are.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is recolored in your browser and never leaves your device.',
    ],
  ],
  related: ['tint-photo', 'adjust-colors', 'duotone-effect'],
};
