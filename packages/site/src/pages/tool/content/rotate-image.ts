import type { ToolPageContent } from '../../../shared/lib/seo';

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
      'Choose 90° to turn it clockwise or 270° to turn it counterclockwise, then download.',
    ],
    [
      'Which way does 90° turn?',
      'Clockwise. Choose 270° to turn it 90° counterclockwise.',
    ],
    [
      'Does rotating reduce quality?',
      'Quarter turns move pixels without resampling. JPEGs are saved again at high quality, so the change is invisible.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is rotated in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['flip-image', 'rotate-flip', 'crop-image'],
};
