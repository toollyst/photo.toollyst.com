// Worker only.
import { withPixels } from '../../render/canvas';
import { type MaskValues, maskOf } from '../../render/mask/mask';
import { decontaminate as clean } from '../../selection/decontaminate';
import type { LayerRenderer } from '../define';
import type { decontaminate } from './spec';

/** With no mask there is no edge: the input as it is. */
export const renderDecontaminate: LayerRenderer<
  typeof decontaminate.props
> = async (input, props, context) => {
  if (props.amount <= 0) return input;
  const mask = await maskOf(
    props as unknown as MaskValues,
    input,
    context.status,
    { clip: context.layer, asset: context.asset },
    context.asker,
  );
  if (!mask) return input;
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('Canvas is not available.');
  const { width, height } = input;
  const { data } = maskContext.getImageData(0, 0, width, height);
  const alpha = new Uint8ClampedArray(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = data[p * 4 + 3];
  return withPixels(input, (rgba) =>
    clean(rgba, alpha, width, height, props.amount),
  );
};
