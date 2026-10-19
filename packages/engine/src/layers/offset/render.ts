import { type EdgeMode, offsetPixels } from '../../filters/displace';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { offset } from './spec';

export const renderOffset: LayerRenderer<typeof offset.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) => {
    data.set(
      offsetPixels(
        { data: Uint8ClampedArray.from(data), width, height },
        Math.round((props.horizontal / 100) * width),
        Math.round((props.vertical / 100) * height),
        props.edges as EdgeMode,
      ),
    );
  });
