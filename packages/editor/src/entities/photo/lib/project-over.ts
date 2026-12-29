import type { PhotoRef } from '@photo/platform';

import { photoSources } from '../../../shared/platform';
import {
  assetOrigins,
  forgetAssetOrigin,
  setAssetOrigin,
} from '../model/assets';
import { factsOf, photoOrigin, setPhotoOrigin } from '../model/origins';
import { usePhotoStore } from '../model/store';
import { refOf } from './remembered';

/*
 * A project saved over a file others came from: the open photos and the
 * assets that were read from it, and the works that refer to it, are to be
 * found in the file as it is now. What it no longer has, whoever still
 * uses it keeps, as no file has it any more.
 */

export type ProjectOver = {
  /** Whether a reference is to the file saved over. */
  isOver: (ref: PhotoRef) => boolean;
  /** The photo saved. */
  photoId: string;
  /** Whether the file's own photo is still the one that was in it. */
  isIts: boolean;
  /** The other photos in it: each open one's id in the file. */
  photos: ReadonlyMap<string, string>;
  /** The assets in it: each one's id in the file. */
  assets: ReadonlyMap<string, string>;
};

/** Whoever keeps works: told before a project is saved over a file, and after. */
type Keeper = {
  before: (over: ProjectOver) => Promise<void>;
  after: (over: ProjectOver, lost: readonly string[]) => Promise<void>;
};

let keeper: Keeper | null = null;

export function keepWorksOver(next: Keeper | null) {
  keeper = next;
}

/** What comes before a file is saved over: the works that aren't open take what it is about to lose. */
export async function beforeSavedOver(over: ProjectOver) {
  await keeper?.before(over);
}

/** The file is saved over: what is open refers to it as it is now. */
export async function savedOver(over: ProjectOver) {
  const { isOver, photoId, isIts, photos, assets } = over;
  const stamp = (ref: PhotoRef) =>
    photoSources()
      .stamp(ref)
      .catch(() => null);
  for (const { id } of Object.values(usePhotoStore.getState().photos)) {
    const origin = photoOrigin(id);
    if (origin?.kind !== 'file') continue;
    const ref = await refOf(origin);
    if (!ref || !isOver(ref)) continue;
    const { file } = origin;
    const now = (await stamp(ref)) ?? undefined;
    const inProject = photos.get(id);
    // Its own photo opened twice: either is it.
    const isOwn = id === photoId || (isIts && !origin.inProject);
    if (isOwn) setPhotoOrigin(id, { kind: 'file', file, ref, now });
    else if (inProject) {
      setPhotoOrigin(id, { kind: 'file', file, ref, now, inProject });
    } else {
      setPhotoOrigin(id, {
        kind: 'made',
        asset: crypto.randomUUID(),
        merged: null,
        file: (await factsOf(origin)) ?? null,
      });
    }
  }
  const lost: string[] = [];
  for (const [id, origin] of assetOrigins()) {
    const ref = await refOf(origin);
    if (!ref || !isOver(ref)) continue;
    const kept = assets.get(id);
    if (kept) {
      const now = (await stamp(ref)) ?? undefined;
      const part = { kind: 'project' as const, id: kept };
      setAssetOrigin(id, { file: origin.file, ref, now, part });
    } else {
      forgetAssetOrigin(id);
      lost.push(id);
    }
  }
  await keeper?.after(over, lost);
}
