import type { ToolPageContent } from '../../../shared/lib/seo';

export const watermark: ToolPageContent = {
  title: 'Add a watermark to a photo',
  description:
    'Watermark photos online with your name or website as see-through text, once in a corner or tiled across the image. Free in your browser, never uploaded.',
  intro:
    'Type your name or site, set the opacity, and choose a single mark in a corner or a tiled pattern across the whole photo.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Type your text, then choose tiled or a single mark and set the opacity.',
    'Download the result.',
  ],
  features: [
    'Tiled or single watermark',
    'Opacity, size, color and angle',
    'Nine positions for a single mark, or drag it anywhere',
    'No uploads, no sign-up',
  ],
  faq: [
    [
      'Tiled or corner watermark?',
      'A corner mark keeps the photo clean but can be cropped out. A tiled mark covers the whole image and is much harder to remove.',
    ],
    [
      'What opacity should a watermark have?',
      'Around 25–40% is visible without spoiling the photo.',
    ],
    [
      'Can I use a logo image?',
      'This tool writes text, like © with your name or website. For a logo file, use Add Logo to Photo.',
    ],
    [
      'Are my photos uploaded?',
      'No. The watermark is added in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['add-logo', 'add-text', 'date-stamp'],
};
