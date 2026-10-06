import { defineTool } from '@photo/engine';
import { TvIcon } from 'lucide-react';

export const vhsEffect = defineTool({
  id: 'vhs-effect',
  slug: 'vhs-effect',
  name: 'VHS Effect',
  description:
    'Make a photo look like a paused VHS tape: washed-out color, color bleed, scan lines, noise and a PLAY label.',
  category: 'effects',
  icon: TvIcon,
  keywords: [
    'vhs',
    'camcorder',
    '80s',
    '90s',
    'retro tv',
    'tape',
    'analog video',
  ],
  layers: [
    { id: 'look', kind: 'filter', props: { look: 'fade', amount: 70 } },
    { id: 'tone', kind: 'adjust', props: { saturation: 15, temperature: -8 } },
    { id: 'blur', kind: 'blur', props: { radius: 0.15 } },
    {
      id: 'tape',
      kind: 'glitch',
      props: { split: 0.6, slices: 4, tear: 1.5, scanlines: 45 },
    },
    {
      id: 'noise',
      kind: 'grain',
      props: { amount: 30, size: 1.3, color: true },
    },
  ],
  fields: {
    split: { bind: 'tape.split', label: 'Color bleed' },
    scanlines: { bind: 'tape.scanlines' },
    noise: { bind: 'noise.amount', label: 'Noise' },
  },
  // The on-screen label is a text layer of its own, to move or restyle.
  companions: () => [
    {
      toolId: 'layer:text',
      values: {
        text: 'PLAY ▶',
        font: 'mono',
        weight: 700,
        size: 5,
        color: '#ffffff',
        position: 'top-left',
        margin: 5,
        shadow: true,
      },
      knobs: { text: { label: 'Label' } },
    },
  ],
  summarize: (values, t) =>
    t('VHS · noise {noise}%', { noise: values.noise as number }),
});
