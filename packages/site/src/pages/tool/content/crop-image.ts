import type { ToolPageContent } from '../../../shared/lib/seo';

export const cropImage: ToolPageContent = {
  title: 'Crop an image',
  description:
    'Crop a photo for free in your browser. Drag the frame to keep the part you want, or lock it to 1:1, 4:5, 16:9 and other ratios. Nothing is uploaded.',
  intro:
    'Drag the frame over the part of the photo you want to keep, or pick a ratio such as 1:1 or 16:9, then download.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick a ratio, or keep it free, and drag the frame or its handles.',
    'Download the cropped photo.',
  ],
  features: [
    'Drag the frame and handles right on the photo',
    'Free crop or fixed ratios: 1:1, 4:5, 3:4, 2:3, 9:16, 4:3, 3:2, 16:9 and more',
    'Move the frame with the keyboard',
    'No resampling: the pixels you keep stay as they are',
  ],
  faq: [
    [
      'How do I crop a photo to a square?',
      'Pick the 1:1 ratio and drag the frame to the part you want to keep.',
    ],
    [
      'Which ratio should I use for Instagram?',
      '4:5 fills the most space in the feed, 1:1 is a classic square, and 9:16 is for Stories and Reels.',
    ],
    [
      'Can I crop without losing part of the photo?',
      'Cropping always cuts something. To keep the whole photo in a new shape, add padding instead with Fit Without Cropping.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is cropped in your browser and never leaves your device.',
    ],
  ],
  related: ['circle-crop', 'no-crop', 'social-media-size'],
};
