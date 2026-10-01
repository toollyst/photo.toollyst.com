import type { ToolPageContent } from '../../../shared/lib/seo';

export const roundCorners: ToolPageContent = {
  title: 'Round the corners of an image',
  description:
    'Give a photo rounded corners with a transparent background, saved as PNG. Set the corner radius or fill the corners with a color. Free, no uploads.',
  intro:
    'Set how round the corners should be and download. The corners are transparent, so the photo is saved as PNG.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the corner radius, and a corner color if you don’t want transparency.',
    'Download the photo as PNG.',
  ],
  features: [
    'Adjustable corner radius',
    'Transparent corners, saved as PNG',
    'Or fill the corners with any color',
    'Good for app icons, slides and screenshots',
  ],
  faq: [
    [
      'Why is the photo saved as PNG?',
      'The rounded corners are transparent, and JPEG can’t store transparency. PNG keeps the corners clear.',
    ],
    [
      'How do I get rounded corners on a white background?',
      'Set the corner color to white. Then you can also save it as JPEG with Convert Image.',
    ],
    [
      'Can I make a full circle?',
      'Use Circle Crop. It cuts the photo into a circle and lets you pick the area.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is edited in your browser and never leaves your device.',
    ],
  ],
  related: ['circle-crop', 'add-border', 'convert-image'],
};
