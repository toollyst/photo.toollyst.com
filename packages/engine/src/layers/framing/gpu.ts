import { FULL_RECT, parseAspect } from '../../core/geometry';
import { frameAround, subjectBox } from '../../core/subject';
import { rgbaOf } from '../../render/gpu/color';
import { framedPicture } from '../../render/gpu/frame';
import { modelViewOf } from '../../render/gpu/model-input';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { cachedSubjectMask } from '../cutout/segment';
import type { framing } from './spec';

/*
 * Worker only. Center subject on the GPU (`render.ts`): the same subject,
 * box and frame, the photo put on the new canvas at whole pixels over the
 * background (the 8-bit engine draws it at a fraction of a pixel, which
 * its canvas smooths: docs/high-bit-pipeline.md §7). The frame comes from
 * the model's coarse grid; a pixel's fraction of it says nothing, and the
 * photo stays as sharp as it came.
 */

export const gpuFraming: GpuRenderer<typeof framing.props> = async (
  input,
  props,
  { device, status },
) => {
  const mask = await cachedSubjectMask(
    await modelViewOf(device, input),
    status,
  );
  const box = subjectBox(mask) ?? FULL_RECT;
  const frame = frameAround(input, box, {
    aspect: parseAspect(props.aspect),
    margin: props.margin,
    align: props.align === 'bottom' ? 'bottom' : 'center',
  });
  return framedPicture(
    device,
    input,
    { width: frame.width, height: frame.height },
    {
      at: { x: Math.round(frame.x), y: Math.round(frame.y) },
      background: rgbaOf(props.background),
    },
  );
};
