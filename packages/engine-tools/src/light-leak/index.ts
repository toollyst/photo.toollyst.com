import { defineTool, prop } from '@photo/engine';
import { SunriseIcon } from 'lucide-react';

const CORNERS: Record<string, [number, number]> = {
  'top-left': [0, 0],
  'top-right': [100, 0],
  'bottom-left': [0, 100],
  'bottom-right': [100, 100],
};

export const lightLeak = defineTool({
  id: 'light-leak',
  slug: 'light-leak',
  name: 'Light Leak',
  description:
    'Add a warm glow bleeding in from a corner, like light leaking into an old film camera.',
  category: 'effects',
  icon: SunriseIcon,
  keywords: ['light leak', 'film glow', 'lens flare', 'warm glow', 'analog'],
  layers: [
    {
      id: 'leak',
      kind: 'gradient',
      props: {
        shape: 'radial',
        from: '#ff5e1a',
        reach: 60,
        mix: 'screen',
        opacity: 80,
      },
    },
  ],
  fields: {
    corner: {
      prop: prop.select({
        label: 'From',
        default: 'top-left',
        options: [
          { value: 'top-left', label: 'Top left' },
          { value: 'top-right', label: 'Top right' },
          { value: 'bottom-left', label: 'Bottom left' },
          { value: 'bottom-right', label: 'Bottom right' },
        ],
      }),
      apply: (value, set) => {
        const [x, y] = CORNERS[String(value)] ?? CORNERS['top-left'];
        set('leak.x', x);
        set('leak.y', y);
      },
    },
    color: { bind: 'leak.from', label: 'Color' },
    reach: { bind: 'leak.reach', label: 'Size' },
    strength: { bind: 'leak.opacity', label: 'Strength' },
  },
  knobs: { corner: {}, color: {}, strength: {} },
  // "Leak from top left": the corner reads as its words.
  summarize: (values, t) =>
    t('Leak from {corner}', {
      corner: t(String(values.corner).replace('-', ' ')),
    }),
});
