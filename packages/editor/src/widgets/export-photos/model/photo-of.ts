import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { notSavedSaid } from '../../../shared/lib/not-saved';
import { nameOf } from './export';
import { targetOf } from './targets';

/** What went wrong, as it is told. */
export const why = (error: unknown) =>
  notSavedSaid(error) ??
  translate(error instanceof Error ? error.message : String(error));

/** A photo's pixels; which one it was is told when it can't be read. */
export const photoOf: typeof targetOf = (id) =>
  targetOf(id).catch((error: unknown) => {
    throw new Error(
      translate('{name}: {why}', {
        name: shortenMiddle(nameOf(id), 28) || translate('A photo'),
        why: why(error),
      }),
    );
  });
