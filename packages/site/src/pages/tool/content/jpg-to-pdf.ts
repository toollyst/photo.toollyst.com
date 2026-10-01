import type { ToolPageContent } from '../../../shared/lib/seo';

export const jpgToPdf: ToolPageContent = {
  title: 'Convert JPG to PDF',
  description:
    'Convert JPG photos to a PDF for free in your browser. Put many JPGs in one file, one per page, on A4 or Letter. No uploads, no sign-up, no watermark.',
  intro:
    'Open one or more JPG photos and download them as a single PDF, one photo per page. It’s the quickest way to send photos of documents or receipts.',
  steps: [
    'Open your JPG photos. Drop them here, paste them, or choose files.',
    'Pick the page size and margin.',
    'Download the PDF.',
  ],
  features: [
    'Many JPGs in one PDF',
    'A4, US Letter or photo-size pages',
    'Pages turn to match each photo',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'How do I turn photos of documents into a PDF?',
      'Take the photos, open them here in page order, and download the PDF. Crop Image first if the edges of the table or desk show.',
    ],
    [
      'Is the JPG quality kept in the PDF?',
      'Nearly. Each page is saved at the Image quality you set, 85% by default, which is hard to tell apart from the original photo.',
    ],
    [
      'Can I convert JPG to PDF on my phone?',
      'Yes. This page works in the browser on iPhone and Android, and the PDF is saved to your downloads.',
    ],
    [
      'Are my photos uploaded?',
      'No. The PDF is made in your browser, and your photos never leave your device.',
    ],
  ],
  related: ['image-to-pdf', 'png-to-pdf', 'crop-image'],
};
