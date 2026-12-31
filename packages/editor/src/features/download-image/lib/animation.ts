import { animationOf, framePlan } from '@photo/doc';
import { encodeApng, renderEngine } from '@photo/engine';

import { layerFrame, usePhotoStore } from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';
import type { Making } from './timeline';

/*
 * A photo's frame animation as a file: each frame (the document with that
 * frame's changes, doc's `framePlan`) drawn whole by the render worker,
 * then written as an animated GIF (one palette for all frames) or an
 * animated PNG, both by the engine's own encoders.
 */

/** The photo's animation, full size, as `format` (its own setting by default). */
export async function animationFile(
  photoId: string,
  format?: 'gif' | 'apng',
  making: Making = {},
): Promise<{ blob: Blob; name: string }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const found = animationOf(photo);
  if (!found) throw new Error('This photo has no frames.');
  const { animation } = found;
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const frames: { pixels: ImageData; delay: number }[] = [];
  for (let index = 0; index < animation.frames.length; index++) {
    making.signal?.throwIfAborted();
    const painted = await renderEngine.paint(photoId, framePlan(photo, index));
    const size = layerFrame(photo);
    const canvas = new OffscreenCanvas(size.width, size.height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('This device can’t draw a canvas.');
    if (painted) context.drawImage(painted.picture, painted.x, painted.y);
    painted?.picture.close();
    frames.push({
      pixels: context.getImageData(0, 0, size.width, size.height),
      delay: animation.frames[index].delay,
    });
    making.onFrame?.(index + 1, animation.frames.length);
  }
  const base = stripExtension(photo.name);
  if ((format ?? animation.format) === 'gif') {
    const { width, height } = frames[0].pixels;
    const count = frames.length;
    const file = renderEngine.makeGif({
      width,
      height,
      loop: animation.loop,
      dither: animation.dither,
      count,
      looks: count,
    });
    try {
      for (const { pixels } of frames) await file.look(pixels.data.slice());
      for (const { pixels, delay } of frames)
        await file.add(pixels.data, delay);
      return {
        blob: new Blob([await file.done()], { type: 'image/gif' }),
        name: `${base}.gif`,
      };
    } finally {
      file.close();
    }
  }
  const pngs = [];
  for (const { pixels, delay } of frames) {
    const canvas = new OffscreenCanvas(pixels.width, pixels.height);
    canvas.getContext('2d')?.putImageData(pixels, 0, 0);
    const png = await canvas.convertToBlob({ type: 'image/png' });
    pngs.push({ png: new Uint8Array(await png.arrayBuffer()), delay });
  }
  const bytes = encodeApng(pngs, animation.loop);
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }),
    name: `${base}.png`,
  };
}
