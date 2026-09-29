import { pdfTool } from './pdf-tool';

export const imageToPdf = pdfTool({
  slug: 'image-to-pdf',
  name: 'Image to PDF',
  description:
    'Put one or more photos into a single PDF, one photo per page, on A4, Letter or pages the size of each photo.',
  keywords: ['pdf', 'jpg to pdf', 'png to pdf', 'combine', 'document', 'scan'],
});
