import { documentAssets } from '@photo/doc';
import { keptActionRefs } from '../../../entities/action';
import { keptLutRefs } from '../../../entities/lut';
import {
  assetOrigin,
  type Photo,
  photoOrigin,
  usePhotoStore,
} from '../../../entities/photo';
import { keptWorkRefs, worksKept } from '../../../entities/work';
import { photoSources } from '../../../shared/platform';

/*
 * The device's references to the person's files are shared: two works can
 * refer to the same photo, a picture can be on several (on the desktop a
 * reference is the file's path), and so can a LUT the person keeps and a
 * logo an action puts on. One is let go only when no kept work, no open
 * photo, no kept LUT and no action still refers to it.
 */

/**
 * The references a photo and its assets hold: where its photo is and the
 * files its layers read. Ask while it is open or the moment it closes,
 * before closing lets them go.
 */
export function photoRefs(photo: Photo): string[] {
  const refs: string[] = [];
  const origin = photoOrigin(photo.id);
  if (origin?.kind === 'file' && origin.ref) refs.push(origin.ref);
  for (const id of documentAssets(photo)) {
    const ref = assetOrigin(id)?.ref;
    if (ref) refs.push(ref);
  }
  return refs;
}

/**
 * The references the open photos and their assets hold in this window,
 * but for the photos `leaving`.
 */
function heldRefs(leaving: ReadonlySet<string>): Set<string> {
  const held = new Set<string>();
  for (const photo of Object.values(usePhotoStore.getState().photos)) {
    if (leaving.has(photo.id)) continue;
    for (const ref of photoRefs(photo)) held.add(ref);
  }
  return held;
}

/**
 * Lets go of each of `refs` that nothing refers to any more; the open
 * photos `leaving` (the window going) count as gone.
 */
export async function forgetUnusedRefs(
  refs: Iterable<string | null>,
  leaving: Iterable<string> = [],
) {
  const asked = new Set([...refs].filter((ref): ref is string => !!ref));
  if (!asked.size) return;
  const kept = await keptWorkRefs();
  const luts = await keptLutRefs();
  // What can't be read may still need any of them: keep them all.
  const actions = await keptActionRefs();
  if (!kept || !luts || !actions) return;
  const used = heldRefs(new Set(leaving));
  for (const ref of [...kept, ...luts, ...actions]) used.add(ref);
  for (const ref of asked) {
    if (used.has(ref)) continue;
    await photoSources()
      .forget(ref)
      .catch(() => {});
  }
}

/**
 * The window goes while works aren't kept (RT-176): lets go of what its
 * open photos hold, as closing each would. Nothing when works are kept:
 * their works name them.
 */
export async function forgetOpenPhotoRefs() {
  if (worksKept()) return;
  const open = Object.values(usePhotoStore.getState().photos);
  await forgetUnusedRefs(
    open.flatMap(photoRefs),
    open.map((photo) => photo.id),
  );
}
