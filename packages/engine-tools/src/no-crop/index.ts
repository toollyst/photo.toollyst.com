import { defineTool } from '@photo/engine';
import { ProportionsIcon } from 'lucide-react';

export const noCrop = defineTool({
  id: 'no-crop',
  slug: 'no-crop',
  name: 'Fit Without Cropping',
  description:
    'Pad a photo to a square or any other ratio so nothing gets cut off, for Instagram and other feeds.',
  category: 'edit',
  icon: ProportionsIcon,
  keywords: [
    'no crop',
    'instagram',
    'square',
    'pad',
    'letterbox',
    'whole photo',
  ],
  layers: [{ id: 'pad', kind: 'border', props: { mode: 'aspect', size: 0 } }],
  fields: {
    aspect: { bind: 'pad.aspect' },
    color: { bind: 'pad.color', label: 'Padding color' },
    size: { bind: 'pad.size', label: 'Extra margin' },
  },
  summarize: (values, t) =>
    t('Padded to {aspect}', { aspect: values.aspect as string }),
});
