import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { type crop, cropRect } from './spec';

export const renderCrop: LayerRenderer<typeof crop.props> = (input, props) => {
  const r = cropRect(input, props);
  const [canvas, context] = createCanvas(r.width, r.height);
  context.drawImage(
    input,
    r.x,
    r.y,
    r.width,
    r.height,
    0,
    0,
    r.width,
    r.height,
  );
  return canvas;
};
