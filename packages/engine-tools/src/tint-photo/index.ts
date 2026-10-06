import { defineTool } from '@photo/engine';
import { PaintBucketIcon } from 'lucide-react';

export const tintPhoto = defineTool({
  id: 'tint-photo',
  slug: 'tint-photo',
  name: 'Tint Photo',
  description:
    'Wash a whole photo in one color, like a blue, rose or amber monochrome, keeping its light and shade.',
  category: 'effects',
  icon: PaintBucketIcon,
  keywords: ['tint', 'color overlay', 'monochrome', 'one color', 'colorize'],
  layers: [
    { id: 'tint', kind: 'hue', props: { mode: 'colorize', color: 210 } },
  ],
  fields: {
    color: { bind: 'tint.color' },
    strength: { bind: 'tint.strength' },
    lightness: { bind: 'tint.lightness' },
    amount: { bind: 'tint.opacity', label: 'Tint amount' },
  },
  knobs: { color: {}, strength: {} },
  summarize: (values, t) =>
    t('Tint {color}° · {strength}%', {
      color: values.color as number,
      strength: values.strength as number,
    }),
});
