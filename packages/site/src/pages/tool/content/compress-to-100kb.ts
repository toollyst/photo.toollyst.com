import type { ToolPageContent } from '../../../shared/lib/seo';

export const compressTo100kb: ToolPageContent = {
  title: 'Compress an image to 100 KB',
  description:
    'Get a photo under 100 KB, a common upload limit on forms and job sites, at the best quality that fits. Free in your browser, and nothing is uploaded.',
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
      'Why does my computer show a different size?',
      'Windows counts 1,024 bytes as a KB, so a 99,000-byte file shows as about 97 KB there. The limit here is 100,000 bytes, so the file fits either way.',
    ],
    [
      'Why is my photo 98 KB and not exactly 100?',
      'It picks the highest quality that fits, so it usually lands a little under 100 KB. It never goes over 100,000 bytes.',
    ],
    [
      'Can I get a phone photo under 100 KB without shrinking it?',
      'Rarely. At 70% quality or higher a full phone photo is far bigger than 100 KB. If you turn Shrink if needed off, the quality drops instead and the photo can look blocky.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed to 100 KB in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-50kb', 'compress-to-500kb', 'resize-image'],
};
