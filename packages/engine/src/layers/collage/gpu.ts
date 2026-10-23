import { createCanvas } from '../../render/canvas';
import { blendPictures } from '../../render/gpu/blend';
import { rgbaOf } from '../../render/gpu/color';
import { filledPicture } from '../../render/gpu/frame';
import {
  closePicture,
  type Picture,
  pictureOfBitmap,
} from '../../render/gpu/picture';
import type { GpuRenderer } from '../../render/gpu/renderer';
import { mappedPicture } from '../../render/gpu/resample';
import { type CollageCell, collagePlan, PLACEHOLDER } from './plan';
import type { collage } from './spec';

/*
 * Worker only. Collage on the GPU (`render.ts`): each photo drawn to its
 * place through `resample.ts`'s mesh (halves where it shrinks, bicubic
 * where it doesn't, as a canvas's high-quality drawing), shown through
 * its cell's rounded shape (drawn by the canvas: its coverage, as the
 * 8-bit collage clips to it) over the background, mixed in floats.
 */

/** The cell's shape on a `size` canvas, in the alpha of a picture. */
function cellShape(
  device: GPUDevice,
  { box, radius }: CollageCell,
  size: { width: number; height: number },
): Picture {
  const [shape, context] = createCanvas(size.width, size.height);
  context.fillStyle = '#ffffff';
  context.beginPath();
  context.roundRect(box.x, box.y, box.w, box.h, radius);
  context.fill();
  const picture = pictureOfBitmap(device, shape);
  shape.width = 0;
  return picture;
}

export const gpuCollage: GpuRenderer<typeof collage.props> = (
  input,
  props,
  context,
) => {
  const { device } = context;
  const images = [input, ...props.photos.map((id) => context.photo(id))];
  const plan = collagePlan(images, props, context.scale);
  const size = {
    width: Math.max(1, Math.round(plan.width)),
    height: Math.max(1, Math.round(plan.height)),
  };
  let out = filledPicture(device, input, size, rgbaOf(props.background));
  for (const cell of plan.cells) {
    const picture = cell.image === null ? null : images[cell.image];
    const { drawn } = cell;
    const top =
      picture && drawn
        ? mappedPicture(
            device,
            picture,
            (s, t) => [drawn.x + s * drawn.w, drawn.y + t * drawn.h],
            size,
            null,
            'bicubic',
          )
        : filledPicture(device, input, size, PLACEHOLDER);
    const shape = cellShape(device, cell, size);
    const mixed = blendPictures(
      device,
      out,
      top,
      100,
      'source-over',
      // Drawn over what is there, as an overlay goes over its input.
      true,
      shape,
    );
    for (const used of [out, top, shape]) closePicture(device, used);
    out = mixed;
  }
  return out;
};
