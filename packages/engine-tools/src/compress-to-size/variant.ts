import { type AnyTool, defineTool } from '@photo/engine';
import { GaugeIcon } from 'lucide-react';

/** Compress to Size with a fixed limit, for its own search page. Unlisted. */
export function sizeLimit(targetKB: number, description: string): AnyTool {
  const label = targetKB >= 1000 ? `${targetKB / 1000} MB` : `${targetKB} KB`;
  const slug = `compress-to-${targetKB}kb`;
  return defineTool({
    id: slug,
    slug,
    name: `Compress to ${label}`,
    description,
    category: 'convert',
    icon: GaugeIcon,
    keywords: [
      `${targetKB}kb`,
      `${targetKB} kb`,
      'file size limit',
      'upload limit',
    ],
    listed: false,
    layers: [
      {
        id: 'out',
        kind: 'encode',
        props: { format: 'image/jpeg', mode: 'size', targetKB, shrink: true },
      },
    ],
    fields: {
      targetKB: { bind: 'out.targetKB', label: 'Size limit' },
      shrink: { bind: 'out.shrink' },
    },
    summarize: (values, t) =>
      t('Under {size} KB', { size: values.targetKB as number }),
  });
}
