import type { SaveFolder } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';

import { showPhoto } from '../../../features/open-photo';
import { asOne, type MadeFiles } from '../../../features/print-photos';
import { msg, translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { holdingLeave } from '../../../shared/lib/leave-holds';
import { saveFolders, saver } from '../../../shared/platform';
import { collagePhotos } from './collage';
import { folderName } from './export';
import { type KindId, kindOf, type PageSettings } from './page-kinds';
import { photoOf, why } from './photo-of';
import { printOnPaper } from './print-paper';

const isAborted = (error: unknown, signal: AbortSignal) =>
  signal.aborted ||
  (error instanceof DOMException && error.name === 'AbortError');

/** Does what takes long, saying how far it is with Stop; null when it was stopped, or failed and was told. */
async function going<Result>(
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
        description: why(error),
        timeout: 0,
      });
    }
    return null;
  }
}

/** Tells that they are there, and what isn't as asked. */
function tell(
  { smaller }: Pick<MadeFiles, 'smaller'>,
  title: string,
  show?: () => void,
  label = msg('Show'),
) {
  toast.add({
    type: smaller ? 'info' : 'success',
    title,
    description: smaller?.said,
    timeout: 10_000,
    ...(show
      ? { actionProps: { children: translate(label), onClick: show } }
      : {}),
  });
}

/** A folder's name none of the files there are in: "Our trip", "Our trip 2" … */
async function freeFolder(to: SaveFolder, name: string, first: string) {
  const folders = saveFolders();
  const base = folderName(name);
  for (let n = 1; ; n++) {
    const inside = n > 1 ? `${base} ${n}` : base;
    const there = (await folders?.names(to, inside)) ?? [];
    if (!there.includes(first)) return inside;
  }
}

export type PagesPlan<Id extends KindId = KindId> = {
  id: Id;
  ids: readonly string[];
  settings: PageSettings[Id];
  music?: Blob;
};

/**
 * Makes the files and saves them: one where the person says, several in a
 * folder they pick (in one of its own), or a ZIP where a page can't write
 * in one. Call it on a click: a folder is asked for first.
 */
export async function savePages<Id extends KindId>(
  { id, ids, settings, music }: PagesPlan<Id>,
  isSeveral: boolean,
) {
  const folders = isSeveral ? saveFolders() : undefined;
  const to = folders ? await folders.pick() : undefined;
  if (to === null) return;
  await going(
    translate('Making the pages…'),
    translate('Couldn’t make it'),
    async (how) => {
      const made = await kindOf(id).files(
        ids,
        settings,
        { photoOf, ...how },
        music,
      );
      const { files } = made;
      if (!to || !folders) {
        const { name, blob } = await asOne(made);
        if (await saver().save(blob, name)) {
          tell(made, translate('{name} is saved', { name: shorten(name) }));
        }
        return;
      }
      const inside = await freeFolder(
        to,
        made.name,
        files[0].name.split('/').at(-1) ?? '',
      );
      for (const { name, blob } of files) {
        how.signal.throwIfAborted();
        await folders.write(to, `${inside}/${name}`, blob);
      }
      tell(
        made,
        files.length === 1
          ? translate('1 file is in {folder}', { folder: shorten(inside) })
          : translate('{count} files are in {folder}', {
              count: files.length,
              folder: shorten(inside),
            }),
        folders.show &&
          (() => void folders.show?.(to, `${inside}/${files[0].name}`)),
      );
    },
  );
}

/** Makes a collage into a new photo, or one a picture, put where the person is. */
export const openCollage = ({ ids, settings }: PagesPlan<'collage'>) =>
  going(
    translate('Making the pages…'),
    translate('Couldn’t make it'),
    async (how) => {
      const { photos, smaller } = await collagePhotos(ids, settings, how);
      const [first] = photos;
      tell(
        { smaller },
        photos.length === 1
          ? translate('{name} is a new photo', { name: shorten(first.name) })
          : translate('{count} new photos were made', {
              count: photos.length,
            }),
        () => showPhoto(first.id),
        msg('Open'),
      );
    },
  );

const shorten = (name: string) => shortenMiddle(name, 40);

/** Sends the pages to the system's print dialog. */
export const printPages = ({ ids, settings }: PagesPlan<'print'>) =>
  going(
    translate('Getting the pages ready…'),
    translate('Couldn’t print'),
    (how) => printOnPaper(ids, settings, { photoOf, ...how }),
  );
