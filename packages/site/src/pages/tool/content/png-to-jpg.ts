import type { ToolPageContent } from '../../../shared/lib/seo';

export const pngToJpg: ToolPageContent = {
  title: 'Convert PNG to JPG',
  description:
    'Convert PNG to JPG in your browser to make images much smaller. Transparent areas get the background color you pick. Free and fast, and nothing is uploaded.',
  intro:
    'Open a PNG and download it as a JPG. Choose the quality and the color that fills transparent areas, since JPG has no transparency.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose the quality and the background color for transparent areas.',
    'Download the result.',
  ],
  features: [
    'Much smaller files for photos',
    'Background color for transparent areas',
    'Quality control',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What happens to transparency when converting PNG to JPG?',
      'JPG can’t store transparency, so transparent areas are filled with the background color you choose. White is the default.',
    ],
    [
      'Why is the JPG so much smaller than the PNG?',
      'JPG uses lossy compression made for photos, so a photo saved as PNG often shrinks to a fraction of its size as JPG.',
    ],
    [
      'Will converting to JPG lose quality?',
      'A little, but at 90% quality it’s very hard to see. Screenshots with sharp text may look better kept as PNG.',
    ],
    [
      'Are my photos uploaded?',
      'No. The image is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['jpg-to-png', 'compress-image', 'png-to-webp'],
};
