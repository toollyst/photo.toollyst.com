import type { ToolPageContent } from '../../../shared/lib/seo';

export const mergeImages: ToolPageContent = {
  title: 'Merge images into one',
  description:
    'Merge two or more images into one picture, side by side or top to bottom, each kept whole at its own shape, with an optional gap. Free, with no uploads.',
  intro:
    'Open the images and pick side by side or top to bottom. Every image is kept whole: side by side they share one height, stacked they share one width.',
  steps: [
    'Open all the photos you want to use. Choose several in the file picker, or drop them in together.',
    'Add Merge Images, pick the direction, and choose the images and their order.',
    'Set a gap or margin if you like, then download the merged image.',
  ],
  features: [
    'Side by side or top to bottom',
    'Nothing cropped: each image keeps its shape',
    'Gap, margin and background color',
    'Up to 8 images',
  ],
  faq: [
    [
      'How do I put two photos side by side?',
      'Open both photos, add Merge Images to the one that should be on the left, and keep Side by side. The second photo fills in automatically.',
    ],
    [
      'Will my images be cropped?',
      'No. Each image is scaled to match the others’ height (or width when stacked) and kept whole.',
    ],
    [
      'How do I make a before and after picture?',
      'Open the before and after photos, add Merge Images to the before photo, and add a small gap to separate them.',
    ],
    [
      'Are my photos uploaded?',
      'No. The images are merged in your browser and never leave your device.',
    ],
  ],
  related: ['collage', 'photo-strip', 'resize-image'],
};
