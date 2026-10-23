import { IDENTITY } from '../../core/color-space';
import { FULL_RECT, pixelRect } from '../../core/geometry';
import { areaColor, whiteBalanceMatrix } from '../../core/white-balance';
import { LINEAR_MATRIX, matrixValues } from '../../render/gpu/color';
import { runPixelPass } from '../../render/gpu/pass';
import { levelsOf } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { balance } from './spec';

/*
 * Worker only. White balance on the GPU (`core/white-balance.ts`): the
 * neutral area read off the GPU in 8 bits, as the 8-bit engine reads it,
 * for its white; then the whole picture through the adapting matrix in
 * linear light, nothing clipped.
 */

export const gpuBalance: GpuRenderer<typeof balance.props> = async (
  input,
  props,
  { device },
) => {
  const box = pixelRect(props.area, input);
  const data = await levelsOf(device, input, box);
  const white = areaColor({ ...box, data }, FULL_RECT);
  const matrix = white ? whiteBalanceMatrix(white) : IDENTITY;
  if (matrix === IDENTITY) return input;
  return runPixelPass(device, LINEAR_MATRIX, input, matrixValues(matrix));
};
