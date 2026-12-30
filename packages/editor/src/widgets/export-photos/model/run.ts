import { toast } from '@photo/ui/components/toast';

import { exportedWords } from '../../../features/download-image';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { saveFolders } from '../../../shared/platform';
import {
  type Exported,
  type ExportFailure,
  type ExportPlan,
  ExportStopped,
  type ExportTo,
  exportFiles,
} from './export';

/** How many of those that failed are told one by one. */
const TOLD = 3;

/** Which photos gave nothing, and why, the first few of them. */
function failedWords(failed: readonly ExportFailure[]): string {
  const said = failed.slice(0, TOLD).map(({ name, why }) =>
    translate('{name}: {why}', {
      name: name ? shortenMiddle(name, 28) : translate('A photo'),
      why: translate(why),
    }),
  );
  if (failed.length > TOLD) {
    said.push(translate('And {count} more.', { count: failed.length - TOLD }));
  }
  return said.join(' ');
}

const filesWords = (count: number) =>
  count === 1
    ? translate('1 file exported')
    : translate('{count} files exported', { count });

const leftOut = (count: number) =>
  count === 1
    ? translate('1 photo was left out: its file is there already.')
    : count
      ? translate(
          '{count} photos were left out: their files are there already.',
          { count },
        )
      : '';

/** Says what came of it, with a way to the files. `skipped`: what is said of those left out. */
export function tellExported(
  to: ExportTo,
  exported: Exported,
  skipped = leftOut(exported.skipped),
) {
  const { files, entries, first, share } = exported;
  if (!files && !exported.skipped) return;
  const words = [skipped, exportedWords(entries) ?? ''].filter(Boolean);
  const folders = saveFolders();
  const show =
    to.kind === 'folder' && folders?.show && files
      ? () => void folders.show?.(to.folder, first)
      : undefined;
  toast.add({
    type: words.length ? 'info' : 'success',
    title: share
      ? files === 1
        ? translate('1 file is ready')
        : translate('{count} files are ready', { count: files })
      : filesWords(files),
    description:
      [
        to.kind === 'folder'
          ? translate('In {folder}.', {
              folder: shortenMiddle(to.folder.name, 40),
            })
          : '',
        ...words,
      ]
        .filter(Boolean)
        .join(' ') || undefined,
    // What is ready waits to be shared.
    timeout: share ? 0 : 10_000,
    ...(share || show
      ? {
          actionProps: {
            children: share ? translate('Share') : translate('Show'),
            onClick: share
              ? () => void share().catch(() => {})
              : () => show?.(),
          },
        }
      : {}),
  });
}

/**
 * Exports photos, saying how far it is with Stop, then what came of it;
 * and of those that gave no file, which and why, with a way to do only
 * them again.
 */
export async function runExport(plan: ExportPlan): Promise<Exported | null> {
  const { ids } = plan;
  const stop = new AbortController();
  const now = (done: number) => ({
    title: translate('Exporting…'),
    description: translate('{done} of {total}', { done, total: ids.length }),
  });
  const busy = toast.add({
    type: 'loading',
    ...now(0),
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  let told = 0;
  let exported: Exported;
  try {
    exported = await holdingLeave('export', () =>
      exportFiles(plan, {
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
  } catch (error) {
    toast.close(busy);
    const till = error instanceof ExportStopped ? error.exported : null;
    toast.add({
      type: 'error',
      title: translate('Couldn’t go on exporting'),
      description: [
        translate(error instanceof Error ? error.message : String(error)),
        till?.files ? `${filesWords(till.files)}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      timeout: 0,
    });
    return till;
  }
  toast.close(busy);
  tellExported(plan.to, exported);
  const { failed } = exported;
  if (failed.length) {
    const again = toast.add({
      type: 'error',
      title:
        failed.length === 1
          ? translate('1 photo wasn’t exported')
          : translate('{count} photos weren’t exported', {
              count: failed.length,
            }),
      description: failedWords(failed),
      timeout: 0,
      actionProps: {
        children: translate('Try again'),
        onClick: () => {
          toast.close(again);
          const places =
            plan.places ?? new Map(ids.map((id, place) => [id, place]));
          void runExport({
            ...plan,
            ids: failed.map(({ id }) => id),
            places,
          });
        },
      },
    });
  }
  return exported;
}
