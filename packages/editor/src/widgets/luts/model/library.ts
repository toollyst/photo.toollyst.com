import { inPickedFolder } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';

import {
  importLuts,
  type LutImport,
  letGoOfLuts,
  loadLuts,
  removeLuts,
  restoreLuts,
  tieLut,
  useLutLibrary,
} from '../../../entities/lut';
import { forgetUnusedRefs } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { pickFiles } from '../../../shared/lib/pick-files';

/*
 * What the person does with the LUTs they keep: puts files and folders in,
 * takes LUTs out, finds the file of one that moved. Each says what came of
 * it; the library itself is `entities/lut`.
 */

/** How long putting files in may take before it says so. */
const SLOW_MS = 400;
/** As many names as a notice holds. */
const NAMED = 5;

const problem = (error: unknown) =>
  error instanceof Error ? translate(error.message) : '';

/** Lets go for good of LUTs that were taken out. */
async function letGo(ids: Iterable<string>) {
  await forgetUnusedRefs(await letGoOfLuts(ids));
}

let first = true;

/**
 * Reads the library, once a visit. LUTs taken out before the app went are
 * let go: the notice that could bring them back is gone too.
 */
export async function loadLutLibrary() {
  await loadLuts();
  if (!first) return;
  first = false;
  const { index } = useLutLibrary.getState();
  if (index?.gone.length) {
    void letGo(index.gone.map(({ id }) => id)).catch(() => {});
  }
}

/** Why files weren't read: the names, by what is wrong with them. */
function saidOf(failed: LutImport['failed']): string {
  const by = new Map<string, string[]>();
  for (const { name, why } of failed.slice(0, NAMED)) {
    by.set(why, [...(by.get(why) ?? []), shortenMiddle(name)]);
  }
  const said = [...by].map(
    ([why, names]) => `${names.join(', ')}: ${translate(why)}`,
  );
  const more = failed.length - NAMED;
  if (more > 0) said.push(translate('And {count} more.', { count: more }));
  return said.join(' ');
}

const addedTitle = (count: number) =>
  count === 1
    ? translate('1 LUT added')
    : translate('{count} LUTs added', { count });

/** Says what putting files in came to, in one notice. */
function tell({ luts, added, failed, stopped }: LutImport) {
  if (failed.length) {
    toast.add({
      type: added ? 'warning' : 'error',
      title: added
        ? translate('{count} LUTs added, {failed} not read', {
            count: added,
            failed: failed.length,
          })
        : failed.length === 1
          ? translate('Couldn’t read {name}', {
              name: shortenMiddle(failed[0].name),
            })
          : translate('Couldn’t read {count} files', { count: failed.length }),
      description:
        failed.length === 1 && !added
          ? translate(failed[0].why)
          : saidOf(failed),
      timeout: 10_000,
    });
    return;
  }
  toast.add({
    type: stopped && !added ? 'info' : 'success',
    title: added
      ? addedTitle(added)
      : stopped
        ? translate('No LUTs were added')
        : translate('These LUTs are in already'),
    ...(stopped
      ? { description: translate('The rest were not put in.') }
      : added && luts.length > added
        ? { description: translate('The others were in already.') }
        : {}),
  });
}

/**
 * Puts files among the LUTs the person keeps: how many are read shows while
 * it takes, with Stop, which leaves those that are in. Says what came of it.
 */
export async function addLuts(files: readonly File[]): Promise<void> {
  if (!files.length) return;
  const stop = new AbortController();
  let done = 0;
  let busy: string | null = null;
  const said = () => ({
    title: translate('Adding LUTs…'),
    description: translate('{done} of {total}', {
      done,
      total: files.length,
    }),
  });
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      ...said(),
      timeout: 0,
      actionProps: {
        children: translate('Stop'),
        onClick: () => stop.abort(),
      },
    });
  }, SLOW_MS);
  const over = () => {
    clearTimeout(slow);
    if (busy) toast.close(busy);
    busy = null;
  };
  stop.signal.addEventListener('abort', over, { once: true });
  try {
    await loadLutLibrary();
    const result = await importLuts(files, {
      signal: stop.signal,
      onProgress: (count) => {
        done = count;
        if (busy) toast.update(busy, said());
      },
    });
    over();
    tell(result);
    void forgetUnusedRefs(result.loose).catch(() => {});
  } catch (error) {
    over();
    toast.add({
      type: 'error',
      title: translate('Couldn’t keep the LUTs'),
      description: problem(error),
    });
  }
}

const EXTENSIONS = ['.cube'];

/** Asks for LUT files and puts them in. */
export async function addLutFiles() {
  await addLuts(await pickFiles({ accept: '.cube', multiple: true }));
}

/**
 * Asks for a folder and puts the LUTs in it and its subfolders in. By the
 * page's own folder input: it alone says where in the folder each file was,
 * which is the group it goes to.
 */
export async function addLutFolder() {
  const files = await pickFiles({ accept: '', multiple: true, folder: true });
  if (!files.length) return;
  const luts = files.filter((file) =>
    inPickedFolder(file.webkitRelativePath, {
      extensions: EXTENSIONS,
      subfolders: true,
    }),
  );
  if (luts.length) return addLuts(luts);
  toast.add({
    type: 'info',
    title: translate('There are no LUTs in this folder'),
    description: translate('A LUT is a .cube file.'),
  });
}

/** Takes LUTs out of the library: a notice brings them back, stars and all, until it goes. */
export async function takeLutsOut(ids: readonly string[], name: string) {
  let back = false;
  await removeLuts(ids).catch(() => {});
  const notice = toast.add({
    title:
      ids.length === 1
        ? translate('{name} was taken off the list', {
            name: shortenMiddle(name),
          })
        : translate('{count} LUTs were taken off the list', {
            count: ids.length,
          }),
    description: translate(
      'The files stay where they are, and photos keep their colors.',
    ),
    actionProps: {
      children: translate('Undo'),
      onClick: () => {
        back = true;
        void restoreLuts(ids).catch(() => {});
        toast.close(notice);
      },
    },
    onClose: () => {
      if (!back) void letGo(ids).catch(() => {});
    },
  });
}

/** Asks for the file of a LUT that isn't where it was; whether it is found. */
export async function findLutFile(id: string): Promise<boolean> {
  const [file] = await pickFiles({ accept: '.cube', multiple: false });
  if (!file) return false;
  try {
    const loose = await tieLut(id, file);
    void forgetUnusedRefs(loose).catch(() => {});
    return true;
  } catch (error) {
    toast.add({
      type: 'error',
      title: translate('Couldn’t read {name}', {
        name: shortenMiddle(file.name),
      }),
      description: problem(error),
    });
    return false;
  }
}
