import { defineTool } from '@photo/engine';
import { ContrastIcon } from 'lucide-react';

export const blackAndWhite = defineTool({
  id: 'black-and-white',
  slug: 'black-and-white',
  name: 'Black & White',
  description:
    'Turn a color photo into black and white: soft grayscale, high-contrast noir or warm sepia.',
  category: 'effects',
  icon: ContrastIcon,
  keywords: ['grayscale', 'greyscale', 'monochrome', 'b&w', 'noir', 'sepia'],
  layers: [{ id: 'look', kind: 'filter', props: { look: 'bw' } }],
  fields: {
    look: {
      bind: 'look.look',
      label: 'Style',
      options: [
        { value: 'bw', label: 'Classic' },
        { value: 'noir', label: 'Noir' },
        { value: 'sepia', label: 'Sepia' },
      ],
    },
    amount: { bind: 'look.amount' },
  },
  summarize: (values, t) =>
    values.look === 'noir'
      ? t('Noir')
      : values.look === 'sepia'
        ? t('Sepia')
        : t('Black & white'),
});
