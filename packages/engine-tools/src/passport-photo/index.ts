import { defineTool, prop } from '@photo/engine';
import { IdCardIcon } from 'lucide-react';

import { ID_PHOTO_SPECS, idPhotoSpec } from './specs';

export const passportPhoto = defineTool({
  id: 'passport-photo',
  slug: 'passport-photo',
  name: 'Passport Photo',
  description:
    'Crop a photo to the exact passport, visa or ID photo size, ready to upload or print at 300 dpi.',
  category: 'edit',
  icon: IdCardIcon,
  keywords: ['passport', 'visa', 'id photo', '2x2', '35x45', 'photo size'],
  layers: [
    { id: 'crop', kind: 'crop' },
    { id: 'size', kind: 'resize', props: { mode: 'exact', fill: 'cover' } },
    {
      id: 'out',
      kind: 'encode',
      props: { format: 'image/jpeg', quality: 95 },
    },
  ],
  fields: {
    document: {
      prop: prop.select({
        label: 'Photo size',
        default: ID_PHOTO_SPECS[0].id,
        options: ID_PHOTO_SPECS.map((spec) => ({
          value: spec.id,
          label: spec.label,
        })),
      }),
      apply: (value, set) => {
        const { pixels } = idPhotoSpec(value);
        set('crop.aspect', `${pixels.width}:${pixels.height}`);
        set('size.width', pixels.width);
        set('size.height', pixels.height);
      },
    },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame so the head sits in the middle, with a little space above it.',
    },
    maxKB: {
      prop: prop.number({
        label: 'File size limit',
        hint: 'For an online form. The JPEG is saved at the best quality under this size, at the same pixels. 0 for no limit.',
        default: 0,
        min: 0,
        max: 5000,
        unit: 'KB',
      }),
      // The pixels stay the document's: only the quality comes down.
      apply: (value, set) => {
        if (!(Number(value) > 0)) return;
        set('out.mode', 'size');
        set('out.targetKB', Number(value));
        set('out.shrink', false);
      },
    },
  },
  summarize: (values, t) => {
    const { label, pixels } = idPhotoSpec(values.document);
    const size = `${t(label).split(' · ')[0]} · ${pixels.width}×${pixels.height}`;
    return Number(values.maxKB) > 0
      ? `${size} · ${t('Under {size} KB', { size: Number(values.maxKB) })}`
      : size;
  },
});
