import { defineTool } from '@photo/engine';
import { RotateCwIcon } from 'lucide-react';

export const rotateFlip = defineTool({
  id: 'rotate-flip',
  slug: 'rotate-flip',
  name: 'Rotate & Flip',
  description:
    'Turn a photo the right way up, mirror it, or straighten a tilted horizon.',
  category: 'edit',
  icon: RotateCwIcon,
  keywords: [
    'rotate',
    'flip',
    'mirror',
    'straighten',
    'horizon',
    'upside down',
  ],
  layers: [{ id: 'turn', kind: 'transform' }],
  fields: {
    rotate: { bind: 'turn.rotate' },
    flipH: { bind: 'turn.flipH' },
    flipV: { bind: 'turn.flipV' },
    angle: { bind: 'turn.angle' },
    edges: { bind: 'turn.edges' },
    background: { bind: 'turn.background' },
  },
  knobs: { rotate: {}, flipH: {}, flipV: {}, angle: {} },
  summarize: (values, t) => {
    const parts = [];
    if (values.rotate) parts.push(`${values.rotate}°`);
    if (values.flipH) parts.push(t('flipped'));
    if (values.flipV) parts.push(t('upside down'));
    if (values.angle) {
      parts.push(t('straightened {angle}°', { angle: values.angle as number }));
    }
    return parts.join(' · ') || t('No change');
  },
});
