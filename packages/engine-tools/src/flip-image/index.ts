import { defineTool } from '@photo/engine';
import { FlipHorizontalIcon } from 'lucide-react';

export const flipImage = defineTool({
  id: 'flip-image',
  slug: 'flip-image',
  name: 'Flip Image',
  description:
    'Mirror a photo left to right, or flip it upside down, such as to fix a mirrored selfie.',
  category: 'edit',
  icon: FlipHorizontalIcon,
  keywords: [
    'mirror image',
    'flip horizontally',
    'flip vertically',
    'mirrored selfie',
  ],
  listed: false,
  layers: [{ id: 'turn', kind: 'transform', props: { flipH: true } }],
  fields: {
    flipH: { bind: 'turn.flipH' },
    flipV: { bind: 'turn.flipV' },
  },
  summarize: (values) =>
    [values.flipH && 'Mirrored', values.flipV && 'Upside down']
      .filter(Boolean)
      .join(' · ') || 'No change',
});
