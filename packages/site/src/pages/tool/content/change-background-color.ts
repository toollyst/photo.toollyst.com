import type { ToolPageContent } from '../../../shared/lib/seo';

export const changeBackgroundColor: ToolPageContent = {
  title: 'Change the background color of a photo',
  description:
    'Put any photo on a white or colored background in seconds. AI finds the person or product in your browser, then fills the rest with your color. Nothing is uploaded.',
  intro:
    'Open a photo and its background is replaced with white. Pick any other color, then download the result as a JPG.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Pick the background color. White is the default.',
    'Download the result.',
  ],
  features: [
    'White background for product and marketplace photos',
    'Any color you pick',
    'Edge sharpness for hair and soft edges',
    'Runs on your device, with no uploads, no sign-up and no watermark',
  ],
  faq: [
    [
      'How do I put a product photo on a white background?',
      'Open the photo here and leave the color on white. The AI cuts out the product and places it on a clean white background.',
    ],
    [
      'Can I use a color other than white?',
      'Yes. Pick any color, for example your brand color or the plain background a form asks for.',
    ],
    [
      'Does it keep the photo’s size?',
      'Yes. The result has the same width and height as the photo you opened, saved as a high-quality JPG.',
    ],
    [
      'Are my photos uploaded?',
      'No. The background is changed in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['remove-background', 'passport-photo', 'resize-image'],
};
