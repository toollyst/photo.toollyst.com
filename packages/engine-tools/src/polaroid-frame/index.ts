import { defineTool } from '@photo/engine';
import { ImageIcon } from 'lucide-react';

export const polaroidFrame = defineTool({
  id: 'polaroid-frame',
  slug: 'polaroid-frame',
  name: 'Polaroid Frame',
  description:
    'Put a photo in an instant-film frame with a wide bottom edge and an optional handwritten caption.',
  category: 'edit',
  icon: ImageIcon,
  keywords: [
    'polaroid',
    'instant photo',
    'instax',
    'frame',
    'caption',
    'white border',
  ],
  layers: [
    {
      id: 'frame',
      kind: 'border',
      props: { size: 5, bottom: 22, color: '#fbfaf6' },
    },
  ],
  fields: {
    color: { bind: 'frame.color', label: 'Frame color' },
    bottom: { bind: 'frame.bottom' },
  },
  // The caption is a text layer of its own, written in the wide bottom edge.
  companions: () => [
    {
      toolId: 'layer:text',
      values: {
        text: '',
        font: 'hand',
        weight: 400,
        size: 6,
        color: '#2b2b2b',
        position: 'bottom',
        margin: 7,
      },
      knobs: { text: { label: 'Caption' } },
    },
  ],
  summarize: (_values, t) => t('Polaroid frame'),
});
