import { defineTool } from '@photo/engine';
import { ShieldCheckIcon } from 'lucide-react';

export const removeMetadata = defineTool({
  id: 'remove-metadata',
  slug: 'remove-metadata',
  name: 'Remove Metadata',
  description:
    'Save a copy of a photo without its hidden details: GPS location, camera, date taken and other EXIF data.',
  category: 'convert',
  icon: ShieldCheckIcon,
  keywords: ['exif', 'gps', 'location', 'privacy', 'strip metadata'],
  // Saving the pixels again leaves every tag behind; the format stays.
  layers: [{ id: 'out', kind: 'encode', props: { quality: 92 } }],
  fields: {
    quality: {
      bind: 'out.quality',
      hint: 'JPEG and WebP photos are saved again at this quality. PNG stays lossless.',
    },
  },
  summarize: (_values, t) => t('No location, camera or date'),
});
