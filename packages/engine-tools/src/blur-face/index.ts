import { defineTool } from '@photo/engine';
import { ScanFaceIcon } from 'lucide-react';

/** A search page for Blur Image, set up to hide one face or plate. */
export const blurFace = defineTool({
  id: 'blur-face',
  slug: 'blur-face',
  name: 'Blur Face',
  description:
    'Hide a face, a license plate or a name in a photo by blurring just that spot.',
  category: 'effects',
  icon: ScanFaceIcon,
  keywords: ['censor', 'hide face', 'anonymize', 'license plate', 'privacy'],
  listed: false,
  layers: [
    {
      id: 'blur',
      kind: 'blur',
      props: { radius: 4, scope: 'inside', shape: 'ellipse', feather: 3 },
    },
  ],
  fields: {
    area: {
      bind: 'blur.area',
      hint: 'Drag the frame over the face or plate.',
    },
    radius: { bind: 'blur.radius' },
    shape: { bind: 'blur.shape' },
    feather: { bind: 'blur.feather' },
  },
  knobs: { area: {}, radius: {} },
  summarize: (values, t) =>
    t('Blur {radius}% inside the frame', { radius: values.radius as number }),
});
