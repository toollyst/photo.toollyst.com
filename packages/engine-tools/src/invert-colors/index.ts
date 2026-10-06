import { defineTool } from '@photo/engine';
import { SunMoonIcon } from 'lucide-react';

export const invertColors = defineTool({
  id: 'invert-colors',
  slug: 'invert-colors',
  name: 'Invert Colors',
  description:
    'Flip every color to its opposite for a negative image, or blend it in partway.',
  category: 'effects',
  icon: SunMoonIcon,
  keywords: ['negative', 'invert', 'reverse colors', 'opposite colors'],
  layers: [{ id: 'negative', kind: 'filter', props: { look: 'invert' } }],
  fields: {
    amount: { bind: 'negative.amount' },
  },
  summarize: (values, t) =>
    values.amount === 100
      ? t('Inverted')
      : t('Inverted {amount}%', { amount: values.amount as number }),
});
