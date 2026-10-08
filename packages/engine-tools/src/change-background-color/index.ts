import { defineTool } from '@photo/engine';
import { PaintBucketIcon } from 'lucide-react';

/** A search page for Remove Background with a filled background, e.g. white for product photos. */
export const changeBackgroundColor = defineTool({
  id: 'change-background-color',
  slug: 'change-background-color',
  name: 'Change Background Color',
  description:
    'Replace the background of a photo with white or any color. AI finds the person or object on your device.',
  category: 'edit',
  icon: PaintBucketIcon,
  keywords: ['white background', 'background color', 'product photo'],
  listed: false,
  layers: [
    { id: 'cut', kind: 'cutout', props: { background: 'color' } },
    {
      id: 'out',
      kind: 'encode',
      props: { format: 'image/jpeg', quality: 92 },
    },
  ],
  fields: {
    color: { bind: 'cut.color' },
    edge: { bind: 'cut.edge' },
    shadow: { bind: 'cut.shadow' },
  },
  summarize: (values, t) => t('On {color}', { color: String(values.color) }),
});
