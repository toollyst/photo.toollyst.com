import { type TrimBy, trimBox } from '../../core/pixels/trim';
import { createCanvas } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { trim } from './spec';

export const renderTrim: LayerRenderer<typeof trim.props> = (input, props) => {
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const box = trimBox(
    context.getImageData(0, 0, width, height).data,
    width,
    height,
    props.by as TrimBy,
    props,
  );
  if (!box) return input;
  const [cut, cutContext] = createCanvas(box.width, box.height);
  cutContext.drawImage(canvas, -box.x, -box.y);
  return cut;
};
