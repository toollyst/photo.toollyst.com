import { highPass as highPassPixels } from '../../filters/stylize';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { highPass } from './spec';

export const renderHighPass: LayerRenderer<typeof highPass.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data, width, height) =>
    data.set(
      highPassPixels(
        { data: Uint8ClampedArray.from(data), width, height },
        props.radius * scale,
      ),
    ),
  );
