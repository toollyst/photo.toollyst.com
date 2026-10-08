import { defineTool } from '@photo/engine';
import { ImageUpscaleIcon } from 'lucide-react';

export const upscaleImage = defineTool({
  id: 'upscale-image',
  slug: 'upscale-image',
  name: 'Upscale Image',
  description:
    'Make a small or low-resolution photo 2 or 4 times larger with AI that runs on your device. It draws real detail instead of blur, so the photo prints sharper.',
  category: 'edit',
  icon: ImageUpscaleIcon,
  keywords: [
    'upscaler',
    'super resolution',
    'enhance resolution',
    'increase resolution',
    'enlarge',
    'print',
    'ai',
  ],
  layers: [{ id: 'up', kind: 'upscale' }],
  fields: {
    factor: { bind: 'up.factor' },
  },
  summarize: (values) => (values.factor === '4' ? '4×' : '2×'),
});
