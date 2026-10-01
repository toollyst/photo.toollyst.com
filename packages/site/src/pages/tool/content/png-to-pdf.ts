import type { ToolPageContent } from '../../../shared/lib/seo';

export const pngToPdf: ToolPageContent = {
  title: 'Convert PNG to PDF',
  description:
    'Convert PNG images and screenshots to a PDF in your browser, one image per page. Pick A4, Letter or screenshot-size pages. Free, with nothing uploaded.',
  intro:
    'Open PNG images or screenshots and download them as one PDF, one image per page. Choose Same as photo to keep each screenshot’s shape.',
  steps: [
    'Open your PNG images. Drop them here, paste them, or choose files.',
    'Pick the page size and margin.',
    'Download the PDF.',
  ],
  features: [
    'Screenshots and PNG images in one PDF',
    'Pages the size of each image, or paper sizes',
    'Paste screenshots straight from the clipboard',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I save screenshots as a PDF?',
      'Paste or drop the screenshots here in order, choose Same as photo for the page size, and download the PDF.',
    ],
    [
      'What happens to transparent areas in a PNG?',
      'They turn white, since the pages of the PDF are white.',
    ],
    [
      'Will text in screenshots stay sharp?',
      'Yes at high Image quality. Keep it at 85% or above for screenshots with small text.',
    ],
    [
      'Are my photos uploaded?',
      'No. The PDF is made in your browser, and your images never leave your device.',
    ],
  ],
  related: ['image-to-pdf', 'jpg-to-pdf', 'png-to-jpg'],
};
