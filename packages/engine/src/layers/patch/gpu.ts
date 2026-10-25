import { layerMaskOf, maskAlphaOf } from '../../render/gpu/mask';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/retouch';
import type { MaskValues } from '../../render/mask';
import { healPatch } from '../../retouch/membrane';
import {
  cropOf,
  filledBox,
  landedBox,
  patchPlan,
} from '../../retouch/patch-area';
import { inpaint } from '../../retouch/patch-match';
import type { PixelBox } from '../../retouch/pixels';
import type { patch } from './spec';

/*
 * Worker only. Patch and Content-Aware Move on the GPU (`render.ts`): the
 * area is the layer's mask in floats (`gpuMaskOf`), planned as the 8-bit
 * layer plans it (`retouch/patch-area.ts`); the picture is read where it
 * lands on the GPU, shifted or along the plane, and healed to meet it, or
 * filled where it was moved from, on the CPU on unrounded levels
 * (`healPatch`, `inpaint`); each part painted through the area's alpha.
 */

export const gpuPatch: GpuRenderer<typeof patch.props> = async (
  input,
  props,
  context,
) => {
  const { device, under, status } = context;
  const { width, height } = input;
  const retouch = new GpuRetouch(device, input, props.sample, under);
  const mask = await layerMaskOf(
    device,
    props as unknown as MaskValues,
    input,
    status,
    context,
  );
  if (!mask) return retouch.painted;
  const area = await maskAlphaOf(device, mask);
  closePicture(device, mask);
  const { landing, take, mover } = patchPlan(area, width, height, props);
  /** `part` painted into `box` through `alpha` (the box's part of an area). */
  const paint = (box: PixelBox, part: Picture, alpha: Float32Array) => {
    const brush = brushOfAlpha(device, alpha, box.width, box.height);
    retouch.paint(box, part, brush);
    closePicture(device, brush);
    closePicture(device, part);
  };
  // What the landed patch meets: the picture, filled where it was moved from.
  const moved = props.mode === 'move' && filledBox(area, width, height);
  if (moved) {
    status('Filling where it was…');
    const { hole, box } = moved;
    const filled = inpaint(
      await retouch.read(box, false),
      cropOf(hole, width, box),
      { seed: props.seed },
    );
    paint(box, pictureOfLevels(device, filled), cropOf(area, width, box));
  }
  const landed = landedBox(landing, width, height);
  if (!landed) return retouch.painted;
  const { hole, box } = landed;
  const source = mover
    ? retouch.moved(box, mover, false)
    : retouch.shown({ ...box, x: box.x + take.dx, y: box.y + take.dy }, false);
  // Only the patch, fading in at the mask's soft edge.
  const alpha = cropOf(landing, width, box);
  if (props.adapt === 'copy') {
    if (source) paint(box, source, alpha);
    return retouch.painted;
  }
  const copied = new Float32Array(box.width * box.height * 4);
  if (source) {
    copied.set(await floatsOf(device, source));
    closePicture(device, source);
    for (let i = 0; i < copied.length; i++) copied[i] *= 255;
  }
  const healed = healPatch(
    await retouch.read(box),
    { width: box.width, height: box.height, data: copied },
    cropOf(hole, width, box),
  );
  paint(box, pictureOfLevels(device, healed), alpha);
  return retouch.painted;
};
