import { definePanel, msg } from '@photo/editor';
import { ImageIcon } from 'lucide-react';

import { ViewCommands } from '../../features/canvas-tools';
import { PhotoCanvas } from './ui/photo-canvas';

/** The open photo in Pro, with its handles and canvas tools. */
export const canvasPanel = definePanel({
  id: 'canvas',
  title: msg('Canvas'),
  icon: ImageIcon,
  mobileTab: true,
  places: { stage: PhotoCanvas },
  commands: ViewCommands,
  shortcuts: {
    title: msg('Canvas tools (Pro)'),
    keys: [
      ['V', msg('Move and select')],
      ['T', msg('Text: click to place')],
      ['B / E', msg('Brush / eraser')],
      ['P', msg('Pen: click for corners, drag for curves, Enter to end')],
      ['U', msg('Rectangle, ellipse, line')],
      ['H / Space', msg('Hand: drag to move around')],
      ['Z', msg('Zoom: click to zoom in, ⌥-click out')],
      ['Esc', msg('Back to Move')],
      ['⌘+ / ⌘−', msg('Zoom in / out')],
      ['⌘0 / ⌘1', msg('Fit on screen / 100%')],
      ['⌘ scroll', msg('Zoom at the pointer (or pinch)')],
      ['Scroll', msg('Move around a zoomed photo')],
      ['Drag', msg('On empty canvas: pick what the box touches')],
      ['⌘R', msg('Rulers')],
    ],
  },
});
