import { distort as distortPlanes } from '../../filters/distort';
import { fromPlanes, toPlanes } from '../../filters/planes';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { distort } from './spec';

export const renderDistort: LayerRenderer<typeof distort.props> = (
  input,
  props,
) =>
  withPixels(input, (data, width, height) =>
    fromPlanes(
      distortPlanes(toPlanes(data, width, height), {
        method: props.method as never,
        amount: props.amount,
        angle: props.angle,
        waves: props.waves,
        height: props.height,
        centerX: props.centerX,
        centerY: props.centerY,
      }),
      data,
    ),
  );
