import { defineTool, prop } from '@photo/engine';
import { BlendIcon } from 'lucide-react';

const PALETTES = [
  {
    value: 'sunset',
    label: 'Sunset',
    shadows: '#1b1446',
    highlights: '#ffb86b',
  },
  { value: 'ocean', label: 'Ocean', shadows: '#0b2545', highlights: '#8de4ff' },
  { value: 'rose', label: 'Rose', shadows: '#3d0c2e', highlights: '#ff9ec7' },
  {
    value: 'forest',
    label: 'Forest',
    shadows: '#0f2a1d',
    highlights: '#c8f7a1',
  },
  { value: 'pop', label: 'Pop', shadows: '#2d1b69', highlights: '#1ed760' },
  { value: 'red', label: 'Red', shadows: '#2b0000', highlights: '#ff4d4d' },
] as const;

const custom = (values: Record<string, unknown>) => values.palette === 'custom';

export const duotoneEffect = defineTool({
  id: 'duotone-effect',
  slug: 'duotone-effect',
  name: 'Duotone Effect',
  description:
    'Turn a photo into two colors, one for the shadows and one for the highlights, for a bold poster look.',
  category: 'effects',
  icon: BlendIcon,
  keywords: ['duotone', 'two tone', 'gradient map', 'poster', 'color overlay'],
  layers: [{ id: 'tone', kind: 'duotone' }],
  fields: {
    palette: {
      prop: prop.select({
        label: 'Colors',
        default: 'sunset',
        options: [
          ...PALETTES.map(({ value, label }) => ({ value, label })),
          { value: 'custom', label: 'Custom' },
        ],
      }),
      apply: (value, set) => {
        const palette = PALETTES.find((p) => p.value === value);
        if (!palette) return;
        set('tone.shadows', palette.shadows);
        set('tone.highlights', palette.highlights);
      },
    },
    shadows: { bind: 'tone.shadows', visible: custom },
    highlights: { bind: 'tone.highlights', visible: custom },
    contrast: { bind: 'tone.contrast' },
  },
  knobs: { palette: {}, shadows: {}, highlights: {} },
  summarize: (values, t) => {
    const palette = PALETTES.find((p) => p.value === values.palette);
    return palette ? t(palette.label) : t('Custom duotone');
  },
});
