import type { ToolPageContent } from '../../../shared/lib/seo';

export const compressToSize: ToolPageContent = {
  title: 'Compress an image to a specific file size',
  description:
    'Get a photo under any file size limit for a form, a job site or an email. Enter the limit and the best quality that fits is picked for you. Free, no uploads.',
  intro:
    'Enter the size limit, and the best quality that fits under it is picked for you. Use it for application forms, ID photos and sites with an upload limit.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Enter the size limit in KB from your form or site.',
    'Download the photo. It fits under the limit at the best quality for its pixel size.',
  ],
  features: [
    'Any target size in KB',
    'Finds the highest quality that fits',
    'Keeps quality at 70% or higher by reducing the pixel size first',
    'Saves as JPEG or WebP',
  ],
  faq: [
    [
      'What size limit do forms usually ask for?',
      'Limits vary widely. Enter the exact limit from the form; the photo lands just under it.',
    ],
    [
      'Why can’t it reach my target size?',
      'The limit is too small even at the lowest quality, which happens when Shrink if needed is off. Turn it on, or resize the photo first.',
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
