import {
  defringe,
  guidedUpright,
  lensCorrect,
  measureLines,
  type Upright,
} from '../../filters/lens';
import { fromPlanes, toPlanes } from '../../filters/planes';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import { guideLines, type lensCorrection } from './spec';

export const renderLensCorrection: LayerRenderer<
  typeof lensCorrection.props
> = (input, props) =>
  withPixels(input, (data, width, height) => {
    const upright = props.upright as Upright;
    const measured =
      upright === 'off'
        ? null
        : upright === 'guided'
          ? guidedUpright(
              guideLines(props.guides),
              width,
              height,
              props.distortion,
            )
          : measureLines(data, width, height);
    // In light, so a corner lightened is lightened as the lens darkened it.
    const planes = lensCorrect(
      toPlanes(data, width, height, true),
      { ...props, upright },
      measured,
    );
    fromPlanes(planes, data, true);
    defringe(data, width, height, props.purple, props.green);
  });
