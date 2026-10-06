import { defineTool } from '@photo/engine';
import { Columns2Icon } from 'lucide-react';

export const mergeImages = defineTool({
  id: 'merge-images',
  slug: 'merge-images',
  name: 'Merge Images',
  description:
    'Join photos into one image side by side or top to bottom, each kept whole at its own shape.',
  category: 'combine',
  icon: Columns2Icon,
  keywords: [
    'merge photos',
    'join images',
    'combine images',
    'side by side',
    'stitch',
    'before and after',
  ],
  layers: [
    {
      id: 'join',
      kind: 'collage',
      props: { layout: 'join-row', gap: 0, padding: 0 },
    },
  ],
  fields: {
    layout: {
      bind: 'join.layout',
      label: 'Direction',
      options: [
        { value: 'join-row', label: 'Side by side' },
        { value: 'join-column', label: 'Top to bottom' },
      ],
    },
    photos: { bind: 'join.photos', label: 'Photos' },
    gap: { bind: 'join.gap' },
    padding: { bind: 'join.padding' },
    background: { bind: 'join.background' },
    width: { bind: 'join.width' },
  },
  knobs: { layout: {}, photos: {}, gap: {} },
  summarize: (values, t) =>
    `${values.layout === 'join-column' ? t('Top to bottom') : t('Side by side')} · ${t('{count} photos', { count: (values.photos as string[]).length + 1 })}`,
});
