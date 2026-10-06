import { defineTool } from '@photo/engine';
import { DropletIcon } from 'lucide-react';

export const blurImage = defineTool({
  id: 'blur-image',
  slug: 'blur-image',
  name: 'Blur Image',
  description:
    'Blur a whole photo, or only part of it such as a face, a license plate or the background.',
  category: 'effects',
  icon: DropletIcon,
  keywords: [
    'blur',
    'censor',
    'hide face',
    'license plate',
    'soften',
    'gaussian',
  ],
  layers: [{ id: 'blur', kind: 'blur', props: { radius: 2 } }],
  fields: {
    radius: { bind: 'blur.radius' },
    scope: { bind: 'blur.scope' },
    area: { bind: 'blur.area' },
    shape: { bind: 'blur.shape' },
    feather: { bind: 'blur.feather' },
  },
  knobs: { radius: {}, scope: {}, area: {} },
  summarize: (values, t) =>
    values.scope === 'all'
      ? t('Blur {radius}%', { radius: values.radius as number })
      : values.scope === 'outside'
        ? t('Blur outside the frame')
        : t('Blur inside the frame'),
});
