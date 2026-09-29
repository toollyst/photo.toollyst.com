import { defineTool } from '@photo/engine';
import { FlipHorizontal2Icon } from 'lucide-react';

export const mirrorEffect = defineTool({
  id: 'mirror-effect',
  slug: 'mirror-effect',
  name: 'Mirror Effect',
  description:
    'Make a photo symmetrical by reflecting one half onto the other, or one quarter into all four corners.',
  category: 'effects',
  icon: FlipHorizontal2Icon,
  keywords: ['mirror', 'symmetry', 'reflection', 'kaleidoscope', 'twin'],
  layers: [{ id: 'mirror', kind: 'mirror' }],
  fields: {
    keep: { bind: 'mirror.keep' },
  },
  summarize: (values) => `Mirror ${values.keep}`,
});
