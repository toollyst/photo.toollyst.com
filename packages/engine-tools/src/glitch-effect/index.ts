import { defineTool } from '@photo/engine';
import { ZapIcon } from 'lucide-react';

export const glitchEffect = defineTool({
  id: 'glitch-effect',
  slug: 'glitch-effect',
  name: 'Glitch Effect',
  description:
    'Break a photo up like a corrupted screen: color channels pulled apart, torn slices and scan lines.',
  category: 'effects',
  icon: ZapIcon,
  keywords: [
    'glitch',
    'rgb split',
    'chromatic aberration',
    'datamosh',
    'cyberpunk',
    'distort',
  ],
  layers: [{ id: 'glitch', kind: 'glitch' }],
  fields: {
    split: { bind: 'glitch.split' },
    slices: { bind: 'glitch.slices' },
    tear: { bind: 'glitch.tear' },
    scanlines: { bind: 'glitch.scanlines' },
    seed: {
      bind: 'glitch.seed',
      label: 'Variation',
      hint: 'Try other numbers for a different tear pattern.',
    },
  },
  knobs: { split: {}, tear: {}, seed: {} },
  summarize: (values, t) =>
    t('Split {split}% · {slices} slices', {
      split: values.split as number,
      slices: values.slices as number,
    }),
});
