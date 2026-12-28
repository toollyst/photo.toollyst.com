import { type CullReason, type CullRules, cullPhotos } from '@photo/doc';
import { readForCulling, translate } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { startLook, useLook } from '../../../shared/model/look';

/*
 * Looking for photos that may be set aside: closed eyes, soft focus. The
 * app only finds them and says why; each is looked at, and marked by the
 * person. What was read is nowhere kept, and Home's list says nothing of it.
 */

/** Reads the photos while the person goes on, says how far it is with Stop, then what stood out. */
export async function searchPhotos(ids: readonly string[], rules: CullRules) {
  const stop = new AbortController();
  const said = (done: number) => ({
    title: translate('Looking through the photos…'),
    description: translate('{done} of {total}', { done, total: ids.length }),
  });
  const busy = toast.add({
    type: 'loading',
    ...said(0),
    timeout: 0,
    actionProps: {
      children: translate('Stop'),
      onClick: () => stop.abort(),
    },
  });
  try {
    let told = 0;
    const { readings, failed } = await readForCulling({
      ids,
      faces: rules.eyes !== false,
      signal: stop.signal,
      onRead: (done) => {
        const now = performance.now();
        if (now - told < 100) return;
        told = now;
        toast.update(busy, said(done));
      },
    });
    toast.close(busy);
    const { reject } = cullPhotos(readings, rules);
    const why = new Map(reject.map(({ id, reasons }) => [id, reasons]));
    tell(
      ids.filter((id) => why.has(id)),
      Object.fromEntries(why),
      Object.keys(readings).length,
      failed.length,
    );
  } catch {
    toast.close(busy);
    toast.add({
      type: 'error',
      title: translate('The photos couldn’t be looked through'),
      description: translate('Try again.'),
    });
  }
}

/** What stood out, ready to be looked at one by one. */
function tell(
  found: readonly string[],
  why: Readonly<Record<string, readonly CullReason[]>>,
  read: number,
  failed: number,
) {
  const unread = failed
    ? translate('{count} couldn’t be read.', { count: failed })
    : null;
  if (!found.length) {
    toast.add({
      type: 'success',
      title: translate('Nothing stood out in {count} photos', { count: read }),
      ...(unread ? { description: unread } : {}),
    });
    return;
  }
  const notice = toast.add({
    type: 'info',
    title:
      found.length === 1
        ? translate('1 photo may be set aside')
        : translate('{count} photos may be set aside', { count: found.length }),
    description: [
      translate('Nothing is marked. Look at each and decide.'),
      ...(unread ? [unread] : []),
    ].join(' '),
    // It waits for the person, who may be doing something else.
    timeout: 0,
    actionProps: {
      children: translate('Look at them'),
      onClick: () => {
        toast.close(notice);
        useLook.setState({ set: null });
        startLook(found, [], found[0], why);
      },
    },
  });
}
