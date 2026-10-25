import { newPicture, type Picture } from './picture';

/*
 * Worker only. A picture of one color, or clear: a board's empty buffer
 * (what its layers are drawn on, as `pipeline.ts` starts a board on a
 * blank canvas), a layer drawn alone, the matte under a thumbnail. Taken
 * from the pool, so it may have held another picture: the GPU clears all
 * of it as the pass starts (a render pass's clear, no shader). Pictures
 * hold one color space, the working space (extended sRGB): the color is
 * straight RGBA in it, kept exactly, past 0–1 too.
 */

/** Clear: nothing shows. */
export const CLEAR: readonly [number, number, number, number] = [0, 0, 0, 0];

/** A `width` × `height` picture all of `color` (straight RGBA, clear by default). */
export function emptyPicture(
  device: GPUDevice,
  width: number,
  height: number,
  color: readonly number[] = CLEAR,
): Picture {
  const picture = newPicture(device, width, height);
  const [r, g, b, a] = color;
  const encoder = device.createCommandEncoder({ label: 'empty picture' });
  encoder
    .beginRenderPass({
      colorAttachments: [
        {
          view: picture.texture.createView(),
          clearValue: { r, g, b, a },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    })
    .end();
  device.queue.submit([encoder.finish()]);
  return picture;
}
