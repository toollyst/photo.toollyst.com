import { PHOTO_FILTERS, photoFilterGains } from '../../adjust/channels';
import { diagonal } from '../../core/color/color-space';
import { LINEAR_MATRIX, matrixValues } from '../../render/gpu/color';
import { runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { photoFilter } from './spec';

/*
 * Worker only. Photo Filter on the GPU (`adjust/channels.ts`): the lens
 * passes a share of each channel of the light, a diagonal matrix in
 * linear light.
 */

export const gpuPhotoFilter: GpuRenderer<typeof photoFilter.props> = (
  input,
  props,
  { device },
) => {
  const color =
    PHOTO_FILTERS[props.filter as keyof typeof PHOTO_FILTERS] ?? props.color;
  const gains = photoFilterGains(
    color,
    props.density,
    props.preserveLuminosity,
  );
  if (!gains) return input;
  return runPixelPass(
    device,
    LINEAR_MATRIX,
    input,
    matrixValues(diagonal(gains)),
  );
};
