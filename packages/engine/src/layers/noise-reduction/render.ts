import {
  noiseReach,
  reduceNoise,
  removeJpegArtifacts,
} from '../../filters/detail';
import { AT_ONCE, inBands } from '../../render/bands';
import { toBitmap, withPixels } from '../../render/canvas';
import type { LayerRenderer } from '../define';
import type { noiseReduction } from './spec';

export const renderNoiseReduction: LayerRenderer<
  typeof noiseReduction.props
> = async (input, props, { part, check }) => {
  const grainy = props.luminance > 0 || props.color > 0;
  if (!grainy && !props.jpeg) return input;
  const large = input.width * input.height > AT_ONCE;
  // How far it smooths goes by the size of the whole picture, not of a part.
  const whole = part?.whole ?? input;
  const reduce = (from: ImageBitmap) =>
    inBands(
      from,
      noiseReach(props, whole),
      (data, width, height) => reduceNoise(data, width, height, props, whole),
      check,
    );
  if (large && !props.jpeg) return reduce(input);
  const canvas = withPixels(input, (data, width, height) => {
    // The blocks first, on the pixels as they came; a preview smaller
    // than the picture has no 8-pixel grid left to find, so it is kept.
    if (props.jpeg) removeJpegArtifacts(data, width, height);
    if (!large) reduceNoise(data, width, height, props, whole);
  });
  if (!large || !grainy) return canvas;
  const clean = toBitmap(canvas);
  try {
    return await reduce(clean);
  } finally {
    clean.close();
  }
};
