import type { Size } from '../../core/types';
import { drawnBoxOf } from '../../render/gpu/bounds';
import { layerMaskOf, maskAlphaIn } from '../../render/gpu/mask';
import { brushOfAlpha, GpuRetouch } from '../../render/gpu/paint/retouch';
import { gpuFill } from '../../render/gpu/patch-match';
import {
  boxOfPicture,
  closePicture,
  floatsOf,
  type Picture,
  pictureOfFloats,
  pictureOfLevels,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { sizedPicture } from '../../render/gpu/resample-filter';
import type { MaskValues } from '../../render/mask/mask';
import { holeIn, sampledBox } from '../../retouch/patch-match-parallel';
import type { PixelBox } from '../../retouch/pixels';
import { withoutReflection } from '../../retouch/reflection';
import { smoothFill } from '../../retouch/smooth-fill';
import type { RenderContext } from '../define';
import { REMOVE_SIZE, removeModel } from './model-fill';
import { FILLED, type FillPart, fillParts, holeOnSquare } from './parts';
import { photoFill, type ReadPicture } from './photo-fill';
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

/** What the remove model draws in `area` of what shows, at the area's size, `hole` of it unseen. */
export async function removed(
  device: GPUDevice,
  retouch: GpuRetouch,
  area: PixelBox,
  hole: Uint8Array,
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
  const drawn = await removeModel(
    seen,
    holeOnSquare(hole, area.width, area.height, REMOVE_SIZE),
    status,
  );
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
  const hole = holeIn(own, area.width, inArea);
  const part = gpuFill(
    device,
    picture,
    inArea,
    hole,
    avoid,
    sampledBox(avoid, area.width, area.height),
    seed,
  );
  closePicture(device, picture);
  return {
    part,
    brush: brushOfAlpha(
      device,
      hole.map((inside) => inside * 255),
      box.width,
      box.height,
    ),
  };
}

/** A picture of this engine (`box` of it drawn by `shown`, a new one) read as levels at a size. */
const readable = (
  device: GPUDevice,
  { width, height }: Size,
  shown: (box: PixelBox) => Picture,
): ReadPicture => ({
  width,
  height,
  read: async (box, w, h) => {
    const whole = shown(box);
    const small = sizedPicture(device, whole, w, h);
    const data = await floatsOf(device, small);
    if (small !== whole) closePicture(device, small);
    closePicture(device, whole);
    for (let i = 0; i < data.length; i++) data[i] *= 255;
    return { width: w, height: h, data };
  },
});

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
  const parts = fillParts(
    found.hole,
    width,
    height,
    { ...props, pieces: props.pieces && context.scale === 1 },
    found.drawn,
  );
  const byModel = props.fill === 'model';
  const fromPhotos =
    props.fill === 'photo' && parts.length
      ? await photoFill(
          readable(device, { width, height }, (box) => retouch.shown(box)),
          props.photos.flatMap((id) => {
            const shot = context.photo(id);
            return shot
              ? [
                  readable(device, shot, (box) =>
                    boxOfPicture(device, shot, box),
                  ),
                ]
              : [];
          }),
          context.check ?? (() => {}),
        )
      : null;
  if (parts.length && !byModel) status('Filling the area…');
  // The fill reads the input as it is when only it shows (nothing painted
  // yet, nothing under it sampled): the very floats, so nothing is rounded.
  const sampleAll = props.sample === 'all' && Boolean(under);
  for (const [i, filled] of parts.entries()) {
    if (fromPhotos || !['model', 'texture'].includes(props.fill)) {
      const { area, own } = filled;
      const around = await retouch.read(area);
      const made = fromPhotos
        ? await fromPhotos(filled, around)
        : props.fill === 'reflection'
          ? withoutReflection(around, own, props.reduce / 100)
          : smoothFill(around, own, props.seed);
      const part = pictureOfLevels(device, made);
      const brush = brushOfAlpha(
        device,
        own.map((inside) => inside * 255),
        area.width,
        area.height,
      );
      retouch.paint(area, part, brush);
      closePicture(device, brush);
      closePicture(device, part);
      continue;
    }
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
    const { area, own, hole = own } = filled;
    const part = await removed(device, retouch, area, hole, status);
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
