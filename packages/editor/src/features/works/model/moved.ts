import type { PhotoRef } from '@photo/platform';

import {
  assetOrigins,
  photoOrigin,
  refOf,
  stampOf,
  usePhotoStore,
} from '../../../entities/photo';
import {
  loadWorks,
  type MovedPhotos,
  type WorkRecord,
  whenPhotosMoved,
} from '../../../entities/work';
import { photoSources } from '../../../shared/platform';
import { forgetUnusedRefs } from './refs';
import { rewriteClosedRecord, saveOpenWorks } from './sync';

/*
 * A folder of the person's moved, and one of its photos was picked again:
 * every work that refers to another file gone from there refers to it where
 * it is now, when it is the same file still (its size says).
 */

async function follow(moved: MovedPhotos, but: string): Promise<number> {
  const sizes = new Map<PhotoRef, Promise<number | null>>();
  /** Where what `ref` found is now; null when it isn't one that moved, or another file is there. */
  const now = async (ref: PhotoRef | null, size: number | null) => {
    const to = ref ? moved[ref] : undefined;
    if (!to) return null;
    const there =
      sizes.get(to) ??
      photoSources()
        .stamp(to)
        .then(
          (stamp) => stamp?.size ?? null,
          () => null,
        );
    sizes.set(to, there);
    const is = await there;
    return is !== null && (size === null || is === size) ? to : null;
  };
  let found = 0;

  const { photos } = usePhotoStore.getState();
  let isOpenMoved = false;
  const origins = Object.keys(photos).flatMap((id) => {
    const origin = photoOrigin(id);
    return origin?.kind === 'file' ? [origin] : [];
  });
  for (const origin of [
    ...origins,
    ...assetOrigins().map(([, from]) => from),
  ]) {
    const to = await now(await refOf(origin), stampOf(origin).size);
    if (!to) continue;
    origin.ref = to;
    isOpenMoved = true;
  }

  const works = await loadWorks().catch(() => []);
  for (const { id, refs } of works) {
    if (photos[id] || !refs.some((ref) => ref in moved)) continue;
    await rewriteClosedRecord(id, async (record) => {
      const { source } = record;
      const own =
        source.kind === 'file' ? await now(source.ref, source.size) : null;
      const linked: WorkRecord['linked'] = {};
      let isLinkMoved = false;
      for (const [asset, link] of Object.entries(record.linked)) {
        const to = await now(link.ref, link.size);
        linked[asset] = to ? { ...link, ref: to } : link;
        isLinkMoved ||= !!to;
      }
      if (!own && !isLinkMoved) return null;
      if (own && id !== but) found++;
      return {
        record: {
          ...record,
          linked,
          ...(own && source.kind === 'file'
            ? { source: { ...source, ref: own } }
            : {}),
        },
      };
    }).catch(() => {});
  }
  if (isOpenMoved) saveOpenWorks();
  await forgetUnusedRefs([...Object.keys(moved), ...Object.values(moved)]);
  return found;
}

/** Has the works follow photos whose folder moved. Returns how to stop. */
export function startWorksFollowing(): () => void {
  whenPhotosMoved(follow);
  return () => whenPhotosMoved(null);
}
