import {
  addSwatch,
  addSwatches,
  applySwatch,
  applySwatchToText,
  changeSwatch,
  removeSwatch,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/*
 * Illustrator's Swatches: colors by name in the photo's document. What a
 * global swatch is put on follows it when it changes, unless set by hand
 * since. Each one undo.
 */

const store = () => usePhotoStore.getState();

/** A new swatch; its id, or null when there is no such photo. */
export function newSwatch(
  photoId: string,
  swatch: { name: string; color: string; global?: boolean },
): string | null {
  return store().edit(photoId, (photo) => addSwatch(photo, swatch)) ?? null;
}

/** Swatches a file brought (`readSwatchFile`); the new ones' ids, or null when it has them all. */
export function importSwatches(
  photoId: string,
  swatches: readonly { name: string; color: string; global?: boolean }[],
): string[] | null {
  return store().edit(photoId, (photo) => addSwatches(photo, swatches)) ?? null;
}

/** A swatch renamed, recolored, or made global or not; whether it changed. */
export function editSwatch(
  photoId: string,
  id: string,
  change: { name?: string; color?: string; global?: boolean },
): boolean {
  return (
    store().edit(photoId, (photo) => changeSwatch(photo, id, change)) === true
  );
}

/** A swatch taken away, what followed it keeping its color. */
export function deleteSwatch(photoId: string, id: string): boolean {
  return store().edit(photoId, (photo) => removeSwatch(photo, id)) === true;
}

/** A swatch on layers' color (`key`, else their fill or color); the ids changed. */
export function swatchOnLayers(
  photoId: string,
  ids: readonly string[],
  id: string,
  key: string | null = null,
): string[] {
  return (
    store().edit(photoId, (photo) => applySwatch(photo, ids, id, key)) ?? []
  );
}

/** A swatch on letter ranges of a text (all of it when none). */
export function swatchOnLetters(
  photoId: string,
  stepId: string,
  ranges: { start: number; end: number }[],
  id: string,
): boolean {
  return (
    store().edit(photoId, (photo) =>
      applySwatchToText(photo, stepId, ranges, id),
    ) === true
  );
}
