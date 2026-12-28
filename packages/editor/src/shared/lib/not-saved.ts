import { NotSaved, type NotSavedWhy } from '@photo/platform';

import { msg, translate } from '../i18n';

const WORDS: Record<NotSavedWhy, string> = {
  full: msg('The disk is full.'),
  gone: msg('The folder is not there any more.'),
  refused: msg('The system doesn’t let files be written there.'),
  other: msg('The file couldn’t be written.'),
};

/** Why a file isn't where the person chose, when that is what went wrong; null for any other error. */
export const notSavedSaid = (error: unknown): string | null =>
  error instanceof NotSaved ? translate(WORDS[error.why]) : null;
