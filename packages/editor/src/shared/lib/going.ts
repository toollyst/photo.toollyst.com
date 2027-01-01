import { toast } from '@photo/ui/components/toast';

import { translate } from '../i18n';
import { holdingLeave } from './leave-holds';
import { notSavedSaid } from './not-saved';

const isAborted = (error: unknown, signal: AbortSignal) =>
  signal.aborted ||
  (error instanceof DOMException && error.name === 'AbortError');

/** Does what takes long, saying how far it is with Stop; null when it was stopped, or failed and was told. */
export async function going<Result>(
  title: string,
  failed: string,
  work: (how: {
    signal: AbortSignal;
    onDone: (done: number, total: number) => void;
  }) => Promise<Result>,
): Promise<Result | null> {
  const stop = new AbortController();
  const { signal } = stop;
  const busy = toast.add({
    type: 'loading',
    title,
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  let told = 0;
  try {
    const result = await holdingLeave('export', () =>
      work({
        signal,
        onDone: (done, total) => {
          const at = performance.now();
          if (at - told < 100) return;
          told = at;
          toast.update(busy, {
            title,
            description: translate('{done} of {total}', { done, total }),
          });
        },
      }),
    );
    toast.close(busy);
    return result;
  } catch (error) {
    toast.close(busy);
    if (!isAborted(error, signal)) {
      toast.add({
        type: 'error',
        title: failed,
        description:
          notSavedSaid(error) ??
          translate(error instanceof Error ? error.message : String(error)),
        timeout: 0,
      });
    }
    return null;
  }
}
