import { defineTool } from '@photo/engine';
import { TypeIcon } from 'lucide-react';

export const addText = defineTool({
  id: 'add-text',
  slug: 'add-text',
  name: 'Add Text to Photo',
  description:
    'Write a caption or title on a photo. Pick the font, size, color and position, with an outline, shadow or box behind it.',
  category: 'text',
  icon: TypeIcon,
  keywords: [
    'caption',
    'text on image',
    'title',
    'write on photo',
    'quote',
    'label',
  ],
  layers: [{ id: 'caption', kind: 'text', props: { shadow: true } }],
  fields: {
    text: { bind: 'caption.text' },
    font: { bind: 'caption.font' },
    weight: { bind: 'caption.weight' },
    size: { bind: 'caption.size' },
    color: { bind: 'caption.color' },
    position: { bind: 'caption.position' },
    placement: { bind: 'caption.placement' },
    margin: { bind: 'caption.margin' },
    outline: { bind: 'caption.outline' },
    outlineWidth: { bind: 'caption.outlineWidth' },
    shadow: { bind: 'caption.shadow' },
    background: { bind: 'caption.background' },
    uppercase: { bind: 'caption.uppercase' },
  },
  knobs: {
    text: {},
    font: {},
    size: {},
    color: {},
    position: {},
    placement: {},
  },
  summarize: (values) => `“${String(values.text).split('\n')[0]}”`,
});
