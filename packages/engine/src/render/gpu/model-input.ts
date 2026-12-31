import {
  cachedSubjectMask,
  keptSubjectMask,
  type SubjectMask,
} from '../../layers/cutout/segment';
import type { RenderContext } from '../../layers/define';
import { cachedDepth, type DepthMap, keptDepth } from '../models/depth';
import { viewOf } from '../models/model-answers';
import { pictureKey, samePixels } from '../strokes/stroke-cache';
import { bitmapOf, type Picture } from './picture';

/*
 * Worker only. What the device's models look at on the GPU engine: the
 * picture in 8 bits, read off the GPU (a model's input is 8 bits:
 * docs/high-bit-pipeline.md §2). It is 4 B/px outside the memory budget,
 * so it is made for one run and let go there (RT-155); what a model said
 * is kept by the picture (`model-answers.ts`), so the subject model runs
 * once per picture whether a mask, a cutout or center subject asks, and
 * a second run of it reads nothing off the GPU (`subjectMaskOf`); nor of
 * the depth model (`depthOf`).
 */

/**
 * The picture in 8 bits, clipped to 0–1, for one run: the caller closes
 * it. A model's answer about it, and a brush's auto mask drawn over it,
 * are kept as the picture's.
 */
export async function modelViewOf(
  device: GPUDevice,
  picture: Picture,
): Promise<ImageBitmap> {
  const view = await bitmapOf(device, picture);
  viewOf(view, picture);
  samePixels(view, pictureKey(picture));
  return view;
}

/** The subject model's grid for the picture: read in 8 bits only while the model hasn't looked at it, and let go when it answers. */
export function subjectMaskOf(
  device: GPUDevice,
  picture: Picture,
  status: RenderContext['status'],
): Promise<SubjectMask> {
  return (
    keptSubjectMask(picture) ??
    looked(device, picture, (view) => cachedSubjectMask(view, status))
  );
}

/** The depth model's map of the picture, read in 8 bits only while the model hasn't looked at it. */
export function depthOf(
  device: GPUDevice,
  picture: Picture,
  status: RenderContext['status'],
): Promise<DepthMap> {
  return (
    keptDepth(picture) ??
    looked(device, picture, (view) => cachedDepth(view, status))
  );
}

/** What `ask` says of the picture in 8 bits, let go after. */
async function looked<T>(
  device: GPUDevice,
  picture: Picture,
  ask: (view: ImageBitmap) => Promise<T>,
): Promise<T> {
  const view = await modelViewOf(device, picture);
  try {
    return await ask(view);
  } finally {
    view.close();
  }
}
