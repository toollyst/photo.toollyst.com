import { defineTool, FULL_RECT, type Rect } from '@photo/engine';
import { PipetteIcon } from 'lucide-react';

const isWhole = (area: Rect) =>
  area.x <= FULL_RECT.x &&
  area.y <= FULL_RECT.y &&
  area.width >= FULL_RECT.width &&
  area.height >= FULL_RECT.height;

export const whiteBalance = defineTool({
  id: 'white-balance',
  slug: 'white-balance',
  name: 'White Balance',
  description:
    'Take a color cast off a photo: put the frame on something that should be white or grey, like a white background, and it turns neutral.',
  category: 'adjust',
  icon: PipetteIcon,
  keywords: [
    'white balance',
    'color cast',
    'fix color',
    'yellow tint',
    'blue tint',
    'pink tint',
    'neutral',
    'eyedropper',
    'gray point',
    'white background',
    'color correction',
  ],
  layers: [{ id: 'balance', kind: 'balance' }],
  fields: {
    area: { bind: 'balance.area' },
    strength: { bind: 'balance.opacity', label: 'Strength' },
  },
  knobs: { area: {}, strength: {} },
  summarize: (values, t) => {
    const whole = isWhole(values.area as Rect);
    if (values.strength === 100) {
      return whole ? t('Whole photo') : t('From the frame');
    }
    const vars = { strength: values.strength as number };
    return whole
      ? t('Whole photo · {strength}%', vars)
      : t('From the frame · {strength}%', vars);
  },
});
