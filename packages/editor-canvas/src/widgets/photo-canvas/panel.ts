import { definePanel } from '@photo/editor';
import { ImageIcon } from 'lucide-react';
import { PhotoCanvas } from './ui/photo-canvas';

/** The open photo in Pro, with its handles and canvas tools. */
export const canvasPanel = definePanel({
  id: 'canvas',
  title: 'Canvas',
  icon: ImageIcon,
  mobileTab: true,
  places: { stage: PhotoCanvas },
  shortcuts: {
    title: 'Canvas tools (Pro)',
    keys: [
      ['V', 'Move and select'],
      ['T', 'Text: click to place'],
      ['B / E', 'Brush / eraser'],
      ['P', 'Pen: click for corners, drag for curves, Enter to end'],
      ['U', 'Rectangle, ellipse, line'],
      ['Esc', 'Back to Move'],
      ['⌘R', 'Rulers'],
    ],
  },
});
