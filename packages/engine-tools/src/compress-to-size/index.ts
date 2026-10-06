import { defineTool } from '@photo/engine';
import { GaugeIcon } from 'lucide-react';

import { formatLabel } from '../labels';

export const compressToSize = defineTool({
  id: 'compress-to-size',
  slug: 'compress-to-size',
  name: 'Compress to Size',
  description:
    'Get a photo under a file size limit, such as 100 KB for an online form. The best quality that fits is picked for you.',
  category: 'convert',
  icon: GaugeIcon,
  keywords: [
    '100kb',
    '200kb',
    '50kb',
    '1mb',
    'kb',
    'file size limit',
    'upload limit',
  ],
  layers: [
    {
      id: 'out',
      kind: 'encode',
      props: { format: 'image/jpeg', mode: 'size', targetKB: 200 },
    },
  ],
  fields: {
    targetKB: { bind: 'out.targetKB', label: 'Size limit' },
    format: {
      bind: 'out.format',
      options: [
        { value: 'image/jpeg', label: 'JPEG' },
        { value: 'image/webp', label: 'WebP' },
      ],
    },
    shrink: { bind: 'out.shrink' },
  },
  summarize: (values, t) =>
    `${t('Under {size} KB', { size: values.targetKB as number })} · ${formatLabel(values.format, t)}`,
});
