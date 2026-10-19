import { reduceNoise } from '../../filters/detail';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { noiseReduction } from './spec';

export const renderNoiseReduction: LayerRenderer<
  typeof noiseReduction.props
> = (input, props) =>
  props.luminance <= 0 && props.color <= 0
    ? input
    : withPixels(input, (data, width, height) =>
        reduceNoise(data, width, height, props),
      );
