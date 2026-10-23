import { floatsOf, withPart } from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { fixRedEyeIn, redEyeBounds } from '../../retouch/red-eye';
import type { redEye } from './spec';

/*
 * Worker only. Red Eye and Pet Eye for the GPU engine
 * (`retouch/red-eye.ts`): finding the pupils is a walk over joined
 * patches, so the area alone is read off the GPU, fixed on the CPU by the
 * same function in unrounded levels, and put back.
 */

export const gpuRedEye: GpuRenderer<typeof redEye.props> = async (
  input,
  { area, pupil, darken, type, catchlight },
  { device },
) => {
  const { width, height } = input;
  const box = redEyeBounds(width, height, {
    x: area.x * width,
    y: area.y * height,
    width: area.width * width,
    height: area.height * height,
  });
  if (box.width < 2 || box.height < 2) return input;
  const levels = await floatsOf(device, input, box);
  for (let i = 0; i < levels.length; i++) levels[i] *= 255;
  const found = fixRedEyeIn(
    levels,
    box.width,
    { x: 0, y: 0, width: box.width, height: box.height },
    Math.min(width, height),
    { pupil, darken, kind: type as 'red' | 'pet', catchlight },
  );
  if (!found) return input;
  for (let i = 0; i < levels.length; i++) levels[i] /= 255;
  return withPart(device, input, box, levels);
};
