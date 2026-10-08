import { defineTool } from '@photo/engine';
import { SparklesIcon } from 'lucide-react';

export const reduceNoise = defineTool({
  id: 'reduce-noise',
  slug: 'reduce-noise',
  name: 'Reduce Noise',
  description:
    'Clean up grainy night and indoor photos and blocky JPEGs with AI that runs on your device, keeping the detail of skin and fabric.',
  category: 'adjust',
  icon: SparklesIcon,
  keywords: [
    'denoise',
    'noise reduction',
    'remove noise',
    'remove grain',
    'high iso',
    'low light',
    'night photo',
    'jpeg artifacts',
  ],
  layers: [{ id: 'clean', kind: 'denoise' }],
  fields: {
    strength: { bind: 'clean.strength' },
  },
  summarize: (values, t) =>
    t('Noise reduced {strength}%', { strength: values.strength as number }),
});
