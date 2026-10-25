import { drawnBoxOf } from '../../render/gpu/bounds';
import { layerMaskOf, maskAlphaIn } from '../../render/gpu/mask';
import {
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/retouch';
import type { MaskValues } from '../../render/mask';
import { inpaint as fill } from '../../retouch/patch-match';
import type { PixelBox } from '../../retouch/pixels';
import type { RenderContext } from '../define';
import { REMOVE_SIZE, removeModel } from './model-fill';
import { FILLED, type FillPart, fillParts, holeOnSquare } from './parts';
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

/**
 * Where `mask` is filled (1s, as `holeOfAlpha` reads `maskAlphaOf`'s
 * 0–255 floats) and the box it is drawn in: read off the GPU only there.
 * Null when nothing is drawn.
 */
async function holeOfMask(device: GPUDevice, mask: Picture) {
  const drawn = await drawnBoxOf(device, mask);
  if (!drawn) return null;
  const alpha = await maskAlphaIn(device, mask, drawn, drawn);
  const hole = new Uint8Array(mask.width * mask.height);
  for (let y = 0; y < drawn.height; y++) {
    const row = (y + drawn.y) * mask.width + drawn.x;
    for (let x = 0; x < drawn.width; x++) {
      const a = Math.fround(alpha[y * drawn.width + x] * 255);
      if (a > FILLED) hole[row + x] = 1;
    }
  }
  return { hole, drawn };
}

/**
 * The texture fill of `part` from what shows: only its box (where its
 * pixels are) comes back to the GPU, as the brush there; past it the
 * brush is clear, so painting the area would leave it clear too.
 */
async function textureFilled(
  device: GPUDevice,
  retouch: GpuRetouch,
  { area, box, own, avoid }: FillPart,
  seed: number,
) {
  const { data } = fill(await retouch.read(area), own, {
    seed,
    avoid,
    inPlace: true,
  });
  const floats = new Float32Array(box.width * box.height * 4);
  const alpha = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const row = (y + box.y - area.y) * area.width + box.x - area.x;
    for (let x = 0; x < box.width; x++) {
      const i = row + x;
      const o = y * box.width + x;
      // As `pictureOfLevels` takes levels to 0–1.
      for (let c = 0; c < 4; c++) floats[o * 4 + c] = data[i * 4 + c] / 255;
      alpha[o] = own[i] * 255;
    }
  }
  return {
    part: pictureOfFloats(device, box.width, box.height, floats),
    brush: brushOfAlpha(device, alpha, box.width, box.height),
  };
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
  const found = await holeOfMask(device, mask);
  closePicture(device, mask);
  if (!found) return retouch.painted;
  const parts = fillParts(found.hole, width, height, props, found.drawn);
  const byModel = props.fill === 'model';
  if (parts.length && !byModel) status('Filling the area…');
  for (const filled of parts) {
    if (!byModel) {
      const { part, brush } = await textureFilled(
        device,
        retouch,
        filled,
        props.seed,
      );
      retouch.paint(filled.box, part, brush);
      closePicture(device, brush);
      closePicture(device, part);
      continue;
    }
    const { area, own } = filled;
    const part = await removed(device, retouch, area, own, status);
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
