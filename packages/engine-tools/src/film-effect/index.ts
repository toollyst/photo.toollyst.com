import { defineTool } from '@photo/engine';
import { FilmIcon } from 'lucide-react';

export const filmEffect = defineTool({
  id: 'film-effect',
  slug: 'film-effect',
  name: 'Film Effect',
  description:
    'Make a digital photo look shot on film: soft faded color, grain and a gentle vignette.',
  category: 'effects',
  icon: FilmIcon,
  keywords: [
    'analog',
    '35mm',
    'film look',
    'grain',
    'kodak',
    'portra',
    'vintage',
  ],
  layers: [
    { id: 'look', kind: 'filter', props: { look: 'film', amount: 85 } },
    { id: 'grain', kind: 'grain', props: { amount: 35, size: 1.6 } },
    { id: 'edges', kind: 'vignette', props: { amount: 30, size: 55 } },
  ],
  fields: {
    look: {
      bind: 'look.look',
      label: 'Film stock',
      options: [
        { value: 'film', label: 'Everyday color' },
        { value: 'vintage', label: 'Vintage' },
        { value: 'fade', label: 'Faded' },
        { value: 'golden', label: 'Golden' },
        { value: 'noir', label: 'Black & white' },
      ],
    },
    amount: { bind: 'look.amount', label: 'Color strength' },
    grain: { bind: 'grain.amount', label: 'Grain' },
    vignette: { bind: 'edges.amount', label: 'Dark corners' },
  },
  summarize: (values, t) =>
    t('Film · grain {grain}%', { grain: values.grain as number }),
});
