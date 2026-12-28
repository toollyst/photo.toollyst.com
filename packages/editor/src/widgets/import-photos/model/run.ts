import { toast } from '@photo/ui/components/toast';

import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import {
  type ImportOptions,
  type ImportResult,
  importPhotos,
} from './import-photos';

/*
 * An import the person asked for, while they go on with something else: a
 * notice says how far it is and stops it, and what came of it at the end.
 */

/** As many names as a notice holds. */
const NAMED = 5;

const importedTitle = (count: number) =>
  count === 1
    ? translate('1 photo imported')
    : translate('{count} photos imported', { count });

function tell({ imported, duplicates, failed, stopped }: ImportResult) {
  const said: string[] = [];
  if (stopped === 'device') {
    said.push(
      translate('{device} may be out of space. The rest did not come in.', {
        device: translate(deviceTitle()),
      }),
    );
  } else if (stopped) said.push(translate('The rest did not come in.'));
  if (duplicates.length) {
    said.push(
      duplicates.length === 1
        ? translate('1 was here already.')
        : translate('{count} were here already.', { count: duplicates.length }),
    );
  }
  if (failed.length) {
    const names = failed.slice(0, NAMED).map((name) => shortenMiddle(name));
    said.push(translate('Couldn’t read {names}.', { names: names.join(', ') }));
    if (failed.length > NAMED) {
      said.push(
        translate('And {count} more.', { count: failed.length - NAMED }),
      );
    }
  }
  toast.add({
    type:
      stopped === 'device'
        ? 'error'
        : failed.length
          ? 'warning'
          : imported.length
            ? 'success'
            : 'info',
    title: imported.length
      ? importedTitle(imported.length)
      : translate('No photos were imported'),
    ...(said.length ? { description: said.join(' ') } : {}),
    ...(failed.length || stopped ? { timeout: 10_000 } : {}),
  });
}

/** Brings the photos in, saying how far it is with Stop, then what came of it. */
export async function runImport(
  files: readonly File[],
  options: Omit<ImportOptions, 'signal' | 'onProgress'>,
): Promise<void> {
  const stop = new AbortController();
  const said = (done: number) => ({
    title: translate('Importing photos…'),
    description: translate('{done} of {total}', { done, total: files.length }),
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
    const result = await importPhotos(files, {
      ...options,
      signal: stop.signal,
      onProgress: (done) => {
        // Hundreds a second at best: as often as anyone reads.
        const now = performance.now();
        if (now - told < 100) return;
        told = now;
        toast.update(busy, said(done));
      },
    });
    toast.close(busy);
    tell(result);
  } catch (error) {
    toast.close(busy);
    toast.add({
      type: 'error',
      title: translate('Couldn’t import the photos'),
      description:
        error instanceof Error ? translate(error.message) : undefined,
    });
  }
}
