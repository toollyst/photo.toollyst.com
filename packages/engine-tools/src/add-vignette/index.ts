import { defineTool } from '@photo/engine';
import { CircleDotIcon } from 'lucide-react';

export const addVignette = defineTool({
  id: 'add-vignette',
  slug: 'add-vignette',
  name: 'Add Vignette',
  description:
    'Darken or lighten the edges of a photo so the eye goes to the subject.',
  category: 'effects',
  icon: CircleDotIcon,
  keywords: ['vignette', 'dark edges', 'dark corners', 'fade edges'],
  layers: [{ id: 'edges', kind: 'vignette' }],
  fields: {
    amount: { bind: 'edges.amount' },
    size: { bind: 'edges.size' },
    softness: { bind: 'edges.softness' },
    roundness: { bind: 'edges.roundness' },
  },
  knobs: { amount: {}, softness: {} },
  summarize: (values, t) =>
    Number(values.amount) < 0
      ? t('Light edges {amount}', { amount: -Number(values.amount) })
      : t('Vignette {amount}', { amount: values.amount as number }),
});
