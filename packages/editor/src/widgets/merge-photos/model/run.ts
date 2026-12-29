import type { HowFar } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { showPhoto } from '../../../features/open-photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { type MergeAsked, type MergedPhoto, mergePhotos } from './merge';
import type { NotMerged } from './shots';

/** How many of those left out are told one by one. */
const TOLD = 3;

/** Which photos aren't in it and why, the first few of them. */
export function leftOutWords(leftOut: readonly NotMerged[]): string {
  const said = leftOut.slice(0, TOLD).map(({ name, why }) =>
    translate('{name}: {why}', {
      name: name ? shortenMiddle(name, 28) : translate('A photo'),
      why: translate(why ?? ''),
    }),
  );
  if (leftOut.length > TOLD) {
    said.push(translate('And {count} more.', { count: leftOut.length - TOLD }));
  }
  return said.join(' ');
}

function tell({ id, name, leftOut }: MergedPhoto) {
  const told = toast.add({
    type: leftOut.length ? 'info' : 'success',
    title: translate('Merged into {name}', { name: shortenMiddle(name, 32) }),
    description: leftOut.length
      ? translate('Left out: {photos}', { photos: leftOutWords(leftOut) })
      : undefined,
    timeout: leftOut.length ? 0 : 10_000,
    actionProps: {
      children: translate('Open'),
      onClick: () => {
        toast.close(told);
        showPhoto(id);
      },
    },
  });
}

/** Merges photos, saying how far it is with Stop, then what came of it. */
export async function runMerge(
  ids: readonly string[],
  asked: MergeAsked,
): Promise<MergedPhoto | null> {
  const stop = new AbortController();
  const { signal } = stop;
  const title = translate('Merging photos…');
  const busy = toast.add({
    type: 'loading',
    title,
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  let told = 0;
  const say = (description: string) => {
    const at = performance.now();
    if (at - told < 100) return;
    told = at;
    toast.update(busy, { title, description });
  };
  const far = ({ message, done, total }: HowFar) => {
    const what = translate(message);
    say(
      total
        ? translate('{what} {percent}%', {
            what,
            percent: Math.round((100 * (done ?? 0)) / total),
          })
        : what,
    );
  };
  try {
    const merged = await holdingLeave('export', () =>
      mergePhotos(ids, asked, {
        signal,
        onRead: (done, total) =>
          say(
            translate('Reading the photos… {done} of {total}', { done, total }),
          ),
        onFar: far,
      }),
    );
    toast.close(busy);
    tell(merged);
    return merged;
  } catch (error) {
    toast.close(busy);
    if (!signal.aborted) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t merge the photos'),
        description: translate(
          error instanceof Error ? error.message : String(error),
        ),
        timeout: 0,
      });
    }
    return null;
  }
}
