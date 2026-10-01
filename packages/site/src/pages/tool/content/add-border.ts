import type { ToolPageContent } from '../../../shared/lib/seo';

export const addBorder: ToolPageContent = {
  title: 'Add a border to a photo',
  description:
    'Add a white, black or any color border around a photo, with square or rounded corners. Set the thickness and download. Free, in your browser, no uploads.',
  intro:
    'Pick a color and thickness, and a border is added around the whole photo. Round the corners of the frame if you like.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Set the border size and color, and round the corners if you want.',
    'Download the framed photo.',
  ],
  features: [
    'Any border color, including white and black',
    'Thickness relative to the photo size',
    'Square or rounded corners',
    'The photo itself is never cropped',
  ],
  faq: [
    [
      'How do I add a white border to a photo?',
      'Open the photo, keep the color white, and set the border size. The border is added around the photo without cutting anything.',
    ],
    [
      'Does the border make the photo bigger?',
      'Yes. The border is added outside the photo, so the image grows by the border on each side.',
    ],
    [
      'How do I make a photo square with a border?',
      'Use Fit Without Cropping. It pads the photo to a square, or any ratio, with the color you pick.',
    ],
    [
      'Are my photos uploaded?',
      'No. The border is added in your browser and the photo never leaves your device.',
    ],
  ],
  related: ['no-crop', 'round-corners', 'social-media-size'],
};
