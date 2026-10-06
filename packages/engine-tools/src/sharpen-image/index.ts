import { defineTool } from '@photo/engine';
import { FocusIcon } from 'lucide-react';

export const sharpenImage = defineTool({
  id: 'sharpen-image',
  slug: 'sharpen-image',
  name: 'Sharpen Image',
  description:
    'Make a soft photo look crisper by bringing out edges and fine detail.',
  category: 'adjust',
  icon: FocusIcon,
  keywords: ['sharpen', 'unblur', 'crisp', 'detail', 'clarity', 'unsharp mask'],
  layers: [{ id: 'sharp', kind: 'sharpen' }],
  fields: {
    amount: { bind: 'sharp.amount' },
    radius: { bind: 'sharp.radius' },
    threshold: { bind: 'sharp.threshold' },
  },
  knobs: { amount: {} },
  summarize: (values, t) =>
    t('Sharpen {amount}% · {radius}px', {
      amount: values.amount as number,
      radius: values.radius as number,
    }),
});
