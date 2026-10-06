import { defineTool } from '@photo/engine';
import { ScanLineIcon } from 'lucide-react';

export const tiltShift = defineTool({
  id: 'tilt-shift',
  slug: 'tilt-shift',
  name: 'Tilt-Shift Effect',
  description:
    'Make a scene look like a tiny model: keep a band in focus, blur above and below it and boost the color.',
  category: 'effects',
  icon: ScanLineIcon,
  keywords: ['miniature', 'tilt shift', 'toy', 'focus band', 'diorama'],
  layers: [
    {
      id: 'focus',
      kind: 'blur',
      props: {
        radius: 1.2,
        scope: 'outside',
        area: { x: 0, y: 0.4, width: 1, height: 0.22 },
        feather: 10,
      },
    },
    { id: 'pop', kind: 'adjust', props: { saturation: 30, contrast: 12 } },
  ],
  fields: {
    area: {
      bind: 'focus.area',
      label: 'Sharp band',
      hint: 'Drag the band over what should stay sharp.',
    },
    radius: { bind: 'focus.radius', label: 'Blur' },
    feather: { bind: 'focus.feather', label: 'Blur fade' },
    saturation: { bind: 'pop.saturation', label: 'Color boost' },
  },
  knobs: { area: {}, radius: {} },
  summarize: (values, t) =>
    t('Blur {radius}% · color +{saturation}', {
      radius: values.radius as number,
      saturation: values.saturation as number,
    }),
});
