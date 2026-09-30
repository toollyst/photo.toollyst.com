import { defineTool } from '@photo/engine';
import { Grid3x3Icon } from 'lucide-react';

export const pixelateImage = defineTool({
  id: 'pixelate-image',
  slug: 'pixelate-image',
  name: 'Pixelate Image',
  description:
    'Pixelate a photo or just a part of it to hide faces, names or numbers with a mosaic.',
  category: 'effects',
  icon: Grid3x3Icon,
  keywords: ['mosaic', 'censor', 'hide', 'pixelate face', 'blur text'],
  layers: [
    { id: 'mosaic', kind: 'pixelate', props: { scope: 'inside', size: 3 } },
  ],
  fields: {
    size: { bind: 'mosaic.size' },
    scope: { bind: 'mosaic.scope' },
    area: { bind: 'mosaic.area' },
    shape: { bind: 'mosaic.shape' },
  },
  knobs: { size: {}, scope: {}, area: {} },
  summarize: (values) =>
    values.scope === 'all'
      ? `Pixels ${values.size}%`
      : `Pixelate ${values.scope} the frame`,
});
