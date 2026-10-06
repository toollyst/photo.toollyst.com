import { defineTool } from '@photo/engine';
import { SprayCanIcon } from 'lucide-react';

export const addGrain = defineTool({
  id: 'add-grain',
  slug: 'add-grain',
  name: 'Add Film Grain',
  description:
    'Add fine or coarse film grain to a photo, in gray or color, for an analog texture.',
  category: 'effects',
  icon: SprayCanIcon,
  keywords: ['grain', 'noise', 'texture', 'analog', 'film grain'],
  layers: [{ id: 'grain', kind: 'grain' }],
  fields: {
    amount: { bind: 'grain.amount' },
    size: { bind: 'grain.size' },
    color: { bind: 'grain.color' },
  },
  knobs: { amount: {}, size: {} },
  summarize: (values, t) =>
    t('Grain {amount}% · size {size}', {
      amount: values.amount as number,
      size: values.size as number,
    }),
});
