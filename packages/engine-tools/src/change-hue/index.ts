import { defineTool } from '@photo/engine';
import { RainbowIcon } from 'lucide-react';

export const changeHue = defineTool({
  id: 'change-hue',
  slug: 'change-hue',
  name: 'Change Hue',
  description:
    'Turn every color in a photo around the color wheel, and make them richer or more muted.',
  category: 'adjust',
  icon: RainbowIcon,
  keywords: ['hue', 'change color', 'recolor', 'color shift', 'hue rotate'],
  layers: [{ id: 'hue', kind: 'hue', props: { mode: 'shift', shift: 60 } }],
  fields: {
    shift: { bind: 'hue.shift' },
    saturation: { bind: 'hue.saturation' },
    lightness: { bind: 'hue.lightness' },
  },
  summarize: (values, t) =>
    t('Hue {shift}°', {
      shift: `${Number(values.shift) > 0 ? '+' : ''}${values.shift}`,
    }),
});
