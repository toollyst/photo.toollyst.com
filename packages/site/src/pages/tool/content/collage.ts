import type { ToolPageContent } from '../../../shared/lib/seo';

export const collage: ToolPageContent = {
  title: 'Make a photo collage',
  description:
    'Make a photo collage free in your browser: grids, mosaics and side-by-side layouts with gaps, margins, rounded corners and any background. Nothing is uploaded.',
  intro:
    'Open the photos, pick a layout and download one image. The photo you are editing takes the first spot, and your other open photos fill the rest in the order you choose.',
  steps: [
    'Open all the photos you want to use. Choose several in the file picker, or drop them in together.',
    'Add Photo Collage, pick a layout, and choose which photo goes in each spot.',
    'Set the gap, margin, corners and background, then download the collage.',
  ],
  features: [
    '8 layouts, from 2 side by side to a 3 × 3 grid and mosaics',
    'Fill each cell, or show whole photos',
    'Gap, outer margin, rounded corners and background color',
    'Output width up to 8000 px',
  ],
  faq: [
    [
      'How many photos can a collage have?',
      'Up to 9, with the 3 × 3 grid. The photo you are editing is always first, and you pick the others from the photos you have open.',
    ],
    [
      'How do I change which photo goes where?',
      'Each spot has a menu of your open photos. Pick a different photo there; the same photo can fill more than one spot.',
    ],
    [
      'What format is the collage saved in?',
      'The same format as the first photo, so a JPEG photo gives a JPEG collage. Add Convert Image after it for PNG or WebP.',
    ],
    [
      'Are my photos uploaded?',
      'No. The collage is put together in your browser, and your photos never leave your device.',
    ],
  ],
  related: ['photo-strip', 'merge-images', 'add-border'],
};
