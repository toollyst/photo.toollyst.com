import { convolve, readKernel } from '../../filters/displace';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { custom } from './spec';

export const renderCustom: LayerRenderer<typeof custom.props> = (
  input,
  props,
) => {
  const kernel = readKernel(props.kernel);
  if (!kernel) return input;
  return withPixels(input, (data, width, height) => {
    data.set(
      convolve(
        { data: Uint8ClampedArray.from(data), width, height },
        kernel,
        props.scale,
        props.offset,
      ),
    );
  });
};
