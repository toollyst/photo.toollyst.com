import type { ToolPageContent } from '../../../shared/lib/seo';

export const noCrop: ToolPageContent = {
  title: 'Make a photo square without cropping',
  description:
    'Fit a whole photo into a square, 4:5 or 9:16 frame by adding padding, so nothing gets cut off on Instagram. Pick any padding color. Free, no uploads.',
  intro:
    'Padding is added around the photo until it reaches the ratio you pick, so the whole photo shows on Instagram and other feeds.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick a ratio such as 1:1, 4:5 or 9:16, and a padding color.',
    'Download the padded photo and post it.',
  ],
  features: [
    'Square 1:1, 4:5, 9:16, 16:9 and other ratios',
    'Any padding color, such as white or black',
    'Optional extra margin around the photo',
    'Nothing in the photo is cut off',
  ],
  faq: [
    [
      'How do I post a whole photo on Instagram without cropping?',
      'Pad it to 1:1 or 4:5 here and post the result. Instagram then has nothing to crop.',
    ],
    [
      'Which ratio is best for Instagram?',
      '4:5 takes up the most space in the feed. 1:1 fits the profile grid best.',
    ],
    [
      'Can I pick the background color?',
      'Yes. Pick any color for the padding, such as white, black, or a color from your photo.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is padded in your browser and never leaves your device.',
    ],
  ],
  related: ['social-media-size', 'add-border', 'crop-image'],
};
