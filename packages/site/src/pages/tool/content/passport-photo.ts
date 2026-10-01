import type { ToolPageContent } from '../../../shared/lib/seo';

export const passportPhoto: ToolPageContent = {
  title: 'Make a passport photo',
  description:
    'Crop any photo to passport, visa or ID size: 35×45 mm, 2×2 inches and more, at 300 dpi. Drag the frame over the face and download. Free, with no uploads.',
  intro:
    'Pick the photo size your document needs, drag the frame so the face sits in the middle, and download a JPG at the exact size, ready to upload or print.',
  steps: [
    'Open a photo of yourself against a plain, light wall.',
    'Pick the photo size, then drag the frame over the face.',
    'Download the JPG and upload it, or print it at 300 dpi.',
  ],
  features: [
    '35 × 45 mm, 2 × 2 in, 33 × 48 mm, 50 × 70 mm and 3 × 4 cm',
    'Exact pixel size at 300 dpi',
    'A frame locked to the right shape',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What size is a US passport photo in pixels?',
      '2 × 2 inches, which is 600 × 600 pixels at 300 dpi. Choose 2 × 2 in here and the download is exactly that size.',
    ],
    [
      'What size is a UK or EU passport photo?',
      '35 × 45 mm, which is 413 × 531 pixels at 300 dpi. Korea and Australia use the same size.',
    ],
    [
      'How do I get a white background for my passport photo?',
      'Stand against a plain, light wall when you take it. If the background isn’t plain, add Change Background Color first and pick white.',
    ],
    [
      'Will my photo be accepted?',
      'This tool gets the size right, but each country also has rules for the pose, lighting and expression. Check them on your government’s passport site before you apply.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is cropped in your browser, and it never leaves your device.',
    ],
  ],
  related: ['change-background-color', 'crop-image', 'compress-to-50kb'],
};
