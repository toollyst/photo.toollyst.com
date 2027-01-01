import type { SliceFile } from '@photo/doc';
import { toast } from '@photo/ui/components/toast';

import {
  type NotDrawn,
  notDrawnSaid,
  usePhotoStore,
} from '../../../entities/photo';
import {
  makeSlices,
  slicesTold,
  slicesZip,
} from '../../../features/download-image';
import { translate } from '../../../shared/i18n';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { type Exported, type ExportTo, messageOf, sinkFor } from './export';
import { tellExported } from './run';

/** A name nothing in the folder has: "Logo-2.png" beside a "Logo.png". */
function freeName(name: string, taken: ReadonlySet<string>) {
  const dot = name.lastIndexOf('.');
  let free = name;
  for (let n = 2; taken.has(free.toLowerCase()); n++) {
    free = `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
  }
  return free;
}

/**
 * Saves slices of an open photo (these, else all) where asked, each file
 * put there before the next picture is drawn, saying how far it is with
 * Stop; then what came of it.
 */
export async function saveSlices(
  photoId: string,
  which: readonly string[] | undefined,
  to: ExportTo,
): Promise<void> {
  const stop = new AbortController();
  const now = (done: number, files?: readonly SliceFile[]) => ({
    title: translate('Exporting…'),
    description: files
      ? translate('{done} of {total}', { done, total: files.length })
      : undefined,
  });
  const busy = toast.add({
    type: 'loading',
    ...now(0),
    timeout: 0,
    actionProps: { children: translate('Stop'), onClick: () => stop.abort() },
  });
  const exported: Exported = {
    files: 0,
    made: new Map(),
    skipped: 0,
    failed: [],
    entries: [],
  };
  try {
    await holdingLeave('export', async () => {
      await usePhotoStore.getState().computePhoto(photoId);
      const photo = usePhotoStore.getState().photos[photoId];
      if (!photo) return;
      const notIn: NotDrawn[] = [];
      const missing = (layers: NotDrawn[]) => void notIn.push(...layers);
      const files = await slicesTold(photo, which, missing);
      const sink = sinkFor(to, slicesZip(photo));
      const taken = new Set(
        (await sink.taken(null)).map((name) => name.toLowerCase()),
      );
      const existing = to.kind === 'folder' ? to.existing : 'replace';
      let done = 0;
      for await (const { file, blob } of makeSlices(photo, files, missing)) {
        if (stop.signal.aborted) break;
        const isThere = taken.has(file.name.toLowerCase());
        if (isThere && existing === 'skip') exported.skipped++;
        else {
          const name =
            isThere && existing === 'rename'
              ? freeName(file.name, taken)
              : file.name;
          taken.add(name.toLowerCase());
          await sink.put(name, blob);
          exported.files++;
          exported.first ??= name;
        }
        done++;
        toast.update(busy, now(done, files));
      }
      if (stop.signal.aborted) {
        // What goes over in one file at the end isn't there before it has.
        if (to.kind !== 'folder') exported.files = 0;
      } else {
        const { isThere, share } = await sink.finish();
        exported.share = share;
        if (!isThere) exported.files = 0;
      }
      const smaller = notDrawnSaid(notIn);
      if (smaller) exported.entries.push({ smaller: [smaller] });
    });
  } catch (error) {
    toast.close(busy);
    toast.add({
      type: 'error',
      title: translate('Couldn’t save the slices'),
      description: translate(messageOf(error)),
      timeout: 0,
    });
    return;
  }
  toast.close(busy);
  tellExported(
    to,
    exported,
    exported.skipped === 1
      ? translate('1 file was left out: it is there already.')
      : exported.skipped
        ? translate('{count} files were left out: they are there already.', {
            count: exported.skipped,
          })
        : '',
  );
}
