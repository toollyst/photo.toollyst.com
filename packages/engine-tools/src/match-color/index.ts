import { defineTool } from '@photo/engine';
import { BlendIcon } from 'lucide-react';

export const matchColor = defineTool({
  id: 'match-color',
  slug: 'match-color',
  name: 'Match Color',
  description:
    'Make a photo take the colors and light of another one, so a set of shots looks like it was taken together.',
  category: 'adjust',
  icon: BlendIcon,
  keywords: [
    'match color',
    'color match',
    'match colors between photos',
    'consistent colors',
    'same colors',
    'color transfer',
    'reference photo',
    'batch color',
  ],
  layers: [{ id: 'match', kind: 'match' }],
  fields: {
    reference: { bind: 'match.photos', label: 'Reference' },
    color: { bind: 'match.color' },
    light: { bind: 'match.light' },
    keepWhites: { bind: 'match.keepWhites' },
    strength: { bind: 'match.opacity', label: 'Strength' },
  },
  knobs: { reference: {}, color: {}, light: {} },
  summarize: (values, t) =>
    (values.reference as string[]).length
      ? t('Color {color}% · light {light}%', {
          color: values.color as number,
          light: values.light as number,
        })
      : t('Open a reference too'),
});
