import { defineTool, prop } from '@photo/engine';
import { EraserIcon } from 'lucide-react';

export const removeBackground = defineTool({
  id: 'remove-background',
  slug: 'remove-background',
  name: 'Remove Background',
  description:
    'Cut out the person or object in a photo with AI that runs on your device. Keep the background transparent, or fill it with a color.',
  category: 'edit',
  icon: EraserIcon,
  keywords: [
    'background remover',
    'remove bg',
    'transparent background',
    'cut out',
    'png',
    'product photo',
  ],
  layers: [
    { id: 'cut', kind: 'cutout' },
    { id: 'out', kind: 'encode', props: { format: 'image/png' } },
  ],
  fields: {
    background: {
      prop: prop.select({
        label: 'Background',
        default: 'transparent',
        options: [
          { value: 'transparent', label: 'Transparent' },
          { value: 'color', label: 'Color' },
        ],
      }),
      // Transparency needs PNG; a filled background is a photo again, so JPEG.
      apply: (value, set) => {
        set('cut.background', value);
        if (value === 'color') {
          set('out.format', 'image/jpeg');
          set('out.quality', 92);
        }
      },
    },
    color: { bind: 'cut.color' },
    edge: { bind: 'cut.edge' },
    shadow: { bind: 'cut.shadow' },
  },
  summarize: (values, t) =>
    values.background === 'color'
      ? `${t('On {color}', { color: String(values.color) })} · JPEG`
      : `${t('Transparent')} · PNG`,
});
