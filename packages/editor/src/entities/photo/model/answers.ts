import {
  answered,
  answersIn,
  NO_ANSWERS,
  type PhotoAnswers,
  type StepAnswers,
} from '@photo/doc';
import { renderEngine } from '@photo/engine';

import { stepIsOf } from './made-from';
import { usePhotoStore } from './store';

/*
 * What models drew for each open photo's layers (`doc`'s `answers.ts`):
 * told by the engine as a layer is finished, given back to it when a work
 * or a project opens. The pictures themselves are the engine's; here is
 * only which of them the photo still uses, for whoever keeps the photo.
 */

const answers = new Map<string, PhotoAnswers>();
const listeners = new Set<(photoId: string) => void>();

function set(photoId: string, next: PhotoAnswers) {
  if (answers.get(photoId) === next) return;
  answers.set(photoId, next);
  for (const told of listeners) told(photoId);
}

/** The photo's steps were finished with these pictures. */
export const noteAnswers = (photoId: string, now: StepAnswers) =>
  set(photoId, answered(answers.get(photoId) ?? NO_ANSWERS, now));

/** What models drew that the photo still uses, its snapshots too; what is of no step of its left out. */
export function answersOf(
  photo: Parameters<typeof answersIn>[0] & { id: string },
): PhotoAnswers {
  const known = answers.get(photo.id);
  return known ? answersIn(photo, known) : NO_ANSWERS;
}

/** A photo opens with what was drawn for it before: `files` by key, those that are there. */
export function openWithAnswers(
  photoId: string,
  known: PhotoAnswers,
  files: Record<string, Blob>,
) {
  answers.set(photoId, known);
  if (Object.keys(files).length) renderEngine.givePictures(photoId, files);
}

/** A snapshot just taken keeps those its layers were all drawn with then. */
export function answersForSnapshot(photoId: string, snapshotId: string) {
  const known = answers.get(photoId);
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!known || !photo) return;
  const done = Object.entries(known.document).filter(
    ([id]) =>
      results[photoId]?.steps[id] &&
      !results[photoId]?.previews?.[id] &&
      stepIsOf(photoId, photo, id),
  );
  if (!done.length) return;
  set(photoId, {
    ...known,
    snapshots: { ...known.snapshots, [snapshotId]: Object.fromEntries(done) },
  });
}

/** The photo closed, and what was to be kept of it is. */
export const forgetAnswers = (photoId: string) => answers.delete(photoId);

/** Calls `told` as a photo's answers change, until what it returns is called. */
export function onAnswers(told: (photoId: string) => void): () => void {
  listeners.add(told);
  return () => {
    listeners.delete(told);
  };
}
