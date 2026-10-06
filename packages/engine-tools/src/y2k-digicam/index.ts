import { defineTool } from '@photo/engine';
import { CameraIcon } from 'lucide-react';

import { todayStamp } from '../labels';

export const y2kDigicam = defineTool({
  id: 'y2k-digicam',
  slug: 'y2k-digicam',
  name: 'Y2K Digicam Effect',
  description:
    'Make a photo look taken on an early 2000s digital camera: bright flash look, cool colors, crisp noise and an orange date stamp.',
  category: 'effects',
  icon: CameraIcon,
  keywords: [
    'digicam',
    'ccd',
    'y2k',
    '2000s',
    'digital camera',
    'date stamp',
    'flash',
  ],
  layers: [
    {
      id: 'tone',
      kind: 'adjust',
      props: {
        exposure: 10,
        contrast: 20,
        saturation: 10,
        temperature: -10,
        tint: -2,
      },
    },
    {
      id: 'crisp',
      kind: 'sharpen',
      props: { amount: 70, radius: 1.2, threshold: 0 },
    },
    {
      id: 'noise',
      kind: 'grain',
      props: { amount: 18, size: 1.2, color: true },
    },
    { id: 'edges', kind: 'vignette', props: { amount: 22, size: 60 } },
  ],
  fields: {
    exposure: { bind: 'tone.exposure', label: 'Flash brightness' },
    noise: { bind: 'noise.amount', label: 'Sensor noise' },
    temperature: { bind: 'tone.temperature', label: 'Color cast' },
  },
  // The date is a text layer of its own: pick it to move it or change its look.
  companions: () => [
    {
      toolId: 'layer:text',
      values: {
        text: todayStamp(),
        font: 'mono',
        weight: 700,
        size: 4.5,
        color: '#ff9a3c',
        position: 'bottom-right',
        margin: 4,
        shadow: true,
      },
      knobs: { text: { label: 'Date stamp' } },
    },
  ],
  summarize: (values, t) =>
    t('Digicam · noise {noise}%', { noise: values.noise as number }),
});
