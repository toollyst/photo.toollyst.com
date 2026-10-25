import { layerMaskOf, maskAlphaOf } from '../../render/gpu/mask';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/retouch';
import type { MaskValues } from '../../render/mask';
import { inpaint as fill } from '../../retouch/patch-match';
import type { PixelBox } from '../../retouch/pixels';
import type { RenderContext } from '../define';
import { REMOVE_SIZE, removeModel } from './model-fill';
import { fillParts, holeOfAlpha, holeOnSquare } from './parts';
import type { inpaint } from './spec';

/*
 * Worker only. Content-Aware Fill and Remove on the GPU (`render.ts`): the
 * hole is the layer's mask in floats (`layerMaskOf`), its parts planned as
 * the 8-bit layer plans them (`parts.ts`). Each part is read as it shows
 * with the fills before it (`GpuRetouch`), filled from the texture round
 * it on the CPU on unrounded levels (`inpaint`), or by the remove model on
 * a 512 copy made and laid back by Photoshop's bicubic in floats; then
 * painted where the part is, the rest clear for the engine to lay over.
 */

/** What the remove model draws in `area` of what shows, at the area's size. */
async function removed(
  device: GPUDevice,
  retouch: GpuRetouch,
  area: PixelBox,
  own: Uint8Array,
  status: RenderContext['status'],
): Promise<Picture> {
  const shown = retouch.shown(area);
  const small = sizedPicture(device, shown, REMOVE_SIZE, REMOVE_SIZE);
  const floats = await floatsOf(device, small);
  if (small !== shown) closePicture(device, small);
  closePicture(device, shown);
  const count = REMOVE_SIZE * REMOVE_SIZE;
  // The model sees 0–1.
  const seen = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      seen[i * 3 + c] = Math.min(1, Math.max(0, floats[i * 4 + c]));
    }
  }
  const hole = holeOnSquare(own, area.width, area.height, REMOVE_SIZE);
  const drawn = await removeModel(seen, hole, status);
  const rgba = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = drawn[i * 3 + c] / 255;
    rgba[i * 4 + 3] = 1;
  }
  const square = pictureOfFloats(device, REMOVE_SIZE, REMOVE_SIZE, rgba);
  const back = sizedPicture(device, square, area.width, area.height);
  if (back !== square) closePicture(device, square);
  return back;
}

export const gpuInpaint: GpuRenderer<typeof inpaint.props> = async (
  input,
  props,
  context,
) => {
  const { device, under, status } = context;
  const { width, height } = input;
  const retouch = new GpuRetouch(device, input, props.sample, under);
  // The area is the layer's mask: the engine shows the fill only there.
  const mask = await layerMaskOf(
    device,
    props as unknown as MaskValues,
    input,
    status,
    context,
  );
  if (!mask) return retouch.painted;
  const hole = holeOfAlpha(await maskAlphaOf(device, mask));
  closePicture(device, mask);
  const parts = fillParts(hole, width, height, props);
  const byModel = props.fill === 'model';
  if (parts.length && !byModel) status('Filling the area…');
  for (const { area, own, avoid } of parts) {
    const part = byModel
      ? await removed(device, retouch, area, own, status)
      : pictureOfLevels(
          device,
          fill(await retouch.read(area), own, { seed: props.seed, avoid }),
        );
    // Only the fill: the rest stays clear, over the photo as it is.
    const brush = brushOfAlpha(
      device,
      own.map((inside) => inside * 255),
      area.width,
      area.height,
    );
    retouch.paint(area, part, brush);
    closePicture(device, brush);
    closePicture(device, part);
  }
  return retouch.painted;
};
