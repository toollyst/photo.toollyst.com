import { createCanvas } from '../../render/canvas';
import { blendPictures } from '../../render/gpu/blend';
import { rgbaOf } from '../../render/gpu/color';
import { filledPicture } from '../../render/gpu/frame';
import { windowOf } from '../../render/gpu/gather';
import {
  closePicture,
  copyInto,
  newPicture,
  type PictureBox,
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
 * 8-bit collage clips to it) over the background, mixed in floats. Only
 * the pixels round each cell are drawn and mixed: its shape covers
 * nothing past them.
 */

/** The whole pixels round a cell's box, a pixel past it each way, on a `size` canvas. */
function regionOf(
  { box }: CollageCell,
  size: { width: number; height: number },
): PictureBox | null {
  const x = Math.max(0, Math.floor(box.x) - 1);
  const y = Math.max(0, Math.floor(box.y) - 1);
  const right = Math.min(size.width, Math.ceil(box.x + box.w) + 1);
  const bottom = Math.min(size.height, Math.ceil(box.y + box.h) + 1);
  if (right <= x || bottom <= y) return null;
  return { x, y, width: right - x, height: bottom - y };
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
  const out = filledPicture(device, input, size, rgbaOf(props.background));
  // Each cell's shape drawn on a canvas the collage's size (a canvas
  // draws an edge by its size), one canvas for all.
  const [canvas, shapes] = createCanvas(size.width, size.height);
  shapes.fillStyle = '#ffffff';
  try {
    for (const cell of plan.cells) {
      const region = regionOf(cell, size);
      if (!region) continue;
      const picture = cell.image === null ? null : images[cell.image];
      const { drawn } = cell;
      const top =
        picture && drawn
          ? mappedPicture(
              device,
              picture,
              (s, t) => [
                drawn.x - region.x + s * drawn.w,
                drawn.y - region.y + t * drawn.h,
              ],
              region,
              null,
              'bicubic',
            )
          : filledPicture(device, input, region, PLACEHOLDER);
      shapes.clearRect(0, 0, size.width, size.height);
      shapes.beginPath();
      shapes.roundRect(
        cell.box.x,
        cell.box.y,
        cell.box.w,
        cell.box.h,
        cell.radius,
      );
      shapes.fill();
      const shape = newPicture(device, region.width, region.height);
      device.queue.copyExternalImageToTexture(
        { source: canvas, origin: { x: region.x, y: region.y } },
        { texture: shape.texture, premultipliedAlpha: false },
        [region.width, region.height],
      );
      const below = windowOf(
        device,
        out,
        region.x,
        region.y,
        region.width,
        region.height,
      );
      const mixed = blendPictures(
        device,
        below,
        top,
        100,
        'source-over',
        // Drawn over what is there, as an overlay goes over its input.
        true,
        shape,
      );
      copyInto(device, mixed, out, region.x, region.y);
      for (const used of [below, top, shape, mixed]) closePicture(device, used);
    }
  } finally {
    canvas.width = 0;
  }
  return out;
};
