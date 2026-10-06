import { defineTool } from '@photo/engine';
import { Minimize2Icon } from 'lucide-react';

import { formatLabel } from '../labels';

export const compressImage = defineTool({
  id: 'compress-image',
  slug: 'compress-image',
  name: 'Compress Image',
  description:
    'Make a photo smaller in file size while it still looks sharp. Lower the quality until the size is right.',
  category: 'convert',
  icon: Minimize2Icon,
  keywords: ['reduce file size', 'optimize', 'shrink', 'jpg', 'png', 'webp'],
  layers: [{ id: 'out', kind: 'encode', props: { quality: 75 } }],
  fields: {
    quality: { bind: 'out.quality' },
    format: {
      bind: 'out.format',
      hint: 'PNG files shrink much more as JPEG or WebP.',
      options: [
        { value: 'keep', label: 'Same as original' },
        { value: 'image/jpeg', label: 'JPEG' },
        { value: 'image/webp', label: 'WebP' },
      ],
    },
  },
  summarize: (values, t) =>
    `${values.quality}% · ${formatLabel(values.format, t)}`,
});
