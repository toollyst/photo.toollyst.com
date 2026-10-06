import { defineTool } from '@photo/engine';
import { CircleIcon } from 'lucide-react';

export const circleCrop = defineTool({
  id: 'circle-crop',
  slug: 'circle-crop',
  name: 'Circle Crop',
  description:
    'Cut a photo into a circle, ready for a profile picture. Drag the frame to pick the face or subject.',
  category: 'edit',
  icon: CircleIcon,
  keywords: ['round', 'profile picture', 'avatar', 'pfp', 'circle'],
  layers: [
    { id: 'crop', kind: 'crop', props: { aspect: '1:1' } },
    {
      id: 'shape',
      kind: 'border',
      props: { size: 0, radius: 50, color: 'transparent' },
    },
    { id: 'out', kind: 'encode', props: { format: 'image/png' } },
  ],
  fields: {
    area: { bind: 'crop.area', hint: 'Drag the frame on the photo.' },
    color: { bind: 'shape.color', label: 'Outside color' },
  },
  summarize: (_values, t) => t('Circle'),
});
