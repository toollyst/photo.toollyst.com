import type { ToolPageContent } from '../../../shared/lib/seo';

export const webpToPng: ToolPageContent = {
  title: 'Convert WebP to PNG',
  description:
    'Convert WebP images to PNG in your browser, keeping transparency and every pixel. Ideal for logos, stickers and graphics. Free, and nothing is uploaded.',
  intro:
    'Open the WebP file and download it as a PNG. Transparency is kept, and the PNG is lossless.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Nothing to set: transparency and pixels are kept.',
    'Download the result.',
  ],
  features: [
    'Keeps transparency',
    'Lossless PNG output',
    'Works for logos, stickers and screenshots',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Does WebP to PNG keep transparency?',
      'Yes. PNG supports transparency, so transparent areas stay transparent.',
    ],
    [
      'Why is the PNG larger than the WebP?',
      'WebP compresses better. PNG stores every pixel without loss, so the file grows.',
    ],
    [
      'Why convert WebP to PNG instead of JPG?',
      'PNG keeps transparency and every pixel, so it’s the better choice for logos, stickers and screenshots.',
    ],
    [
      'Are my photos uploaded?',
      'No. The image is converted in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['webp-to-jpg', 'jpg-to-png', 'convert-image'],
};
