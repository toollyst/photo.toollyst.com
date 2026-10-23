import { documentAssets } from '@photo/doc';

import {
  assetOrigin,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { keptWorkRefs } from '../../../entities/work';
import { photoSources } from '../../../shared/platform';

/*
 * The device's references to the person's files are shared: two works can
 * refer to the same photo, a picture can be on several (on the desktop a
 * reference is the file's path). One is let go only when no kept work and
 * no open photo still refers to it.
 */

/** The references the open photos and their assets hold in this window. */
function heldRefs(): Set<string> {
  const held = new Set<string>();
  for (const photo of Object.values(usePhotoStore.getState().photos)) {
    const origin = photoOrigin(photo.id);
    if (origin?.kind === 'file' && origin.ref) held.add(origin.ref);
    for (const id of documentAssets(photo)) {
      const ref = assetOrigin(id)?.ref;
      if (ref) held.add(ref);
    }
  }
  return held;
}

/** Lets go of each of `refs` that nothing refers to any more. */
export async function forgetUnusedRefs(refs: Iterable<string | null>) {
  const asked = new Set([...refs].filter((ref): ref is string => !!ref));
  if (!asked.size) return;
  const kept = await keptWorkRefs();
  // A work that can't be read may still need any of them: keep them all.
  if (!kept) return;
  const used = heldRefs();
  for (const ref of kept) used.add(ref);
  for (const ref of asked) {
    if (used.has(ref)) continue;
    await photoSources()
      .forget(ref)
      .catch(() => {});
  }
}
