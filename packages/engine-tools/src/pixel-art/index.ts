import { defineTool } from '@photo/engine';
import { Gamepad2Icon } from 'lucide-react';

export const pixelArt = defineTool({
  id: 'pixel-art',
  slug: 'pixel-art',
  name: 'Pixel Art',
  description:
    'Turn a photo into retro 8-bit pixel art with chunky pixels and a small color palette.',
  category: 'effects',
  icon: Gamepad2Icon,
  keywords: ['8 bit', '8-bit', 'retro', 'pixel', 'game', 'sprite'],
  layers: [{ id: 'pixels', kind: 'pixelate', props: { size: 1.5, levels: 5 } }],
  fields: {
    size: { bind: 'pixels.size' },
    levels: { bind: 'pixels.levels' },
  },
  summarize: (values, t) =>
    Number(values.levels) >= 2
      ? t('{size}% pixels · {levels} levels', {
          size: values.size as number,
          levels: values.levels as number,
        })
      : t('{size}% pixels', { size: values.size as number }),
});
