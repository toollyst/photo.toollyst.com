import { pdfTool } from '../image-to-pdf/pdf-tool';

export const jpgToPdf = pdfTool({
  slug: 'jpg-to-pdf',
  name: 'JPG to PDF',
  description:
    'Turn JPG photos into one PDF file, one photo per page, ready to email or upload.',
  keywords: ['jpg to pdf', 'jpeg to pdf', 'photo to pdf'],
  listed: false,
});
