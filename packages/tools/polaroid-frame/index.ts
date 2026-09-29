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
    {
      id: 'caption',
      kind: 'text',
      props: {
        text: '',
        font: 'hand',
        weight: 400,
        size: 6,
        color: '#2b2b2b',
        position: 'bottom',
        margin: 7,
      },
    },
  ],
  fields: {
    caption: {
      bind: 'caption.text',
      label: 'Caption',
      hint: 'Written in the wide bottom edge. Leave empty for none.',
    },
    color: { bind: 'frame.color', label: 'Frame color' },
    bottom: { bind: 'frame.bottom' },
  },
  summarize: (values) =>
    values.caption ? `Polaroid · “${values.caption}”` : 'Polaroid',
});
