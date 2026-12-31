/*
 * Photos whose selection is being drawn as it was before a crop, or before
 * what it was found in changed, to go with it: all that is drawn of it
 * comes of that, and waits.
 */

const coming = new Set<string>();
const waiting = new Map<string, (() => void)[]>();

export const comes = (photoId: string) => coming.has(photoId);

/** Resolves once what a photo has selected is kept, where what it was found in changed before it was: what is done with it is done with that. */
export const selectionKept = (photoId: string): Promise<void> =>
  comes(photoId)
    ? new Promise((go) => {
        waiting.set(photoId, [...(waiting.get(photoId) ?? []), go]);
      })
    : Promise.resolve();

/** Says that it is waited for, or that it is there; whether that ended a wait. */
export function setComing(photoId: string, waits: boolean): boolean {
  if (waits) {
    coming.add(photoId);
    return false;
  }
  if (!coming.delete(photoId)) return false;
  for (const go of waiting.get(photoId) ?? []) go();
  waiting.delete(photoId);
  return true;
}
