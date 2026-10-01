import { pdfTool } from '../image-to-pdf/pdf-tool';

export const pngToPdf = pdfTool({
  slug: 'png-to-pdf',
  name: 'PNG to PDF',
  description:
    'Turn PNG images and screenshots into one PDF file, one image per page.',
  keywords: ['png to pdf', 'screenshot to pdf'],
  listed: false,
});
