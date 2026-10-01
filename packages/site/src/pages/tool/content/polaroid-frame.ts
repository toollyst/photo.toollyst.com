import type { ToolPageContent } from '../../../shared/lib/seo';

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
      'Yes. The caption is a text layer of its own: type in it and it is written in the wide bottom edge in a handwriting-style font. Drag it or change its color if you like.',
    ],
    [
      'Can I make an Instax-style frame?',
      'Yes. Crop the photo to 3:4 first with Crop Image, since Instax Mini prints are tall rather than square, then adjust Extra at the bottom to taste.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is framed in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['add-border', 'crop-image', 'film-effect'],
};
