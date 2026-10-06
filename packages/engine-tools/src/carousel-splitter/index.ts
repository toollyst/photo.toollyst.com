import { defineTool, prop } from '@photo/engine';
import { GalleryHorizontalIcon } from 'lucide-react';

const SHAPES = {
  '1:1': [1, 1],
  '4:5': [4, 5],
  '3:4': [3, 4],
} as const;

export const carouselSplitter = defineTool({
  id: 'carousel-splitter',
  slug: 'carousel-splitter',
  name: 'Carousel Splitter',
  description:
    'Cut a wide photo or panorama into equal slides for a seamless Instagram carousel that scrolls as one picture.',
  category: 'combine',
  icon: GalleryHorizontalIcon,
  keywords: [
    'seamless carousel',
    'panorama split',
    'instagram carousel',
    'swipe',
    'split panorama',
  ],
  layers: [
    { id: 'crop', kind: 'crop' },
    { id: 'cut', kind: 'split', props: { columns: 3, rows: 1 } },
  ],
  fields: {
    slides: {
      prop: prop.number({
        label: 'Slides',
        default: 3,
        min: 2,
        max: 10,
        slider: true,
      }),
      apply: (value, set, values) => {
        const [w, h] =
          SHAPES[values.shape as keyof typeof SHAPES] ?? SHAPES['4:5'];
        const slides = Math.round(Number(value));
        set('crop.aspect', `${slides * w}:${h}`);
        set('cut.columns', slides);
        set('cut.rows', 1);
      },
    },
    shape: {
      prop: prop.select({
        label: 'Slide shape',
        hint: '4:5 fills the most of the feed. 1:1 is a classic square.',
        default: '4:5',
        options: [
          { value: '4:5', label: '4:5' },
          { value: '1:1', label: '1:1' },
          { value: '3:4', label: '3:4' },
        ],
      }),
      // Read by `slides`, which sets the crop for both.
      apply: () => undefined,
    },
    area: {
      bind: 'crop.area',
      hint: 'Drag the frame to choose the part of the panorama to use.',
    },
  },
  summarize: (values, t) =>
    t('{slides} slides · {shape}', {
      slides: values.slides as number,
      shape: values.shape as string,
    }),
});
