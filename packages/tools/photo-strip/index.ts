import { defineTool, prop } from '@photo/engine';
import { RectangleVerticalIcon } from 'lucide-react';

const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
};

export const photoStrip = defineTool({
  id: 'photo-strip',
  slug: 'photo-strip',
  name: 'Photo Booth Strip',
  description:
    'Make a photo booth strip from three or four photos, with a colored frame and a caption at the bottom.',
  category: 'combine',
  icon: RectangleVerticalIcon,
  keywords: [
    'photo booth',
    'photo strip',
    '4 cut',
    'four cut',
    'life four cuts',
    'photobooth frame',
  ],
  layers: [
    {
      id: 'strip',
      kind: 'collage',
      props: {
        layout: 'strip-4',
        cell: '4:3',
        width: 1200,
        gap: 3,
        padding: 6,
        background: '#111111',
      },
    },
    {
      id: 'frame',
      kind: 'border',
      props: { size: 0, bottom: 22, color: '#111111' },
    },
    {
      id: 'caption',
      kind: 'text',
      props: {
        text: today(),
        font: 'mono',
        weight: 700,
        size: 5,
        color: '#ffffff',
        position: 'bottom',
        margin: 7,
      },
    },
  ],
  fields: {
    layout: {
      bind: 'strip.layout',
      options: [
        { value: 'strip-4', label: '4 photos' },
        { value: 'strip-3', label: '3 photos' },
        { value: 'double-strip', label: '2 strips of 4' },
      ],
    },
    photos: { bind: 'strip.photos', label: 'Photos' },
    cell: {
      bind: 'strip.cell',
      label: 'Photo shape',
      options: [
        { value: '4:3', label: '4:3' },
        { value: '1:1', label: '1:1' },
        { value: '3:4', label: '3:4' },
      ],
    },
    color: {
      prop: prop.color({ label: 'Frame color', default: '#111111' }),
      apply: (value, set) => {
        set('strip.background', value);
        set('frame.color', value);
      },
    },
    caption: {
      bind: 'caption.text',
      label: 'Caption',
      hint: 'Written below the photos. Clear it for none.',
    },
    captionColor: { bind: 'caption.color', label: 'Caption color' },
  },
  summarize: (values) =>
    values.layout === 'strip-3'
      ? 'Strip of 3'
      : values.layout === 'double-strip'
        ? '2 strips of 4'
        : 'Strip of 4',
});
