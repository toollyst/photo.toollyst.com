import { defineTool } from '@photo/engine';
import { SwatchBookIcon } from 'lucide-react';

export const gradientOverlay = defineTool({
  id: 'gradient-overlay',
  slug: 'gradient-overlay',
  name: 'Gradient Overlay',
  description:
    'Lay a two-color gradient over a photo, linear or radial, and choose how it mixes: lighten, darken, color and more.',
  category: 'effects',
  icon: SwatchBookIcon,
  keywords: ['gradient', 'color wash', 'overlay', 'sky tint', 'ombre'],
  layers: [
    {
      id: 'wash',
      kind: 'gradient',
      props: { from: '#7b2ff7', to: '#f107a3', reach: 100, mix: 'soft-light' },
    },
  ],
  fields: {
    shape: { bind: 'wash.shape' },
    from: { bind: 'wash.from' },
    to: { bind: 'wash.to' },
    angle: { bind: 'wash.angle' },
    x: { bind: 'wash.x' },
    y: { bind: 'wash.y' },
    reach: { bind: 'wash.reach' },
    mix: { bind: 'wash.mix' },
    strength: { bind: 'wash.opacity', label: 'Strength' },
  },
  knobs: { shape: {}, from: {}, to: {}, strength: {} },
  summarize: (values, t) =>
    values.shape === 'radial' ? t('Radial gradient') : t('Linear gradient'),
});
