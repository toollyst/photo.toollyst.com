import { photosRead } from '@photo/doc';

import { usePhotoStore } from './store';
import type { Step } from './types';

/*
 * Photos layers read that aren't open. A work opens with those its photo
 * shows now; one that only an edit of its history shows opens, out of
 * sight, once that edit is gone back to or looked at.
 */

let open: ((photoId: string) => Promise<unknown>) | null = null;
const coming = new Map<string, Promise<unknown>>();
/** Those that can't be: not asked for at every picture. */
const gone = new Set<string>();

/** How a closed photo's work opens out of sight; null: none does. */
export function openClosedWith(next: typeof open) {
  open = next;
  gone.clear();
}

function bring(id: string, by: NonNullable<typeof open>) {
  let on = coming.get(id);
  if (!on) {
    on = by(id)
      .catch(() => {})
      .finally(() => {
        coming.delete(id);
        if (!usePhotoStore.getState().photos[id]) gone.add(id);
      });
    coming.set(id, on);
  }
  return on;
}

/** Resolves once the photos `steps` read are open, those that can be; null when there is nothing to wait for. */
export function photosOpened(steps: Step[]): Promise<unknown> | null {
  const by = open;
  if (!by) return null;
  const { photos } = usePhotoStore.getState();
  const missing = photosRead(steps).filter(
    (id) => !photos[id] && !gone.has(id),
  );
  return missing.length
    ? Promise.all(missing.map((id) => bring(id, by)))
    : null;
}
