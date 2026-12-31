import { IDENTITY } from '../../core/color/color-space';
import {
  BLOWN,
  lightestFrom,
  meanOfCounts,
  whiteBalanceMatrix,
} from '../../core/color/white-balance';
import { FULL_RECT, overlapRect, pixelRect } from '../../core/place/geometry';
import { LINEAR_MATRIX, matrixValues } from '../../render/gpu/color';
import { type CountPass, runCountPass } from '../../render/gpu/math/count';
import { runPixelPass } from '../../render/gpu/pass';
import type { GpuRenderer } from '../../render/gpu/renderer';
import type { balance } from './spec';

/*
 * Worker only. White balance on the GPU (`core/color/white-balance.ts`): the
 * neutral area's white found as `areaColor` finds it, from its 8-bit
 * levels counted on the GPU (lightness first, for where the lightest
 * tenth starts, then each channel of those), so only the counts leave the
 * GPU; then the whole picture through the adapting matrix in linear light,
 * nothing clipped.
 */

/** What a pixel counts as: shown and not blown out. */
const COUNTED = /* wgsl */ `
fn counted(color: vec4f) -> bool {
  let r = byte_of(color.r);
  let g = byte_of(color.g);
  let b = byte_of(color.b);
  let shown = byte_of(color.a) >= 128u;
  let blown = r >= ${BLOWN}u && g >= ${BLOWN}u && b >= ${BLOWN}u;
  return shown && !blown;
}
fn lightness(color: vec4f) -> u32 {
  return byte_of(color.r) + byte_of(color.g) + byte_of(color.b);
}
`;

/** Pixels by lightness, R + G + B bytes (766 bins). */
const LIGHTNESS: CountPass = {
  name: 'white balance lightness',
  bins: 766,
  code: /* wgsl */ `${COUNTED}
fn count(color: vec4f) {
  if (counted(color)) { tally(lightness(color)); }
}
`,
};

/** The lightest pixels' bytes, channel by channel (3 × 256 bins). */
const LIGHTEST: CountPass = {
  name: 'white balance white',
  bins: 3 * 256,
  values: ['start'],
  code: /* wgsl */ `${COUNTED}
fn count(color: vec4f) {
  if (!counted(color) || f32(lightness(color)) < values.start) { return; }
  tally(byte_of(color.r));
  tally(256u + byte_of(color.g));
  tally(512u + byte_of(color.b));
}
`,
};

export const gpuBalance: GpuRenderer<typeof balance.props> = async (
  input,
  props,
  { device },
) => {
  const area = pixelRect(
    overlapRect(props.area, FULL_RECT) ?? FULL_RECT,
    input,
  );
  const box = {
    ...area,
    width: Math.min(input.width, area.x + area.width) - area.x,
    height: Math.min(input.height, area.y + area.height) - area.y,
  };
  if (box.width <= 0 || box.height <= 0) return input;
  const histogram = await runCountPass(device, LIGHTNESS, input, box);
  const count = histogram.reduce((sum, n) => sum + n, 0);
  if (!count) return input;
  const from = lightestFrom(histogram, count);
  const counts = await runCountPass(device, LIGHTEST, input, box, {
    start: from,
  });
  const red = counts.subarray(0, 256);
  const kept = red.reduce((sum, n) => sum + n, 0);
  const white = meanOfCounts(
    red,
    counts.subarray(256, 512),
    counts.subarray(512),
    kept,
  );
  const matrix = whiteBalanceMatrix(white);
  if (matrix === IDENTITY) return input;
  return runPixelPass(device, LINEAR_MATRIX, input, matrixValues(matrix));
};
