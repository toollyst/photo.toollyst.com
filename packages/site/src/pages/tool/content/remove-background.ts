import type { ToolPageContent } from '../../../shared/lib/seo';

export const removeBackground: ToolPageContent = {
  title: 'Remove the background from a photo',
  description:
    'Remove the background from any photo for free with AI that runs in your browser. Save a transparent PNG or put the subject on a color. No uploads, no sign-up.',
  intro:
    'Open a photo and the background is removed automatically, leaving the person or object on a transparent PNG. You can also fill the background with white or any color.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Wait a moment while the AI finds the subject.',
    'Keep the background transparent, or pick a color, then download.',
  ],
  features: [
    'Automatic cutout of people, products and pets',
    'Transparent PNG or a color background',
    'Edge sharpness for hair and soft edges',
    'Runs on your device, with no uploads, no sign-up and no watermark',
  ],
  faq: [
    [
      'How do I make the background of a photo transparent?',
      'Open the photo here and keep Background on Transparent. The download is a PNG, the common format that keeps transparency.',
    ],
    [
      'Which photos work best?',
      'Photos with one clear subject, such as a person, a product or a pet, that stands out from what is behind it. Busy scenes with many objects are harder.',
    ],
    [
      'Why does the first photo take longer?',
      'The AI model is downloaded the first time you use it, and your browser keeps it for next time. After that, cutting out a photo takes about a second.',
    ],
    [
      'Can I fix rough edges around hair?',
      'Yes. Lower Edge sharpness to keep soft, fine edges like hair, or raise it for a clean cut around products.',
    ],
    [
      'Are my photos uploaded?',
      'No. The AI runs in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['change-background-color', 'blur-background', 'circle-crop'],
};
