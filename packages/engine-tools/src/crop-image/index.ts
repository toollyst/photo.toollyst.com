import { defineTool } from '@photo/engine';
import { CropIcon } from 'lucide-react';

export const cropImage = defineTool({
  id: 'crop-image',
  slug: 'crop-image',
  name: 'Crop Image',
  description:
    'Cut a photo down to the part you want. Drag the frame on the photo, or pick a ratio such as 1:1 or 16:9.',
  category: 'edit',
  icon: CropIcon,
  keywords: ['trim', 'cut', 'aspect ratio', 'square', '16:9', '4:5'],
  layers: [{ id: 'crop', kind: 'crop' }],
  fields: {
    aspect: { bind: 'crop.aspect' },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame or its handles on the photo.',
    },
  },
  summarize: (values, t) =>
    values.aspect === 'free'
      ? t('Free crop')
      : t('{aspect} crop', { aspect: values.aspect as string }),
});
