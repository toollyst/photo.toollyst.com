import { definePanel, msg } from '@photo/editor';
import { ImageIcon } from 'lucide-react';
import { PhotoCanvas } from './ui/photo-canvas';

/** The open photo in Pro, with its handles and canvas tools. */
export const canvasPanel = definePanel({
  id: 'canvas',
  title: msg('Canvas'),
  icon: ImageIcon,
  mobileTab: true,
  places: { stage: PhotoCanvas },
  shortcuts: {
    title: msg('Canvas tools (Pro)'),
    keys: [
      ['V', msg('Move and select')],
      ['T', msg('Text: click to place')],
      ['B / E', msg('Brush / eraser')],
      ['P', msg('Pen: click for corners, drag for curves, Enter to end')],
      ['U', msg('Rectangle, ellipse, line')],
      ['Esc', msg('Back to Move')],
      ['⌘R', msg('Rulers')],
    ],
  },
});
