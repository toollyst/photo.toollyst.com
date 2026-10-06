import { defineTool, prop } from '@photo/engine';
import { LaughIcon } from 'lucide-react';

const MEME_TEXT = {
  font: 'impact',
  weight: 700,
  size: 10,
  color: '#ffffff',
  outline: '#000000',
  outlineWidth: 16,
  uppercase: true,
  margin: 3,
} as const;

export const memeGenerator = defineTool({
  id: 'meme-generator',
  slug: 'meme-generator',
  name: 'Meme Generator',
  description:
    'Make a classic meme from any photo: bold white top and bottom text with a black outline.',
  category: 'text',
  icon: LaughIcon,
  keywords: ['meme', 'impact font', 'top text', 'bottom text', 'caption meme'],
  layers: [
    {
      id: 'top',
      kind: 'text',
      props: { ...MEME_TEXT, text: 'Top text', position: 'top' },
    },
    {
      id: 'bottom',
      kind: 'text',
      props: { ...MEME_TEXT, text: 'Bottom text', position: 'bottom' },
    },
  ],
  fields: {
    top: { bind: 'top.text', label: 'Top text' },
    bottom: { bind: 'bottom.text', label: 'Bottom text' },
    size: {
      prop: prop.number({
        label: 'Text size',
        default: MEME_TEXT.size,
        min: 3,
        max: 25,
        step: 0.5,
        unit: '%',
        slider: true,
      }),
      apply: (value, set) => {
        set('top.size', value);
        set('bottom.size', value);
      },
    },
    color: {
      prop: prop.color({ label: 'Text color', default: MEME_TEXT.color }),
      apply: (value, set) => {
        set('top.color', value);
        set('bottom.color', value);
      },
    },
  },
  summarize: (values, t) =>
    [values.top, values.bottom].filter(Boolean).join(' / ') || t('Meme'),
});
