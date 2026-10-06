import { defineTool } from '@photo/engine';
import { SquareRoundCornerIcon } from 'lucide-react';

export const roundCorners = defineTool({
  id: 'round-corners',
  slug: 'round-corners',
  name: 'Round Corners',
  description:
    'Give a photo rounded corners. The corners stay transparent, so it is saved as PNG.',
  category: 'edit',
  icon: SquareRoundCornerIcon,
  keywords: ['rounded', 'corner radius', 'transparent corners', 'app icon'],
  layers: [
    {
      id: 'shape',
      kind: 'border',
      props: { size: 0, radius: 8, color: 'transparent' },
    },
    { id: 'out', kind: 'encode', props: { format: 'image/png' } },
  ],
  fields: {
    radius: { bind: 'shape.radius', min: 0.5 },
    color: { bind: 'shape.color', label: 'Corner color' },
  },
  summarize: (values, t) =>
    t('{radius}% corners', { radius: values.radius as number }),
});
