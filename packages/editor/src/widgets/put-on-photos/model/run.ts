import { toast } from '@photo/ui/components/toast';

import type { KeptAction } from '../../../entities/action';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { leftOf, passedBy } from '../lib/words';
import type { Edits } from './edits';
import { type PasteHow, pasteMaking } from './made';
import type { Making } from './making';
import { type Pasted, putOnPhotos } from './paste';
import { actionMaking } from './played';
import { tellPasted } from './tell';

/** What is said of it: while it goes on, once it is done, and what there is to add. */
type Said = {
  busy: string;
  done: (count: number) => string;
  notes: (pasted: Pasted) => string | null;
};

/**
 * Puts it on photos, saying how far it is with Stop, then what came of it
 * with one Undo; and of those that couldn't be read, a way to try only them
 * again.
 */
async function runOn(making: Making, ids: readonly string[], said: Said) {
  const stop = new AbortController();
  const now = (done: number) => ({
    title: said.busy,
    description: translate('{done} of {total}', { done, total: ids.length }),
  });
  const busy = toast.add({
    type: 'loading',
    ...now(0),
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  let told = 0;
  const pasted = await holdingLeave('bake', () =>
    putOnPhotos(making, ids, {
      signal: stop.signal,
      onDone: (done) => {
        // As often as anyone reads.
        const at = performance.now();
        if (at - told < 100) return;
        told = at;
        toast.update(busy, now(done));
      },
    }),
  );
  toast.close(busy);
  const { changed, failed } = pasted;
  const description = said.notes(pasted) ?? undefined;
  if (changed.length || !failed.length) {
    tellPasted(pasted, {
      title: changed.length
        ? said.done(changed.length)
        : translate('No photo changed'),
      description,
    });
  }
  if (!failed.length) return;
  const again = toast.add({
    type: 'error',
    title:
      failed.length === 1
        ? translate('1 photo couldn’t be read')
        : translate('{count} photos couldn’t be read', {
            count: failed.length,
          }),
    description: translate(
      'They are as they were. Their files may have moved, or the disk isn’t connected.',
    ),
    timeout: 0,
    actionProps: {
      children: translate('Try again'),
      onClick: () => {
        toast.close(again);
        void runOn(making, failed, said);
      },
    },
  });
}

/** Puts one photo's edits, or a preset, on photos. */
export const runPaste = (edits: Edits, ids: readonly string[], how: PasteHow) =>
  runOn(pasteMaking(edits, how), ids, {
    busy: translate('Pasting edits…'),
    done: (count) =>
      count === 1
        ? translate('Edits pasted on 1 photo')
        : translate('Edits pasted on {count} photos', { count }),
    notes: ({ changed }) =>
      changed.length ? leftOf(edits, how.parts, translate) : null,
  });

/** Plays an action on photos. */
export const runAction = (kept: KeptAction, ids: readonly string[]) =>
  runOn(actionMaking(kept), ids, {
    busy: translate('Playing {name}…', {
      name: shortenMiddle(kept.action.name, 28),
    }),
    done: (count) =>
      count === 1
        ? translate('Played on 1 photo')
        : translate('Played on {count} photos', { count }),
    notes: ({ skipped }) => passedBy(skipped, translate),
  });
