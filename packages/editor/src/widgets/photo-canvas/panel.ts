import { ImageIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { PhotoCanvas } from './ui/photo-canvas';

/** The open photo in Pro, with its handles and canvas tools. */
export const canvasPanel = definePanel({
  id: 'canvas',
  title: 'Canvas',
  icon: ImageIcon,
  mobileTab: true,
  places: { stage: PhotoCanvas },
});
