import { matchFocus as match } from '../../filters/composite';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { matchFocus } from './spec';

/** Off a layer there is no background to match: the input as it is. */
export const renderMatchFocus: LayerRenderer<typeof matchFocus.props> = (
  input,
  props,
  { under },
) => {
  if (!under || props.amount <= 0) return input;
  return withPixels(input, (data, width, height) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(under, 0, 0, width, height);
    const background = context.getImageData(0, 0, width, height).data;
    match(data, background, width, height, props.amount / 100);
  });
};
