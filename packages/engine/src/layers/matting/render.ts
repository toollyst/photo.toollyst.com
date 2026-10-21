import { matting as mattingPixels } from '../../filters/matting';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { matting } from './spec';

/* Worker only. Defringe's width is in the picture's pixels: scaled for a preview. */
export const renderMatting: LayerRenderer<typeof matting.props> = (
  input,
  props,
  context,
) =>
  withPixels(input, (data, width, height) =>
    mattingPixels(
      data,
      width,
      height,
      props.method,
      props.width * context.scale,
    ),
  );
