import { isOtherVersion, NEWER_VERSION } from '@photo/doc';

import { translate } from '../../../shared/i18n';

/** What to tell when another version of the app wrote what didn't open; null when that isn't why. */
export function versionProblem(error: unknown): string | null {
  if (!isOtherVersion(error)) return null;
  return error.message === NEWER_VERSION
    ? translate(
        'It was saved by a newer version of the app. Update the app to open it.',
      )
    : translate(
        "It was saved by an earlier version of the app, which this one doesn't read.",
      );
}
