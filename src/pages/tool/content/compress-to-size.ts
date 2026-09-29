import type { ToolPageContent } from '@/src/shared/lib/seo';

export const compressToSize: ToolPageContent = {
  title: 'Compress an image to 100 KB, 200 KB or any size',
  description:
    'Get a photo under a file size limit such as 50 KB, 100 KB or 1 MB for an online form. The best quality that fits is picked for you. Free, no uploads.',
  intro:
    'Enter the size limit, and the best quality that fits under it is picked for you. Use it for application forms, ID photos and sites with an upload limit.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Enter the size limit in KB, such as 100 or 200.',
    'Download the photo. It fits under the limit at the highest quality possible.',
  ],
  features: [
    'Any target size in KB',
    'Finds the highest quality that fits',
    'Can also reduce the pixel size when quality alone can’t reach the target',
    'Saves as JPEG or WebP',
  ],
  faq: [
    [
      'How do I get a photo under 100 KB?',
      'Open the photo, set the size limit to 100 KB, and download. If quality alone can’t get there, turn on the option to also reduce the pixel size.',
    ],
    [
      'Why can’t it reach my target size?',
      'Very large photos may not fit a small limit by quality alone. Let it reduce the pixel size too, or resize the photo first.',
    ],
    [
      'Which format should I pick?',
      'Pick JPEG when a form asks for JPG, which most do. WebP gets better quality at the same size where it is accepted.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-image', 'resize-image', 'crop-image'],
};
