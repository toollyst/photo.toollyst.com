import { stepAssets } from '@photo/engine-director';

import {
  assetOrigin,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { listWorkRecords, workRefs } from '../../../entities/work';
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
    for (const id of stepAssets(photo.steps)) {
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
  const used = heldRefs();
  for (const record of (await listWorkRecords().catch(() => null)) ?? []) {
    for (const ref of workRefs(record)) used.add(ref);
  }
  for (const ref of asked) {
    if (used.has(ref)) continue;
    await photoSources()
      .forget(ref)
      .catch(() => {});
  }
}
