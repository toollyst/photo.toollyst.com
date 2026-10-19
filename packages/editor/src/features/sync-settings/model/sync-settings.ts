import { type SyncPart, syncSettings } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/*
 * Sync Settings, as Lightroom's: chosen parts of one photo's settings (white
 * balance and tone, say, never the crop) onto other open photos, each as
 * its own undo. No screen offers it yet.
 */

/**
 * Gives other open photos the settings of the parts chosen from one, as
 * they are now. Returns the photos that changed.
 */
export function syncPhotoSettings(
  fromId: string,
  toIds: readonly string[],
  parts: readonly SyncPart[],
): string[] {
  const { photos, edit } = usePhotoStore.getState();
  const source = photos[fromId];
  if (!source) return [];
  const changed: string[] = [];
  for (const id of new Set(toIds)) {
    if (id === fromId || !photos[id]) continue;
    let did = false;
    edit(id, (target) => {
      const made = syncSettings(target, source, parts, source.name);
      did = made !== null;
      return made;
    });
    if (did) changed.push(id);
  }
  return changed;
}
