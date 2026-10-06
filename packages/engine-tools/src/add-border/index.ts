import { defineTool } from '@photo/engine';
import { FrameIcon } from 'lucide-react';

export const addBorder = defineTool({
  id: 'add-border',
  slug: 'add-border',
  name: 'Add Border',
  description:
    'Put a border or frame around a photo, in any color, with square or rounded corners.',
  category: 'edit',
  icon: FrameIcon,
  keywords: ['frame', 'padding', 'margin', 'white border', 'outline'],
  layers: [{ id: 'frame', kind: 'border' }],
  fields: {
    size: { bind: 'frame.size' },
    color: { bind: 'frame.color' },
    radius: { bind: 'frame.radius' },
  },
  summarize: (values, t) =>
    t('{size}% border', { size: values.size as number }),
});
