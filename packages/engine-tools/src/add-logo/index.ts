import { defineTool } from '@photo/engine';
import { StickerIcon } from 'lucide-react';

export const addLogo = defineTool({
  id: 'add-logo',
  slug: 'add-logo',
  name: 'Add Logo to Photo',
  description:
    'Put your logo, a sticker or another picture on a photo, then drag it into place, resize it and turn it.',
  category: 'combine',
  icon: StickerIcon,
  keywords: [
    'logo',
    'add logo',
    'overlay image',
    'sticker',
    'brand',
    'watermark logo',
    'picture on picture',
  ],
  layers: [
    {
      id: 'logo',
      kind: 'image',
      // Bottom right, where a logo usually goes.
      props: {
        placement: { x: 0.72, y: 0.74, width: 0.22, height: 0.2, rotation: 0 },
      },
    },
  ],
  fields: {
    logo: { bind: 'logo.photos', label: 'Logo' },
    placement: { bind: 'logo.placement', label: 'Position' },
    opacity: { bind: 'logo.opacity' },
  },
  summarize: (values, t) =>
    (values.logo as string[]).length
      ? t('Logo · {opacity}%', { opacity: values.opacity as number })
      : t('Open a logo too'),
});
