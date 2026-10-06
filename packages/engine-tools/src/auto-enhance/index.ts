import { defineTool } from '@photo/engine';
import { Wand2Icon } from 'lucide-react';

export const autoEnhance = defineTool({
  id: 'auto-enhance',
  slug: 'auto-enhance',
  name: 'Auto Enhance',
  description:
    'Fix a flat, dull or tinted photo in one step: the tones are stretched, color casts removed and detail sharpened.',
  category: 'adjust',
  icon: Wand2Icon,
  keywords: [
    'auto fix',
    'one click',
    'enhance',
    'improve photo',
    'auto color',
    'auto levels',
  ],
  layers: [
    { id: 'tones', kind: 'levels', props: { opacity: 80 } },
    { id: 'color', kind: 'adjust', props: { vibrance: 12 } },
    { id: 'crisp', kind: 'sharpen', props: { amount: 45, radius: 0.8 } },
  ],
  fields: {
    perChannel: { bind: 'tones.perChannel' },
    clip: { bind: 'tones.clip', label: 'Contrast' },
    amount: { bind: 'tones.opacity', label: 'Strength' },
    gamma: { bind: 'tones.gamma' },
    vibrance: { bind: 'color.vibrance' },
    sharpen: { bind: 'crisp.amount', label: 'Sharpen' },
  },
  knobs: { amount: {} },
  summarize: (values, t) =>
    values.perChannel ? t('Auto tones and color') : t('Auto tones'),
});
