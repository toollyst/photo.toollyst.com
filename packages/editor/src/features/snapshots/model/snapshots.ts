import {
  historyBrushFlow,
  nextSnapshotName,
  openedLayers,
  putBackSnapshot,
  removeSnapshot,
  renameSnapshot,
  restoreSnapshot,
  type Snapshot,
  snapshotLayers,
  takeSnapshot,
} from '@photo/doc';
import type { Stroke } from '@photo/engine';

import {
  answersForSnapshot,
  commitFlow,
  type FlowOutcome,
  photoPorts,
  setPhotoSnapshots,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';
import { drawSnapshotPicture } from './picture';

/*
 * Snapshots, as Lightroom's: a photo's layers as they are now, kept under a
 * name to go back to. Taking, renaming and removing one changes no layer
 * (no undo); going back is one edit, so ⌘Z takes it back. The photo's work
 * and project file keep them.
 */

/** An open photo's snapshots, oldest first. */
export const photoSnapshots = (photoId: string): Snapshot[] =>
  usePhotoStore.getState().photos[photoId]?.snapshots ?? [];

/**
 * Keeps the photo's layers as they are now, as "Snapshot N" unless named.
 * Returns the snapshot; null when the photo isn't open.
 */
export function takePhotoSnapshot(
  photoId: string,
  name?: string,
): Snapshot | null {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  const snapshots = photoSnapshots(photoId);
  const next = takeSnapshot(
    snapshots,
    photo,
    name?.trim() || nextSnapshotName(snapshots),
    Date.now(),
  );
  keepPhotoSnapshots(photoId, next);
  return next[next.length - 1];
}

/**
 * Goes back to a snapshot: the photo's layers become the snapshot's, as one
 * undo. False when there is no such snapshot or the layers are its already.
 */
export function restorePhotoSnapshot(
  photoId: string,
  snapshotId: string,
): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  const snapshots = photoSnapshots(photoId);
  if (!photo || !restoreSnapshot(photo, snapshots, snapshotId)) return false;
  usePhotoStore
    .getState()
    .edit(photoId, (now) => restoreSnapshot(now, snapshots, snapshotId));
  return true;
}

/** Renames a snapshot; false when there is no such one. */
export function renamePhotoSnapshot(
  photoId: string,
  snapshotId: string,
  name: string,
): boolean {
  const next = renameSnapshot(photoSnapshots(photoId), snapshotId, name);
  return next ? setPhotoSnapshots(photoId, next) : false;
}

/** Takes a snapshot away; false when there is no such one. */
export function removePhotoSnapshot(
  photoId: string,
  snapshotId: string,
): boolean {
  const next = removeSnapshot(photoSnapshots(photoId), snapshotId);
  return next ? setPhotoSnapshots(photoId, next) : false;
}

/**
 * Puts one taken away back where it was among `was`, the photo's snapshots
 * as they were with it; false when it can't be.
 */
export function putBackPhotoSnapshot(
  photoId: string,
  was: readonly Snapshot[],
  snapshotId: string,
): boolean {
  const next = putBackSnapshot(photoSnapshots(photoId), was, snapshotId);
  return next ? setPhotoSnapshots(photoId, next) : false;
}

/**
 * Keeps an open photo's snapshots as given, those new among them with what
 * models drew for their layers; false when it isn't open.
 */
export function keepPhotoSnapshots(
  photoId: string,
  snapshots: Snapshot[],
): boolean {
  const had = new Set(photoSnapshots(photoId).map(({ id }) => id));
  if (!setPhotoSnapshots(photoId, snapshots)) return false;
  for (const { id } of snapshots) {
    if (had.has(id)) continue;
    answersForSnapshot(photoId, id);
    void drawSnapshotPicture(photoId, id);
  }
  return true;
}

/**
 * The History Brush: `strokes` (0–1) paint back the picture as it was in
 * snapshot `snapshotId`, or as the photo was opened without one, as a
 * Pixels layer on top with a brush mask. The layer's id, and whether an
 * enlarging in it had to be drawn without its model.
 */
export async function historyBrush(
  photoId: string,
  { snapshotId, strokes }: { snapshotId?: string; strokes: Stroke[] },
): Promise<FlowOutcome<{ stepId: string; smoothed: boolean }>> {
  const photo = usePhotoStore.getState().photos[photoId];
  const snapshots = photoSnapshots(photoId);
  const from = snapshotId ? snapshotLayers(snapshots, snapshotId) : null;
  if (!photo || (snapshotId && !from))
    return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await historyBrushFlow(
      photo,
      {
        from,
        opened: openedLayers(snapshots),
        source: photo.source,
        strokes,
      },
      photoPorts(photoId),
    ),
  );
  toldChanged(outcome);
  return outcome;
}
