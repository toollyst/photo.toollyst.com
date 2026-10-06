import { defineTool, type Lut } from '@photo/engine';
import { FileSlidersIcon } from 'lucide-react';

import { fitName } from '../labels';

export const applyLut = defineTool({
  id: 'apply-lut',
  slug: 'apply-lut',
  name: 'Apply LUT',
  description:
    'Load a .cube LUT file and give the photo its color grade, then dial the strength down to taste.',
  category: 'adjust',
  icon: FileSlidersIcon,
  keywords: [
    'lut',
    '.cube',
    'cube file',
    'color grading',
    'color lookup table',
    'preset',
    'film look',
  ],
  layers: [{ id: 'lut', kind: 'lut' }],
  fields: {
    lut: { bind: 'lut.lut' },
    strength: { bind: 'lut.opacity', label: 'Strength' },
  },
  summarize: (values, t) => {
    const { name, data } = values.lut as Lut;
    if (!data) return t('No LUT yet');
    if (values.strength === 100) return fitName(name, 'LUT');
    const strength = ` · ${values.strength}%`;
    return fitName(name, 'LUT', strength.length) + strength;
  },
});
