import { lightWrap as wrap } from '../../filters/composite';
import { createCanvas, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { lightWrap } from './spec';

/** Off a layer there is no background to spill: the input as it is. */
export const renderLightWrap: LayerRenderer<typeof lightWrap.props> = (
  input,
  props,
  { under },
) => {
  if (!under || props.amount <= 0) return input;
  const short = Math.min(input.width, input.height);
  return withPixels(input, (data, width, height) => {
    const [, context] = createCanvas(width, height);
    context.drawImage(under, 0, 0, width, height);
    const background = context.getImageData(0, 0, width, height).data;
    wrap(data, background, width, height, {
      reach: (props.width / 100) * short,
      soften: (props.softness / 100) * short,
      amount: props.amount / 100,
      mode: props.mode === 'normal' ? 'normal' : 'screen',
    });
  });
};
