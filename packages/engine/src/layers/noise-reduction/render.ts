import { reduceNoise, removeJpegArtifacts } from '../../filters/detail';
import { withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { noiseReduction } from './spec';

export const renderNoiseReduction: LayerRenderer<
  typeof noiseReduction.props
> = (input, props) =>
  props.luminance <= 0 && props.color <= 0 && !props.jpeg
    ? input
    : withPixels(input, (data, width, height) => {
        // The blocks first, on the pixels as they came; a preview smaller
        // than the picture has no 8-pixel grid left to find, so it is kept.
        if (props.jpeg) removeJpegArtifacts(data, width, height);
        reduceNoise(data, width, height, props);
      });
