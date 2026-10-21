import {
  type FileMetadata,
  type ProfileAmounts,
  setLensProfile,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { photoOrigin, usePhotoStore } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { fileMetadata } from '../../../shared/lib/file-metadata';
import {
  type FoundProfile,
  findProfile,
  type ProfileProblem,
  searchLenses,
} from '../lib/find';

/*
 * Lightroom's Enable Profile Corrections: a photo's lens found in lensfun's
 * database (by its file's camera and lens, or a lens named) and put on the
 * photo's own Lens correction, one undo.
 */

/** What the photo's file says, when it was opened from a file. */
async function fileOf(photoId: string): Promise<FileMetadata | null> {
  const origin = photoOrigin(photoId);
  return origin?.kind === 'file' ? fileMetadata(origin.file) : null;
}

/** The profile of a photo's lens (`lens` names one in place of its file's). */
export async function photoLensProfile(
  photoId: string,
  lens?: string,
): Promise<FoundProfile | ProfileProblem> {
  return findProfile(await fileOf(photoId), lens);
}

/** Lenses the database has like `words` (or like the photo's own), best first. */
export async function findLensProfiles(
  photoId: string | null,
  words = '',
  most = 10,
): Promise<string[]> {
  return searchLenses(photoId ? await fileOf(photoId) : null, words, most);
}

/** Why a photo has no profile, in words. */
export const profileProblemText = (problem: ProfileProblem) =>
  problem === 'offline'
    ? translate(
        'The lens profiles did not load. Check the connection and try again.',
      )
    : problem === 'unknown-lens'
      ? translate(
          'The photo’s file doesn’t say which lens took it. Choose the lens.',
        )
      : translate('There is no profile for this lens yet.');

/**
 * Turns on the photo's lens profile (the lens its file says, or `lens`)
 * with how much of its distortion and vignetting to undo; `off` takes it
 * off. The lens found, or null when nothing changed (a toast says why).
 */
export async function applyLensProfile(
  photoId: string,
  options: ProfileAmounts & { lens?: string; off?: boolean } = {},
): Promise<string | null> {
  const { lens, off, ...amounts } = options;
  if (off) {
    const done = usePhotoStore
      .getState()
      .edit(photoId, (photo, others) =>
        setLensProfile(photo, null, amounts, others),
      );
    return done ? '' : null;
  }
  const found = await photoLensProfile(photoId, lens);
  if (typeof found === 'string') {
    toast.add({
      type: 'error',
      title: translate('No lens profile'),
      description: profileProblemText(found),
    });
    return null;
  }
  usePhotoStore
    .getState()
    .edit(photoId, (photo, others) =>
      setLensProfile(photo, found.profile, amounts, others),
    );
  return found.lens;
}
