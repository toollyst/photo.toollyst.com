import type { ToolPageContent } from '@/src/shared/lib/seo';

export const rotateImage: ToolPageContent = {
  title: 'Rotate an image',
  description:
    'Rotate a photo by 90, 180 or 270 degrees, or by a small angle to straighten a tilted horizon. Free in your browser, and your photo is never uploaded.',
  intro:
    'Open a photo and it turns 90° clockwise. Pick another angle, or use Straighten to fix a tilt of a few degrees.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick the angle, or straighten by a few degrees.',
    'Download the result.',
  ],
  features: [
    '90°, 180° and 270° turns',
    'Straighten by up to 45°',
    'Crop or expand the corners when straightening',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I fix a sideways photo?',
      'Choose 90° or 270° until it’s upright, then download.',
    ],
    [
      'How do I straighten a crooked horizon?',
      'Move the Straighten slider until the horizon is level. Crop to fill removes the empty corners.',
    ],
    [
      'Does rotating reduce quality?',
      'Quarter turns are lossless. Straightening by a small angle resamples the image, which softens it very slightly.',
    ],
    [
      'Are my photos uploaded?',
      'No. Everything happens in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['flip-image', 'rotate-flip', 'crop-image'],
};
