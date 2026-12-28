import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { leftOf } from '../lib/words';
import type { Edits } from './edits';
import type { PasteHow } from './made';
import { pasteEdits } from './paste';
import { tellPasted } from './tell';

/** Puts edits on photos, saying how far it is with Stop, then what came of it with one Undo. */
export async function runPaste(
  edits: Edits,
  ids: readonly string[],
  how: PasteHow,
): Promise<void> {
  const stop = new AbortController();
  const said = (done: number) => ({
    title: translate('Pasting edits…'),
    description: translate('{done} of {total}', { done, total: ids.length }),
  });
  const busy = toast.add({
    type: 'loading',
    ...said(0),
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  let told = 0;
  const pasted = await holdingLeave('bake', () =>
    pasteEdits(edits, ids, how, {
      signal: stop.signal,
      onDone: (done) => {
        // As often as anyone reads.
        const now = performance.now();
        if (now - told < 100) return;
        told = now;
        toast.update(busy, said(done));
      },
    }),
  );
  toast.close(busy);
  const { changed, failed } = pasted;
  const count = changed.length;
  const notes = [
    failed.length === 1
      ? translate('1 photo couldn’t be read.')
      : failed.length
        ? translate('{count} photos couldn’t be read.', {
            count: failed.length,
          })
        : null,
    count ? leftOf(edits, how.parts, translate) : null,
  ].filter(Boolean);
  tellPasted(pasted, {
    title:
      count === 0
        ? translate('No photo changed')
        : count === 1
          ? translate('Edits pasted on 1 photo')
          : translate('Edits pasted on {count} photos', { count }),
    ...(notes.length ? { description: notes.join(' ') } : {}),
  });
}
