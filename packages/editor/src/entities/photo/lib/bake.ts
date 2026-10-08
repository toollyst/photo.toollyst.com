import { renderEngine } from '@photo/engine';
import {
  type Bake,
  type Baked,
  type BakePlan,
  bakeLayers,
  bakePlan,
  type PhotoDocument,
} from '@photo/engine-director';

import { addAsset, forgetAssets } from '../model/assets';
import { usePhotoStore } from '../model/store';

/**
 * Draws a bake's plan into pixels in the render worker and keeps them as an
 * asset: what `bakeLayers` puts in place of the layers. Null when the
 * layers draw nothing.
 */
export async function bakePixels(
  photoId: string,
  plan: BakePlan,
): Promise<Baked | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  // The worker draws on the photo's pixels, so it must have it open.
  void renderEngine.open(photoId, photo.source.blob);
  const report = await renderEngine.bake(photoId, plan);
  if (!report) return null;
  const { frame } = report;
  return {
    assetId: addAsset(report.blob),
    placement: {
      x: report.x / frame.width,
      y: report.y / frame.height,
      width: report.width / frame.width,
      height: report.height / frame.height,
      rotation: 0,
    },
    plan,
  };
}

/** How a bake of a photo went. */
export type BakeOutcome =
  /** Done: the new Pixels step's id. */
  | { done: true; stepId: string }
  /** Not done: it can't be (an adjustment, nothing under it), nothing was drawn, or the layers changed meanwhile. */
  | { done: false; reason: 'cannot' | 'empty' | 'changed' };

/**
 * Merges, rasterizes or stamps layers of a photo as it is now (⌘E, ⌥⇧⌘E):
 * computes the photo, draws the pixels, then commits one undoable edit.
 */
export async function bakePhoto(
  photoId: string,
  bake: Bake,
): Promise<BakeOutcome> {
  const store = usePhotoStore.getState();
  const photo: PhotoDocument | undefined = store.photos[photoId];
  const plan = photo ? bakePlan(photo, bake) : null;
  if (!plan) return { done: false, reason: 'cannot' };
  // The steps under it come from the last run, once it is up to date.
  await store.computePhoto(photoId);
  const baked = await bakePixels(photoId, plan);
  if (!baked) return { done: false, reason: 'empty' };
  const stepId = usePhotoStore
    .getState()
    .edit(photoId, (now) => bakeLayers(now, bake, baked));
  if (stepId) return { done: true, stepId };
  forgetAssets([baked.assetId]);
  return { done: false, reason: 'changed' };
}
