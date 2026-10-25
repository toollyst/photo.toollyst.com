import { bitmapOf, type Picture } from './picture';

/*
 * Worker only. What the device's models look at on the GPU engine: the
 * picture in 8 bits, read off the GPU once (a model's input is 8 bits:
 * docs/high-bit-pipeline.md §2). Every model and every shape that reads
 * pixels of the same picture shares it, so the subject model runs once
 * per picture whether a mask or a layer asks (`cachedSubjectMask` keeps
 * its answer by this bitmap).
 */

const views = new WeakMap<Picture, Promise<ImageBitmap>>();

/** The picture in 8 bits, clipped to 0–1, made once. */
export function modelViewOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  let view = views.get(picture);
  if (!view) {
    view = bitmapOf(device, picture);
    views.set(picture, view);
    view.catch(() => views.delete(picture));
  }
  return view;
}
