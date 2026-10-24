import {
  historyBrushFlow,
  nextSnapshotName,
  removeSnapshot,
  renameSnapshot,
  restoreSnapshot,
  type Snapshot,
  takeSnapshot,
  withSnapshot,
} from '@photo/doc';
import type { Stroke } from '@photo/engine';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  setPhotoSnapshots,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Snapshots, as Lightroom's: a photo's layers as they are now, kept under a
 * name to go back to. Taking, renaming and removing one changes no layer
 * (no undo); going back is one edit, so ⌘Z takes it back. The photo's work
 * and project file keep them. No screen offers them yet.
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
  const snapshot = takeSnapshot(
    photo,
    name?.trim() || nextSnapshotName(snapshots),
    Date.now(),
  );
  setPhotoSnapshots(photoId, withSnapshot(snapshots, snapshot));
  return snapshot;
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
  const snapshot = photoSnapshots(photoId).find(
    (each) => each.id === snapshotId,
  );
  if (!photo || !snapshot || !restoreSnapshot(photo, snapshot)) return false;
  usePhotoStore
    .getState()
    .edit(photoId, (now) => restoreSnapshot(now, snapshot));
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

/** Keeps an open photo's snapshots as given; false when it isn't open. */
export const keepPhotoSnapshots = (photoId: string, snapshots: Snapshot[]) =>
  setPhotoSnapshots(photoId, snapshots);

/**
 * The History Brush: `strokes` (0–1) paint back the picture as it was in
 * snapshot `snapshotId`, or as the photo was opened without one, as a
 * Pixels layer on top with a brush mask. The new layer's id.
 */
export async function historyBrush(
  photoId: string,
  { snapshotId, strokes }: { snapshotId?: string; strokes: Stroke[] },
): Promise<FlowOutcome<string>> {
  const photo = usePhotoStore.getState().photos[photoId];
  const snapshot = snapshotId
    ? photoSnapshots(photoId).find((each) => each.id === snapshotId)
    : undefined;
  if (!photo || (snapshotId && !snapshot))
    return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await historyBrushFlow(
      photo,
      { from: snapshot?.document ?? null, strokes },
      photoPorts(photoId),
    ),
  );
  toldChanged(outcome);
  return outcome;
}
