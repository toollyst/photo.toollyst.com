import { drawnBoxOf } from '../../render/gpu/bounds';
import { layerMaskOf, maskAboveIn } from '../../render/gpu/mask';
import { gpuFill } from '../../render/gpu/patch-match';
import {
  boxOfPicture,
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import {
  brushOfAlpha,
  brushOfBits,
  GpuRetouch,
} from '../../render/gpu/retouch';
import type { MaskValues } from '../../render/mask';
import { holeIn, sampledBox } from '../../retouch/patch-match-parallel';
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
 * it on the GPU (`render/gpu/patch-match.ts`: the parallel fill, where the
 * 8-bit layer runs the sequential one), or by the remove model on a 512
 * copy made and laid back by Photoshop's bicubic in floats; then painted
 * where the part is, the rest clear for the engine to lay over.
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
 * The largest float whose 255 times, as a float, is `FILLED` or less: a
 * mask alpha (0–1) is filled above it, as `holeOfAlpha` reads the 0–255
 * floats `maskAlphaOf` makes of it (the product is monotone).
 */
const FILLED_ABOVE = (() => {
  const bits = new Uint32Array([0]);
  const value = new Float32Array(bits.buffer);
  value[0] = FILLED / 255;
  while (Math.fround(value[0] * 255) > FILLED) bits[0]--;
  while (Math.fround(value[0] * 255) <= FILLED) bits[0]++;
  bits[0]--;
  return value[0];
})();

/**
 * Where `mask` is filled (1s) and the box round it, found and read off the
 * GPU only there, a byte a pixel. Null when nothing is filled.
 */
async function holeOfMask(device: GPUDevice, mask: Picture) {
  const drawn = await drawnBoxOf(device, mask, FILLED_ABOVE);
  if (!drawn) return null;
  const bytes = await maskAboveIn(device, mask, drawn, FILLED_ABOVE);
  const hole = new Uint8Array(mask.width * mask.height);
  for (let y = 0; y < drawn.height; y++) {
    hole.set(
      bytes.subarray(y * drawn.width, (y + 1) * drawn.width),
      (y + drawn.y) * mask.width + drawn.x,
    );
  }
  return { hole, drawn };
}

/**
 * The texture fill of `part` from what shows, on the GPU: the area read
 * (the input's own pixels, to the bit, when nothing else shows), its hole
 * filled there, and its box (where its pixels are) painted through the
 * hole as the brush; past it the brush is clear.
 */
function textureFilled(
  device: GPUDevice,
  retouch: GpuRetouch,
  shown: Picture | null,
  { area, box, own, avoid }: FillPart,
  seed: number,
) {
  const picture = shown
    ? boxOfPicture(device, shown, area)
    : retouch.shown(area);
  const inArea = {
    x: box.x - area.x,
    y: box.y - area.y,
    width: box.width,
    height: box.height,
  };
  // The hole goes up once: the fill reads it, the brush is made of it.
  const { brush, bits } = brushOfBits(
    device,
    holeIn(own, area.width, inArea),
    box.width,
    box.height,
  );
  const part = gpuFill(
    device,
    picture,
    inArea,
    bits,
    avoid,
    sampledBox(avoid, area.width, area.height),
    seed,
  );
  bits.destroy();
  closePicture(device, picture);
  return { part, brush };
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
  // The fill reads the input as it is when only it shows (nothing painted
  // yet, nothing under it sampled): the very floats, so nothing is rounded.
  const sampleAll = props.sample === 'all' && Boolean(under);
  for (const [i, filled] of parts.entries()) {
    if (!byModel) {
      const { part, brush } = textureFilled(
        device,
        retouch,
        i === 0 && !sampleAll ? input : null,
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
