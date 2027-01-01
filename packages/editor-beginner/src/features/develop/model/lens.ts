import { keptLensOf, LENS_TOOL } from '@photo/doc';
import {
  type FoundProfile,
  findLensProfiles,
  type ProfileProblem,
  photoLensProfile,
  pickLensFiles,
  usePhotoStore,
} from '@photo/editor';
import { create } from 'zustand';

import { setOwn } from '../../../shared/model/own-values';
import { startsOf } from '../lib/groups';

/*
 * The photo's lens: its profile looked for by what the file says, or
 * picked by name where it isn't said, right where its switch is.
 */

type Finding = {
  photoId: string;
  /** Looked for, or its name asked for. */
  stage: 'finding' | 'asking';
  /** Why its name is asked for; null when a person wants another. */
  why: ProfileProblem | null;
};

export const useLensFinding = create<{ now: Finding | null }>(() => ({
  now: null,
}));

const say = (now: Finding | null) => useLensFinding.setState({ now });

const put = (photoId: string, profile: FoundProfile['profile']) =>
  setOwn(photoId, LENS_TOOL, { profile }, { starts: startsOf(LENS_TOOL) });

const keptBy = (photoId: string) => {
  const photo = usePhotoStore.getState().photos[photoId];
  return photo ? keptLensOf(photo) : null;
};

/** Turns the photo's lens profile on: the one it had, or by what its file says, or by the lens named; asks for the name when it isn't found. */
export async function findLens(photoId: string, lens?: string) {
  const kept = lens === undefined ? keptBy(photoId) : null;
  if (kept) {
    say(null);
    const { off, ...profile } = kept;
    put(photoId, profile);
    return;
  }
  const mine: Finding = { photoId, stage: 'finding', why: null };
  say(mine);
  const found = await photoLensProfile(photoId, lens);
  if (useLensFinding.getState().now !== mine) return;
  if (typeof found === 'string') {
    say({ photoId, stage: 'asking', why: found });
    return;
  }
  put(photoId, found.profile);
  say(null);
}

/** Its switch, off: the lens is as it was, and which it was is kept with the photo, as it may have been picked by hand. */
export function dropLens(photoId: string) {
  say(null);
  const kept = keptBy(photoId);
  if (kept) put(photoId, { ...kept, off: true });
}

/** What the camera undid of the lens is undone again all the same: a person sees it isn't straight. */
export function undoAnyway(photoId: string) {
  const kept = keptBy(photoId);
  if (!kept) return;
  const { done, ...profile } = kept;
  put(photoId, profile);
}

/** Lens profile files are picked, and a lone lens in them is put on the photo. */
export async function addLensFiles(photoId: string) {
  const added = await pickLensFiles();
  if (added?.names.length === 1) await findLens(photoId, added.names[0]);
}

/** Another lens is to be picked by its name. */
export const askLens = (photoId: string) =>
  say({ photoId, stage: 'asking', why: null });

export const leaveLens = () => say(null);

/** As many as the list shows; more words find fewer. */
const MOST = 40;

/** The lenses whose names are like `words`, or like the photo's own. Rejects when the list isn't there. */
export const lensesLike = (photoId: string, words: string) =>
  findLensProfiles(photoId, words, MOST);
