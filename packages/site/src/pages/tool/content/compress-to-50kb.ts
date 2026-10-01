import type { ToolPageContent } from '../../../shared/lib/seo';

export const compressTo50kb: ToolPageContent = {
  title: 'Compress an image to 50 KB',
  description:
    'Get a photo under 50 KB for an application form, ID photo or profile upload, at the best quality that fits. Free in your browser, and nothing is uploaded.',
  intro:
    'Open the photo and download it under 50 KB. The highest quality that fits is picked, and the pixel size is only reduced if it has to be.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'The limit is already set to 50 KB. Change it if your form asks for a different size.',
    'Download the photo. It is under 50 KB as JPEG.',
  ],
  features: [
    'Starts at 50 KB',
    'Highest quality that fits',
    'Shrinks the pixel size only if needed',
    'Saves as JPEG',
  ],
  faq: [
    [
      'How do I compress a passport-size photo to 50 KB?',
      'Crop it to the size the form wants first, then open it here. Small, cropped photos reach 50 KB at good quality.',
    ],
    [
      'Will my 50 KB photo look blurry?',
      'No. Quality stays at 70% or higher, and a large photo is scaled down to fit instead. Crop it first so the part that matters keeps as many pixels as possible.',
    ],
    [
      'My form asks for 10–50 KB. Is that fine?',
      'Yes. The result lands a little under 50 KB and is never more than 50,000 bytes, so it passes whether the form counts a KB as 1,000 or 1,024 bytes.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is compressed to 50 KB in your browser and never leaves your device.',
    ],
  ],
  related: ['compress-to-20kb', 'compress-to-100kb', 'crop-image'],
};
