/** Why a file couldn't be written where the person chose. */
export type NotSavedWhy = 'full' | 'gone' | 'refused' | 'other';

/** The system's own names for it: Node's codes (which cross to the window in an error's words) and the browser's. */
const NAMES: [NotSavedWhy, RegExp][] = [
  ['full', /\b(ENOSPC|EDQUOT|QuotaExceededError)\b/],
  ['gone', /\b(ENOENT|ENOTDIR|NotFoundError)\b/],
  [
    'refused',
    /\b(EACCES|EPERM|EROFS|EBUSY|NotAllowedError|NoModificationAllowedError|SecurityError)\b/,
  ],
];

const WORDS: Record<NotSavedWhy, string> = {
  full: 'The disk is full.',
  gone: 'The folder is not there any more.',
  refused: 'The system doesn’t let files be written there.',
  other: 'The file couldn’t be written.',
};

/** A file the device couldn't write, and why, however its system says so. */
export class NotSaved extends Error {
  readonly why: NotSavedWhy;

  constructor(error: unknown) {
    const said =
      error instanceof Error ? `${error.name}: ${error.message}` : `${error}`;
    const why = NAMES.find(([, name]) => name.test(said))?.[0] ?? 'other';
    super(WORDS[why], { cause: error });
    this.name = 'NotSaved';
    this.why = why;
  }
}
