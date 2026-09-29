import type { ToolPageContent } from '@/src/shared/lib/seo';

export const polaroidFrame: ToolPageContent = {
  title: 'Put a photo in a Polaroid frame',
  description:
    'Frame a photo like an instant Polaroid print, with a wide bottom edge and an optional handwritten caption. Pick the frame color. Free, and nothing is uploaded.',
  intro:
    'Open a photo to frame it like an instant print. Write a caption in the bottom edge, change the frame color, or make the bottom wider.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Write a caption and pick the frame color.',
    'Download the result.',
  ],
  features: [
    'Instant-print proportions',
    'Handwriting-style caption',
    'Frame color and bottom width',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Should I crop to a square first?',
      'Classic Polaroid photos are nearly square, so cropping to 1:1 with Crop Image looks most authentic. Any shape works, though.',
    ],
    [
      'Can I write on the frame?',
      'Yes. Type in Caption and it is written in the wide bottom edge in a handwriting-style font.',
    ],
    [
      'Can I make an Instax-style frame?',
      'Yes. Instax frames are similar with a slightly narrower bottom, so lower Extra at the bottom.',
    ],
    [
      'Are my photos uploaded?',
      'No. Everything happens in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['add-border', 'crop-image', 'film-effect'],
};
