import { defineTool } from '@photo/engine';
import { ApertureIcon } from 'lucide-react';

import { todayStamp } from '../labels';

export const disposableCamera = defineTool({
  id: 'disposable-camera',
  slug: 'disposable-camera',
  name: 'Disposable Camera Effect',
  description:
    'Turn a phone photo into a disposable camera shot: warm faded color, heavy grain, dark corners and a date stamp.',
  category: 'effects',
  icon: ApertureIcon,
  keywords: [
    'dispo',
    'disposable',
    'point and shoot',
    '35mm',
    'film',
    'party photo',
  ],
  layers: [
    { id: 'look', kind: 'filter', props: { look: 'vintage', amount: 80 } },
    { id: 'tone', kind: 'adjust', props: { contrast: 10, temperature: 12 } },
    { id: 'grain', kind: 'grain', props: { amount: 45, size: 2.2 } },
    {
      id: 'edges',
      kind: 'vignette',
      props: { amount: 55, size: 45, softness: 70 },
    },
    {
      id: 'stamp',
      kind: 'text',
      props: {
        text: todayStamp(),
        font: 'mono',
        weight: 700,
        size: 4,
        color: '#ff8a2a',
        position: 'bottom-right',
        margin: 5,
        shadow: true,
      },
    },
  ],
  fields: {
    date: {
      bind: 'stamp.text',
      label: 'Date stamp',
      hint: 'Clear it to hide the date.',
    },
    grain: { bind: 'grain.amount', label: 'Grain' },
    vignette: { bind: 'edges.amount', label: 'Dark corners' },
    warmth: { bind: 'tone.temperature', label: 'Warmth' },
  },
  summarize: (values) => `Disposable · grain ${values.grain}%`,
});
