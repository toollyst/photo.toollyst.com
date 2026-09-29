import type { ToolPageContent } from '@/src/shared/lib/seo';

export const tintPhoto: ToolPageContent = {
  title: 'Tint a photo one color',
  description:
    'Wash a whole photo in one color, like a blue, rose or amber monochrome, keeping its light and shade. Mix it with the original to taste. Free, no uploads.',
  intro:
    'Pick a color on the wheel and set its strength. The photo keeps its light and shadow, but everything turns shades of that one color.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick the color and its strength.',
    'Download the tinted photo.',
  ],
  features: [
    'Any color on the wheel',
    'Color strength and lightness',
    'Mix with the original for a light tint',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How is tinting different from a duotone?',
      'A tint uses one color at different lightness. A duotone maps shadows and highlights to two different colors.',
    ],
    [
      'How do I get a light, subtle tint?',
      'Lower Mix with original, or lower the color strength, so the original colors show through.',
    ],
    [
      'Which color gives a classic blueprint or cyanotype look?',
      'Pick around 200° to 220° for blue, with a strength of 50–70%.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is tinted in your browser and never leaves your device.',
    ],
  ],
  related: ['duotone-effect', 'change-hue', 'black-and-white'],
};
