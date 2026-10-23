import { contentAwareScale } from '../../filters/seam-carve';
import {
  closePicture,
  floatsOf,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { filteredPicture } from '../../render/gpu/resample-filter';
import { SMOOTHING_FILTERS } from '../resize/spec';
import { seamPlan, skinOf } from './plan';
import type { contentAwareScale as spec } from './spec';

/*
 * Worker only. Content-aware Scale on the GPU engine (`render.ts`): the
 * seams found and taken out (or doubled) by the same `contentAwareScale`
 * on the CPU, in floats (a bridge: seam carving is a path search, one
 * seam after another, not a pass), then the rest of the way scaled as a
 * canvas's high-quality drawing scales, by the filter it stands for.
 */

export const gpuContentAwareScale: GpuRenderer<typeof spec.props> = async (
  input,
  props,
  { device, status },
) => {
  const plan = seamPlan(input, props);
  if (!plan) return input;
  const { to } = plan;
  status('Finding what can give…');
  const { width, height } = input;
  const levels = await floatsOf(device, input);
  for (let i = 0; i < levels.length; i++) levels[i] *= 255;
  const carved = contentAwareScale(
    { data: levels, width, height },
    plan.carved.width,
    plan.carved.height,
    props.protectSkin ? skinOf : undefined,
  );
  const { data } = carved;
  for (let i = 0; i < data.length; i++) data[i] /= 255;
  const middle = pictureOfFloats(device, carved.width, carved.height, data);
  if (carved.width === to.width && carved.height === to.height) return middle;
  const out = filteredPicture(
    device,
    middle,
    to.width,
    to.height,
    SMOOTHING_FILTERS.high,
  );
  closePicture(device, middle);
  return out;
};
