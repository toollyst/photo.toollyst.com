import type { ToolPageContent } from '@/src/shared/lib/seo';

export const compressTo100kb: ToolPageContent = {
  title: 'Compress an image to 100 KB',
  description:
    'Get a photo under 100 KB, the most common upload limit on forms and job sites, at the best quality that fits. Free in your browser, and nothing is uploaded.',
  intro:
    'Open the photo and download it under 100 KB. The highest quality that fits is chosen for you, and the pixel size shrinks only if it must.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'The limit is already set to 100 KB. Change it if your form asks for a different size.',
    'Download the photo. It is under 100 KB as JPEG.',
  ],
  features: [
    'Starts at 100 KB',
    'Highest quality that fits',
    'Shrinks the pixel size only if needed',
    'Saves as JPEG',
  ],
  faq: [
    [
      'How do I get a photo under 100 KB?',
      'Open it here and download. The limit is already 100 KB, and the best quality under it is picked for you.',
    ],
    [
      'Why is my photo 98 KB and not exactly 100?',
      'It aims for the highest quality at or just under the limit, so it lands slightly below 100 KB.',
    ],
    [
      'Can I get a phone photo under 100 KB without shrinking it?',
      'Rarely. Most phone photos need a smaller pixel size too. Leave Shrink if needed on.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed to 100 KB in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-50kb', 'compress-to-500kb', 'resize-image'],
};
