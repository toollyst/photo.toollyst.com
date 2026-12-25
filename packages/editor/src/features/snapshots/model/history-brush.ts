import {
  type Baked,
  type BakePlan,
  type HistoryState,
  historyBrushFlow,
  historyLayer,
  historyPicture,
  type NoState,
  openedLayers,
  paintedKey,
  snapshotLayers,
} from '@photo/doc';
import type { Stroke } from '@photo/engine';

import {
  assetBlob,
  commitFlow,
  type FlowOutcome,
  forgetAssets,
  type Photo,
  photoAssets,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { holdingLeave } from '../../../shared/lib/leave-holds';

/*
 * The History Brush: strokes paint back the picture as it was at a moment
 * of the photo, on a Pixels layer on top with a brush mask. The moment's
 * whole picture is drawn into the layer once; the strokes that follow only
 * go on its mask, and what was drawn last is kept for a layer an undo took
 * away and the next stroke wants again.
 */

const photoNow = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** What of a photo and a moment a brush paints from. */
const paintedOf = (photo: Photo, from: HistoryState) => ({
  from,
  opened: openedLayers(photo.snapshots ?? []),
  source: { width: photo.source.width, height: photo.source.height },
});

/** The last picture drawn for a brush. */
let last: { photoId: string; key: string; baked: Baked } | null = null;

const lastOf = (photoId: string, key: string): Baked | null =>
  last?.photoId === photoId && last.key === key && assetBlob(last.baked.assetId)
    ? last.baked
    : null;

/** Keeps the picture drawn; the one before goes, unless a layer or an undo of the photo has it. */
function keep(photoId: string, key: string, baked: Baked) {
  const before = last;
  last = { photoId, key, baked };
  if (!before) return;
  const { assetId } = before.baked;
  if (!photoAssets(usePhotoStore.getState(), before.photoId).has(assetId)) {
    forgetAssets([assetId]);
  }
}

const drawing = new Map<string, Promise<Baked | null>>();

/** A moment's picture drawn into pixels, once however many ask for it. */
function bakeOnce(photoId: string, plan: BakePlan): Promise<Baked | null> {
  const key = paintedKey(plan);
  const there = lastOf(photoId, key);
  if (there) return Promise.resolve(there);
  const id = `${photoId} ${key}`;
  let on = drawing.get(id);
  if (!on) {
    on = holdingLeave('bake', () => photoPorts(photoId).bake(plan))
      .then((baked) => {
        if (baked) keep(photoId, key, baked);
        return baked;
      })
      .finally(() => drawing.delete(id));
    drawing.set(id, on);
  }
  return on;
}

/** The picture a brush paints back: whether it is drawn into a layer or for one, what in it had to be drawn without its model, or why there is none. */
export type PaintedPicture =
  | { plan: BakePlan; ready: boolean; smoothed: boolean }
  | { why: NoState };

export function paintedPicture(
  photo: Photo,
  from: HistoryState,
): PaintedPicture {
  const picture = historyPicture(photo, paintedOf(photo, from));
  if ('why' in picture) return picture;
  const { key, plan } = picture;
  const kept = lastOf(photo.id, key);
  return {
    plan,
    ready: !!kept || !!historyLayer(photo, key),
    smoothed: kept?.smoothed === true,
  };
}

/** Draws a moment's picture for the strokes to come; it does nothing when it is there. Rejects when it can't be drawn. */
export async function preparePainted(photoId: string, from: HistoryState) {
  const photo = photoNow(photoId);
  const picture = photo && paintedPicture(photo, from);
  if (picture && 'plan' in picture && !picture.ready) {
    await bakeOnce(photoId, picture.plan);
  }
}

/**
 * Strokes (0–1) painting back the photo as it was: `from` a moment's
 * layers, null as it was opened. One edit; the layer's id, and whether an
 * enlarging in it had to be drawn without its model.
 */
export async function paintMomentBack(
  photoId: string,
  from: HistoryState,
  strokes: Stroke[],
): Promise<FlowOutcome<{ stepId: string; smoothed: boolean }>> {
  const photo = photoNow(photoId);
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await historyBrushFlow(
      photo,
      { ...paintedOf(photo, from), strokes },
      { bake: (plan) => bakeOnce(photoId, plan) },
    ),
  );
  toldChanged(outcome);
  return outcome;
}

/** `paintMomentBack` from a snapshot by its id, or as the photo was opened without one. */
export async function historyBrush(
  photoId: string,
  { snapshotId, strokes }: { snapshotId?: string; strokes: Stroke[] },
): Promise<FlowOutcome<{ stepId: string; smoothed: boolean }>> {
  const snapshots = photoNow(photoId)?.snapshots ?? [];
  const from = snapshotId ? snapshotLayers(snapshots, snapshotId) : null;
  return snapshotId && !from
    ? { done: false, problem: { problem: 'nothing' } }
    : paintMomentBack(photoId, from, strokes);
}
