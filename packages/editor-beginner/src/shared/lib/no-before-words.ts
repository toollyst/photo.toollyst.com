import type { Translate } from '@photo/editor';

import type { NoBefore } from '../model/stage/before';

/** Why a moment of the photo can't be put on it as it is now. */
export function noBeforeWords(why: NoBefore, t: Translate): string {
  switch (why) {
    case 'moved':
      return t(
        'Can’t be shown: the photo was bent since, so what is on it has no place there now.',
      );
    case 'judged':
      return t(
        'Can’t be shown: what fits the photo by looking at it would fit that one another way.',
      );
    case 'unkept':
      return t('Can’t be shown: what a model drew of it isn’t kept.');
    default:
      return t('Can’t be shown: this device couldn’t draw it.');
  }
}
