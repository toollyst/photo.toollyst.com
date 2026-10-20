import { matchGrain as match } from '../../filters/composite';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { matchGrain } from './spec';

/** Off a layer there is no background to match: the input as it is. */
export const renderMatchGrain: LayerRenderer<typeof matchGrain.props> = (
  input,
  props,
  { under },
) => {
  if (!under || props.amount <= 0) return input;
  return withPixels(input, (data, width, height) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(under, 0, 0, width, height);
    const background = context.getImageData(0, 0, width, height).data;
    match(data, background, width, height, {
      amount: props.amount / 100,
      seed: props.seed,
    });
  });
};
