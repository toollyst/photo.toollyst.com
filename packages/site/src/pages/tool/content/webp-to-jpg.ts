import type { ToolPageContent } from '../../../shared/lib/seo';

export const webpToJpg: ToolPageContent = {
  title: 'Convert WebP to JPG',
  description:
    'Convert WebP images saved from websites into JPG files that open in every app, editor and upload form. Free in your browser, and your images are never uploaded.',
  intro:
    'Open the WebP file and download it as a JPG. Transparent areas, if there are any, get the background color you choose.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Choose the quality and, if needed, a background color.',
    'Download the result.',
  ],
  features: [
    'JPG that opens everywhere',
    'Quality control',
    'Background color for transparent areas',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Why do images from websites save as WebP?',
      'Many sites serve WebP because it’s smaller than JPG. Some apps and upload forms don’t accept it yet, so converting to JPG helps.',
    ],
    [
      'Will I lose quality converting WebP to JPG?',
      'Very little at 90% quality. Both formats are lossy, so avoid converting the same image back and forth.',
    ],
    [
      'Can I convert an animated WebP?',
      'Only the first frame is converted, so the result is a still JPG.',
    ],
    [
      'Are my photos uploaded?',
      'No. The image is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['webp-to-png', 'png-to-jpg', 'compress-image'],
};
