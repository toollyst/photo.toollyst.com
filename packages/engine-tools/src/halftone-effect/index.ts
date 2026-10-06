import { defineTool } from '@photo/engine';
import { CircleDotDashedIcon } from 'lucide-react';

export const halftoneEffect = defineTool({
  id: 'halftone-effect',
  slug: 'halftone-effect',
  name: 'Halftone Effect',
  description:
    'Turn a photo into printed dots like a newspaper or pop-art poster, with your own ink and paper colors.',
  category: 'effects',
  icon: CircleDotDashedIcon,
  keywords: [
    'halftone',
    'dots',
    'pop art',
    'comic',
    'newspaper print',
    'screen print',
  ],
  layers: [{ id: 'dots', kind: 'halftone' }],
  fields: {
    size: { bind: 'dots.size' },
    angle: { bind: 'dots.angle' },
    ink: { bind: 'dots.ink' },
    paper: { bind: 'dots.paper' },
    contrast: { bind: 'dots.contrast' },
  },
  knobs: { size: {}, ink: {}, paper: {} },
  summarize: (values, t) =>
    t('Dots {size}% at {angle}°', {
      size: values.size as number,
      angle: values.angle as number,
    }),
});
