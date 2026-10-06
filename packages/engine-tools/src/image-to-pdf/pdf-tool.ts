import { type AnyTool, defineTool } from '@photo/engine';
import { FileTextIcon } from 'lucide-react';

type PdfTool = {
  slug: string;
  name: string;
  description: string;
  keywords: string[];
  listed?: boolean;
};

const PAGE_LABELS: Record<string, string> = {
  a4: 'A4',
  letter: 'Letter',
  legal: 'Legal',
  a5: 'A5',
  fit: 'Photo size',
};

/** Saves photos as one PDF. Variants (JPG to PDF…) exist for their own search pages. */
export function pdfTool(tool: PdfTool): AnyTool {
  return defineTool({
    id: tool.slug,
    slug: tool.slug,
    name: tool.name,
    description: tool.description,
    category: 'combine',
    icon: FileTextIcon,
    keywords: tool.keywords,
    listed: tool.listed,
    layers: [{ id: 'pdf', kind: 'pdf' }],
    fields: {
      photos: { bind: 'pdf.photos' },
      size: { bind: 'pdf.size' },
      orientation: { bind: 'pdf.orientation' },
      margin: { bind: 'pdf.margin' },
      quality: { bind: 'pdf.quality' },
    },
    knobs: { photos: {}, size: {}, orientation: {} },
    summarize: (values, t) => {
      const pages =
        1 + (Array.isArray(values.photos) ? values.photos.length : 0);
      const size = PAGE_LABELS[String(values.size)];
      return `${pages === 1 ? t('1 page') : t('{count} pages', { count: pages })} · ${size ? t(size) : ''}`;
    },
  });
}
