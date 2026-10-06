import { defineTool } from '@photo/engine';
import { FileType2Icon } from 'lucide-react';

import { formatLabel } from '../labels';

export const convertImage = defineTool({
  id: 'convert-image',
  slug: 'convert-image',
  name: 'Convert Image',
  description:
    'Change a photo to JPEG, PNG or WebP. Transparent areas get a background color when the format has no transparency.',
  category: 'convert',
  icon: FileType2Icon,
  keywords: [
    'png to jpg',
    'jpg to png',
    'webp to jpg',
    'jpg to webp',
    'webp to png',
    'format',
  ],
  layers: [
    { id: 'out', kind: 'encode', props: { format: 'image/jpeg', quality: 92 } },
  ],
  fields: {
    format: {
      bind: 'out.format',
      label: 'Convert to',
      options: [
        { value: 'image/jpeg', label: 'JPEG' },
        { value: 'image/png', label: 'PNG' },
        { value: 'image/webp', label: 'WebP' },
      ],
    },
    quality: { bind: 'out.quality' },
    matte: { bind: 'out.matte' },
  },
  summarize: (values, t) =>
    t('To {format}', { format: formatLabel(values.format, t) }),
});
