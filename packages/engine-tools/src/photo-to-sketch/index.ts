import { defineTool } from '@photo/engine';
import { PencilLineIcon } from 'lucide-react';

export const photoToSketch = defineTool({
  id: 'photo-to-sketch',
  slug: 'photo-to-sketch',
  name: 'Photo to Sketch',
  description:
    'Turn a photo into a pencil drawing, in graphite gray or colored pencil, with fine or broad lines.',
  category: 'effects',
  icon: PencilLineIcon,
  keywords: [
    'sketch',
    'pencil drawing',
    'line drawing',
    'drawing effect',
    'photo to drawing',
  ],
  layers: [{ id: 'pencil', kind: 'sketch' }],
  fields: {
    detail: { bind: 'pencil.detail' },
    darkness: { bind: 'pencil.darkness' },
    color: { bind: 'pencil.color' },
  },
  summarize: (values, t) =>
    values.color ? t('Colored pencil') : t('Pencil sketch'),
});
