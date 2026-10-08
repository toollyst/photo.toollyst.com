import type { ToolPageContent } from '../../../shared/lib/seo';

export const passportPhoto: ToolPageContent = {
  title: 'Make a passport photo',
  description:
    'Crop a photo to passport, visa or ID size for Korea, the US, Japan, France, China or Canada at 300 dpi, under a file size limit if needed. Free, no upload.',
  intro:
    'Pick the document, drag the frame so the face sits in the middle, and download a JPG at its exact pixel size, under the file size limit an online form asks for.',
  steps: [
    'Open a photo of yourself taken against a plain, light wall.',
    'Pick the document, then drag the frame over the face.',
    'Set a file size limit if the form has one, and download the JPG.',
  ],
  features: [
    'Korea, US, Japan, France and Canada passports, China visa, 3 × 4 cm résumé',
    'Exact pixel size at 300 dpi',
    'A file size limit that keeps the pixel size',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'What size is a US passport photo in pixels?',
      '2 × 2 inches, which is 600 × 600 pixels at 300 dpi, with the head 1 to 1 3/8 inches from the chin to the top of the head. Choose 2 × 2 in here and the download is exactly that size.',
    ],
    [
      'What size is a Korean passport photo?',
      '3.5 × 4.5 cm, which is 413 × 531 pixels at 300 dpi, with the head 3.2 to 3.6 cm from the chin to the top of the head. An online application takes a JPG of 500 KB or less, so set the file size limit to 500.',
    ],
    [
      'Can I change the background of a passport photo?',
      'Not for Korea, the US, Japan or Canada: they reject passport photos that were edited, and Korea names a removed or replaced background. Take the photo against a plain white wall. For a résumé photo, add Change Background Color and pick white.',
    ],
    [
      'Will my photo be accepted?',
      'This tool gets the size and file right, but each country also has rules for the pose, lighting and expression. Check them on your government’s passport site before you apply.',
    ],
    [
      'Are my photos uploaded?',
      'No. The photo is cropped in your browser, and it never leaves your device.',
    ],
  ],
  related: ['change-background-color', 'crop-image', 'compress-to-50kb'],
};
