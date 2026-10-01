import type { ToolPageContent } from '../../../shared/lib/seo';

export const imageToPdf: ToolPageContent = {
  title: 'Convert images to PDF',
  description:
    'Combine JPG, PNG, WebP and HEIC images into one PDF in your browser. Choose A4, Letter or photo-size pages and the margin. Free, and nothing is uploaded.',
  intro:
    'Open your images in the order you want the pages, and download them as one PDF. Each image gets its own page, fitted to A4, Letter or its own size.',
  steps: [
    'Open your images. Drop them here, paste them, or choose files.',
    'Check the page order, and pick the page size and margin.',
    'Download the PDF.',
  ],
  features: [
    'One PDF from many images, one per page',
    'A4, US Letter, US Legal, A5 or pages the size of each photo',
    'Orientation that follows each photo',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I combine several images into one PDF?',
      'Open them all at once on this page. The first image is page 1 and the rest follow in order; you can change the order under More pages.',
    ],
    [
      'Which page size should I choose?',
      'A4 is the paper size in most of the world and US Letter in the US and Canada. Choose Same as photo when the PDF will only be read on screens.',
    ],
    [
      'How do I make the PDF smaller?',
      'Lower Image quality. You can also add Resize Image before saving, since smaller images make much smaller pages.',
    ],
    [
      'Are my photos uploaded?',
      'No. The PDF is made in your browser, and your photos never leave your device.',
    ],
  ],
  related: ['jpg-to-pdf', 'collage', 'compress-image'],
};
