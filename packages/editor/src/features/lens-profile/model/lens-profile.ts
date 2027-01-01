import { foundBy, type ProfileAmounts, setLensProfile } from '@photo/doc';
import { joinLensDatabases, measuredOn } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  isRawPhoto,
  photoFileSays,
  photoLensSaid,
  photoRawLens,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import {
  type FoundProfile,
  findProfile,
  type LensPlaces,
  type PhotoTaken,
  type ProfileProblem,
  searchLenses,
} from '../lib/find';
import { lensDatabase } from './lens-data';
import { ownLenses } from './own-lenses';

/*
 * Lightroom's Enable Profile Corrections: a photo's lens found in lensfun's
 * database (by its file's camera and lens, or a lens named) and put on the
 * photo's own Lens correction, one undo.
 */

const places = async (): Promise<LensPlaces> => ({
  own: joinLensDatabases((await ownLenses()).map(({ data }) => data)),
  files: lensDatabase,
});

async function takenOf(photoId: string): Promise<PhotoTaken> {
  const file = await photoFileSays(photoId);
  const said = await photoLensSaid(photoId);
  if (!isRawPhoto(photoId)) return { file, raw: false, ...said };
  const { lens, half, done } = await photoRawLens(photoId);
  const source = usePhotoStore.getState().photos[photoId]?.source;
  const reach = source ? Math.hypot(source.width, source.height) / 2 : 0;
  return {
    file,
    raw: true,
    ...said,
    inRaw: done,
    told:
      lens &&
      measuredOn(
        { name: '', ...lens },
        half && reach ? half / reach : 1,
        said.turn,
      ),
  };
}

/** The profile of a photo's lens (`lens` names one in place of its file's). */
export async function photoLensProfile(
  photoId: string,
  lens?: string,
): Promise<FoundProfile | ProfileProblem> {
  return findProfile(await takenOf(photoId), await places(), lens);
}

/** Lenses the database has like `words` (or like the photo's own), best first. */
export async function findLensProfiles(
  photoId: string | null,
  words = '',
  most = 10,
): Promise<string[]> {
  return searchLenses(
    photoId ? await takenOf(photoId) : { file: null, raw: false },
    await places(),
    words,
    most,
  );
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
  usePhotoStore.getState().edit(photoId, (photo, others) =>
    foundBy(
      setLensProfile(photo, found.profile, amounts, others),
      // Named by hand it is that lens; else each photo's own.
      lens ? null : { find: 'lens', ...amounts },
    ),
  );
  return found.lens;
}
