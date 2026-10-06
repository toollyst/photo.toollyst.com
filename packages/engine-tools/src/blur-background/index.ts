import { defineTool } from '@photo/engine';
import { ApertureIcon } from 'lucide-react';

export const blurBackground = defineTool({
  id: 'blur-background',
  slug: 'blur-background',
  name: 'Blur Background',
  description:
    'Keep the person or object sharp and blur everything behind it, like a camera’s portrait mode. AI finds the subject on your device.',
  category: 'effects',
  icon: ApertureIcon,
  keywords: ['portrait mode', 'bokeh', 'background blur', 'depth', 'focus'],
  layers: [{ id: 'cut', kind: 'cutout', props: { background: 'blur' } }],
  fields: {
    blur: { bind: 'cut.blur' },
    edge: { bind: 'cut.edge' },
  },
  summarize: (values, t) =>
    t('Background blur {blur}%', { blur: values.blur as number }),
});
