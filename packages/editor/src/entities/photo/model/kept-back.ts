import type { KeptBack } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import { msg, translate } from '../../../shared/i18n';

/*
 * Says that a lock kept a layer as it was (`doc`'s `withinLocks`), whatever
 * was done to it: once while the hand goes on trying.
 */

const SAID: Record<KeptBack['what'], [title: string, how: string]> = {
  all: [
    msg('This layer is locked'),
    msg('Unlock it in the layer’s menu to change it.'),
  ],
  place: [
    msg('The place of this layer is locked'),
    msg('Unlock it in the layer’s menu to move it.'),
  ],
  content: [
    msg('What is on this layer is locked'),
    msg('Unlock it in the layer’s menu to change it.'),
  ],
  clear: [
    msg('The clear parts of this layer are locked'),
    msg('Unlock it in the layer’s menu to change it.'),
  ],
};

/** A drag tries at every move of it. */
const QUIET = 4000;
let last = { key: '', at: Number.NEGATIVE_INFINITY };

export function sayKeptBack({ ids, what }: KeptBack) {
  const key = `${what} ${ids.join()}`;
  const now = Date.now();
  const again = key === last.key && now - last.at < QUIET;
  last = { key, at: now };
  if (again) return;
  const [title, description] = SAID[what];
  toast.add({
    type: 'info',
    title: translate(title),
    description: translate(description),
    timeout: QUIET,
  });
}
