import { defineTool } from '@photo/engine';
import { RotateCwSquareIcon } from 'lucide-react';

export const rotateImage = defineTool({
  id: 'rotate-image',
  slug: 'rotate-image',
  name: 'Rotate Image',
  description:
    'Rotate a photo by 90 or 180 degrees, or by any small angle to straighten it.',
  category: 'edit',
  icon: RotateCwSquareIcon,
  keywords: [
    'rotate 90',
    'rotate photo',
    'sideways photo',
    'straighten',
    'turn image',
  ],
  listed: false,
  layers: [{ id: 'turn', kind: 'transform', props: { rotate: 90 } }],
  fields: {
    rotate: { bind: 'turn.rotate' },
    angle: { bind: 'turn.angle' },
    edges: { bind: 'turn.edges' },
    background: { bind: 'turn.background' },
  },
  knobs: { rotate: {}, angle: {} },
  summarize: (values) =>
    Number(values.angle)
      ? `${values.rotate}° + ${values.angle}°`
      : `${values.rotate}°`,
});
