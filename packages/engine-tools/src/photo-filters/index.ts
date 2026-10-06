import { defineTool, FILTER_LOOKS, type Translate } from '@photo/engine';
import { SparklesIcon } from 'lucide-react';

const lookLabel = (look: unknown, t: Translate) => {
  const option = FILTER_LOOKS.find((option) => option.value === look);
  return option ? t(option.label) : t('Filter');
};

export const photoFilters = defineTool({
  id: 'photo-filters',
  slug: 'photo-filters',
  name: 'Photo Filters',
  description:
    'Give a photo a look in one click: film, vintage, faded, golden hour, black and white and more, at any strength.',
  category: 'effects',
  icon: SparklesIcon,
  keywords: ['filter', 'look', 'preset', 'vintage', 'film', 'aesthetic', 'lut'],
  layers: [{ id: 'look', kind: 'filter' }],
  fields: {
    look: { bind: 'look.look' },
    amount: { bind: 'look.amount' },
  },
  summarize: (values, t) => `${lookLabel(values.look, t)} · ${values.amount}%`,
});
