import { defineTool } from '@photo/engine';
import { ScalingIcon } from 'lucide-react';

export const resizeImage = defineTool({
  id: 'resize-image',
  slug: 'resize-image',
  name: 'Resize Image',
  description:
    'Change the size of a photo in pixels or by percentage. Keep its shape, or fit it to an exact size.',
  category: 'edit',
  icon: ScalingIcon,
  keywords: [
    'scale',
    'dimensions',
    'pixels',
    'smaller',
    'bigger',
    'width',
    'height',
  ],
  layers: [{ id: 'size', kind: 'resize' }],
  fields: {
    mode: { bind: 'size.mode' },
    scale: { bind: 'size.scale' },
    width: { bind: 'size.width' },
    height: { bind: 'size.height' },
    longest: { bind: 'size.longest' },
    fill: { bind: 'size.fill' },
    background: { bind: 'size.background' },
    enlarge: { bind: 'size.enlarge' },
  },
  knobs: { mode: {}, scale: {}, width: {}, height: {}, longest: {} },
  summarize: (values) => {
    switch (values.mode) {
      case 'scale':
        return `${values.scale}%`;
      case 'width':
        return `${values.width} px wide`;
      case 'height':
        return `${values.height} px tall`;
      case 'longest':
        return `Longest side ${values.longest} px`;
      case 'fit':
        return `Fit in ${values.width}×${values.height}`;
      default:
        return `${values.width}×${values.height}`;
    }
  },
});
