import { createCanvas, fillBackground } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { anchorShare } from '../options';
import type { canvas } from './spec';

/**
 * A canvas of the size asked (scaled with a preview) with the picture at
 * its anchor, unscaled: cut where the canvas is smaller, with new space
 * around it where larger.
 */
export const renderCanvas: LayerRenderer<typeof canvas.props> = (
  input,
  props,
  { scale },
) => {
  const width = Math.max(1, Math.round(props.width * scale));
  const height = Math.max(1, Math.round(props.height * scale));
  if (width === input.width && height === input.height) return input;
  const share = anchorShare(props.anchor);
  const [output, context] = createCanvas(width, height);
  fillBackground(context, props.color);
  context.drawImage(
    input,
    Math.round((width - input.width) * share.x),
    Math.round((height - input.height) * share.y),
  );
  return output;
};
