import type { ToolPageContent } from '../../../shared/lib/seo';

export const compressTo20kb: ToolPageContent = {
  title: 'Compress an image to 20 KB',
  description:
    'Get a photo, signature or small ID picture under 20 KB for an online form. Quality and, if needed, pixel size are reduced for you. Free, with no uploads.',
  intro:
    'Open the photo and download it under 20 KB. At this size the pixel size usually has to shrink too, and that is done for you.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'The limit is already set to 20 KB. Change it if your form asks for a different size.',
    'Download the photo. It is under 20 KB as JPEG.',
  ],
  features: [
    'Starts at 20 KB',
    'Shrinks the pixel size when needed',
    'Saves as JPEG, which forms accept',
    'Tells you the final size',
  ],
  faq: [
    [
      'What is a 20 KB limit usually for?',
      'Scanned signatures, thumbprints and very small ID photos on government and exam forms.',
    ],
    [
      'Why did my photo get smaller in pixels?',
      'A full phone photo can’t reach 20 KB at a clean quality, so it is scaled down until it fits at 70% quality or higher. Forms at this size expect a small picture anyway.',
    ],
    [
      'How can I keep a signature readable at 20 KB?',
      'Crop tightly around the signature first, so the pixels go to the ink, not empty paper.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed to 20 KB in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-50kb', 'crop-image', 'compress-to-size'],
};
