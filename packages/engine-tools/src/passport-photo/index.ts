import { defineTool, prop } from '@photo/engine';
import { IdCardIcon } from 'lucide-react';

/** Common photo sizes, in pixels at 300 dpi, the resolution photo labs print at. */
const SIZES = [
  {
    id: '35x45',
    label: '35 × 45 mm · UK, EU, Australia, Korea',
    width: 413,
    height: 531,
  },
  { id: '2x2in', label: '2 × 2 in · US, India', width: 600, height: 600 },
  { id: '33x48', label: '33 × 48 mm · China', width: 390, height: 567 },
  { id: '50x70', label: '50 × 70 mm · Canada', width: 591, height: 827 },
  { id: '30x40', label: '3 × 4 cm · Résumé, ID card', width: 354, height: 472 },
] as const;

const sizeOf = (id: unknown) =>
  SIZES.find((size) => size.id === id) ?? SIZES[0];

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
        default: SIZES[0].id,
        options: SIZES.map((size) => ({ value: size.id, label: size.label })),
      }),
      apply: (value, set) => {
        const size = sizeOf(value);
        set('crop.aspect', `${size.width}:${size.height}`);
        set('size.width', size.width);
        set('size.height', size.height);
      },
    },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame so the head sits in the middle, with a little space above it.',
    },
  },
  summarize: (values, t) => {
    const size = sizeOf(values.document);
    return `${t(size.label).split(' · ')[0]} · ${size.width}×${size.height}`;
  },
});
