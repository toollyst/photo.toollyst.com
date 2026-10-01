import type { ToolPageContent } from '../../../shared/lib/seo';

export const addLogo: ToolPageContent = {
  title: 'Add a logo to a photo',
  description:
    'Put your logo or any picture on a photo, then drag it into place, resize and rotate it, and set how see-through it is. Free, in your browser, no uploads.',
  intro:
    'Open your photo and your logo together. The logo lands in the bottom-right corner, and you drag it, pull a corner to resize it, or turn it with the round handle.',
  steps: [
    'Open your photo and your logo together, photo first. Drop them here, paste them, or choose files.',
    'Drag the logo into place. Pull a corner to resize it, and use the round handle to turn it.',
    'Lower the opacity for a subtle mark, then download.',
  ],
  features: [
    'Move, resize and rotate on the photo',
    'Snaps to the middle and the edges',
    'Keeps a PNG logo’s transparent background',
    'Opacity for a subtle mark',
  ],
  faq: [
    [
      'How do I remove the white background from my logo?',
      'Open the logo, add Remove Background to it, then pick it as the logo here. The logo is placed with its background removed.',
    ],
    [
      'Can I make the logo see-through?',
      'Yes. Lower the opacity to 30–60% for a watermark that doesn’t hide the photo.',
    ],
    [
      'What size should my logo file be?',
      'Any size works, because the logo is scaled to its box. A larger PNG stays sharp when you make the logo big.',
    ],
    [
      'Are my photos uploaded?',
      'No. The logo is placed in your browser, and neither the photo nor the logo leaves your device.',
    ],
  ],
  related: ['watermark', 'remove-background', 'merge-images'],
};
