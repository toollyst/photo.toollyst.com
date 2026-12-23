import { isOtherVersion, NEWER_VERSION } from '@photo/doc';

import { NO_ROOM } from '../../../entities/photo';
import { translate } from '../../../shared/i18n';

/** What to tell when another version of the app wrote what didn't open, or the disk has no room for it; null when neither is why. */
export function versionProblem(error: unknown): string | null {
  if (error instanceof Error && error.message === NO_ROOM) {
    return translate(NO_ROOM);
  }
  if (!isOtherVersion(error)) return null;
  return error.message === NEWER_VERSION
    ? translate(
        'It was saved by a newer version of the app. Update the app to open it.',
      )
    : translate(
        "It was saved by an earlier version of the app, which this one doesn't read.",
      );
}
