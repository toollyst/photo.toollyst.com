import { defineTool } from '@photo/engine';
import { StampIcon } from 'lucide-react';

export const watermark = defineTool({
  id: 'watermark',
  slug: 'watermark',
  name: 'Watermark Photo',
  description:
    'Protect a photo with your name or site as a see-through watermark, once in a corner or tiled across the whole image.',
  category: 'text',
  icon: StampIcon,
  keywords: [
    'watermark',
    'copyright',
    'protect photo',
    'logo text',
    'signature',
  ],
  layers: [
    {
      id: 'mark',
      kind: 'text',
      props: {
        text: '© Your name',
        size: 5,
        weight: 700,
        repeat: true,
        opacity: 35,
        shadow: true,
      },
    },
  ],
  fields: {
    text: { bind: 'mark.text', label: 'Watermark text' },
    repeat: { bind: 'mark.repeat' },
    opacity: { bind: 'mark.opacity' },
    size: { bind: 'mark.size' },
    color: { bind: 'mark.color' },
    angle: { bind: 'mark.angle' },
    gap: { bind: 'mark.gap' },
    position: { bind: 'mark.position' },
    placement: { bind: 'mark.placement' },
    font: { bind: 'mark.font' },
  },
  knobs: { text: {}, repeat: {}, opacity: {}, position: {}, placement: {} },
  summarize: (values, t) =>
    `${values.repeat ? t('Tiled') : values.position === 'free' ? t('Placed') : t('Corner')} · ${values.opacity}% · ${String(values.text)}`,
});
