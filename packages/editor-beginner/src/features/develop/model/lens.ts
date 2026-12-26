import { LENS_TOOL, lensProfileOf } from '@photo/doc';
import {
  type FoundProfile,
  findLensProfiles,
  type ProfileProblem,
  photoLensProfile,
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

const put = (photoId: string, profile: FoundProfile['profile'] | null) =>
  setOwn(photoId, LENS_TOOL, { profile }, { starts: startsOf(LENS_TOOL) });

/** What each photo's profile was when it was turned off here, to turn it on again: the lens may have been picked by hand. */
const turnedOff = new Map<string, FoundProfile['profile']>();

/** Turns the photo's lens profile on: the one it had, or by what its file says, or by the lens named; asks for the name when it isn't found. */
export async function findLens(photoId: string, lens?: string) {
  const had = lens === undefined ? turnedOff.get(photoId) : undefined;
  if (had) {
    say(null);
    put(photoId, had);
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

/** Its switch, off: the lens is as it was. */
export function dropLens(photoId: string) {
  say(null);
  const photo = usePhotoStore.getState().photos[photoId];
  const profile = photo && lensProfileOf(photo);
  if (profile) turnedOff.set(photoId, profile);
  put(photoId, null);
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
