import { animationOf, framePlan } from '@photo/doc';
import { encodeApng, encodeGif, renderEngine } from '@photo/engine';

import {
  drawBake,
  gatherNotDrawn,
  layerFrame,
  type NotDrawn,
  usePhotoStore,
} from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';
import { pixelsOf } from './pixels';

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
): Promise<{ blob: Blob; name: string; notIn: NotDrawn[] }> {
  await usePhotoStore.getState().computePhoto(photoId);
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error('This photo is not open.');
  const found = animationOf(photo);
  if (!found) throw new Error('This photo has no frames.');
  const { animation } = found;
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const apart = gatherNotDrawn(photo);
  const frames: { pixels: ImageData; delay: number }[] = [];
  for (let index = 0; index < animation.frames.length; index++) {
    const report = await drawBake(
      photoId,
      framePlan(photo, index),
      apart.failed,
    );
    const size = report?.frame ?? layerFrame(photo);
    frames.push({
      pixels: report
        ? await pixelsOf(report.blob, size, { x: report.x, y: report.y })
        : new ImageData(size.width, size.height),
      delay: animation.frames[index].delay,
    });
  }
  const base = stripExtension(photo.name);
  if ((format ?? animation.format) === 'gif') {
    const bytes = encodeGif(
      frames.map(({ pixels, delay }) => ({
        data: pixels.data,
        width: pixels.width,
        height: pixels.height,
        delay,
      })),
      { loop: animation.loop, dither: animation.dither },
    );
    return {
      blob: new Blob([new Uint8Array(bytes)], { type: 'image/gif' }),
      name: `${base}.gif`,
      notIn: apart.layers(),
    };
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
    notIn: apart.layers(),
  };
}
