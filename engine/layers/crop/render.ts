import { fitAspect, parseAspect, pixelRect } from '../../core/geometry';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { crop } from './spec';

export const renderCrop: LayerRenderer<typeof crop.props> = (input, props) => {
  const r = pixelRect(
    fitAspect(props.area, parseAspect(props.aspect), input),
    input,
  );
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
