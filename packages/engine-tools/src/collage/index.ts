import { defineTool } from '@photo/engine';
import { LayoutGridIcon } from 'lucide-react';

const LAYOUT_NAMES: Record<string, string> = {
  'row-2': 'Side by side',
  'column-2': 'Stacked',
  'row-3': 'Three across',
  'grid-4': '2 × 2',
  'grid-6': '3 × 2',
  'grid-9': '3 × 3',
  'big-left': 'One big, two small',
  'big-top': 'One wide, three below',
};

export const collage = defineTool({
  id: 'collage',
  slug: 'collage',
  name: 'Photo Collage',
  description:
    'Put several open photos together in a grid or mosaic, with gaps, margins, rounded corners and a background color.',
  category: 'combine',
  icon: LayoutGridIcon,
  keywords: [
    'collage maker',
    'photo grid',
    'combine photos',
    'mosaic',
    'picture collage',
  ],
  layers: [{ id: 'grid', kind: 'collage' }],
  fields: {
    layout: {
      bind: 'grid.layout',
      options: Object.entries(LAYOUT_NAMES).map(([value, label]) => ({
        value,
        label,
      })),
    },
    photos: { bind: 'grid.photos', label: 'Photos' },
    cell: { bind: 'grid.cell' },
    fit: { bind: 'grid.fit' },
    gap: { bind: 'grid.gap' },
    padding: { bind: 'grid.padding' },
    radius: { bind: 'grid.radius' },
    background: { bind: 'grid.background' },
    width: { bind: 'grid.width' },
  },
  knobs: { layout: {}, photos: {}, gap: {}, background: {} },
  summarize: (values, t) => {
    const layout = LAYOUT_NAMES[String(values.layout)];
    return `${layout ? t(layout) : t('Collage')} · ${t('{count} photos', { count: (values.photos as string[]).length + 1 })}`;
  },
});
