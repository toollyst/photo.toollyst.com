import type { ToolPageContent } from '@/src/shared/lib/seo';

export const compressTo500kb: ToolPageContent = {
  title: 'Compress an image to 500 KB',
  description:
    'Get a photo under 500 KB for email, marketplaces or websites. Usually quality alone is enough, so the pixel size stays the same. Free, with no uploads.',
  intro:
    'Open the photo and download it under 500 KB. At this size most photos keep their full pixel size and only the compression changes.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'The limit is already set to 500 KB. Change it if your form asks for a different size.',
    'Download the photo. It is under 500 KB as JPEG.',
  ],
  features: [
    'Starts at 500 KB',
    'Keeps the pixel size in most cases',
    'Highest quality that fits',
    'Saves as JPEG',
  ],
  faq: [
    [
      'Is 500 KB enough for a sharp photo?',
      'Yes, for screens. A typical phone photo under 500 KB looks sharp on websites, listings and in email.',
    ],
    [
      'When does the pixel size change at 500 KB?',
      'Only for very large or very detailed photos, such as 50-megapixel shots. Most photos fit by quality alone.',
    ],
    [
      'Should I use this for print?',
      'No. For printing, keep the original file; 500 KB is meant for screens and uploads.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed to 500 KB in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-100kb', 'compress-image', 'resize-image'],
};
