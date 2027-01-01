import type { ExportSettings } from '@photo/doc';
import type { SaveFolder } from '@photo/platform';

import { usePhotoStore, versionNamed } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import {
  type ExportEntry,
  type ExportHow,
  pdfOf,
  photoFiles,
  pictureMark,
} from '../../../features/download-image';
import { notSavedSaid } from '../../../shared/lib/not-saved';
import { createZip } from '../../../shared/lib/zip';
import { saveFolders, saver } from '../../../shared/platform';
import { targetOf } from './targets';

/** What is done with a file whose name is in the folder already. */
export type Existing = 'rename' | 'replace' | 'skip';

/** One way the photos are made into files, in a folder of its own when it isn't the only one. */
export type ExportRun = { name: string; settings: ExportSettings };

/** Where the files go: a folder the person picked, the downloads (several as a ZIP), or the share sheet (the downloads where there is none for them). */
export type ExportTo =
  | { kind: 'folder'; folder: SaveFolder; existing: Existing }
  | { kind: 'download' }
  | { kind: 'share' };

export type ExportPlan = {
  ids: readonly string[];
  /** Each photo's place among all of them, where these are some that are done again: their numbers stay. */
  places?: ReadonlyMap<string, number>;
  runs: readonly ExportRun[];
  to: ExportTo;
  /** Files of the folder that are other photos', by their paths: none of these takes the name of one. */
  others?: readonly string[];
};

/** A photo that gave no file, and why. */
export type ExportFailure = { id: string; name: string; why: string };

export type Exported = {
  /** Files that are there now, whole. */
  files: number;
  /** Those each photo made, by their paths: one PDF of several is none of theirs. */
  made: ReadonlyMap<string, readonly string[]>;
  /** Photos left out: their files are there already. */
  skipped: number;
  failed: ExportFailure[];
  /** The first file of a folder, to show. */
  first?: string;
  /** Hands the files to the system's share sheet: a press of the person's own opens it. */
  share?: () => Promise<void>;
  /** What isn't quite as asked of those made. */
  entries: Pick<ExportEntry, 'asked' | 'note' | 'smaller'>[];
};

/** A name a folder can have: the preset's, what no system takes left out. */
export const folderName = (name: string) =>
  name
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '-')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 80) || 'Export';

/** What a photo is called, open or not. */
export const nameOf = (id: string) =>
  usePhotoStore.getState().photos[id]?.name ??
  versionNamed(id)?.name ??
  useWorksStore.getState().works?.find((work) => work.id === id)?.name ??
  '';

export const messageOf = (error: unknown) =>
  notSavedSaid(error) ??
  (error instanceof Error ? error.message : String(error));

/** The names, in small letters, of those of these paths that are in the folder itself (null) or the one in it. */
const inFolder = (paths: readonly string[], inside: string | null) =>
  paths.flatMap((path) => {
    const at = path.lastIndexOf('/');
    const folder = at < 0 ? null : path.slice(0, at);
    return folder === inside ? path.slice(at + 1).toLowerCase() : [];
  });

/** Where files are put one after another, and what is done once the last one is. */
type Sink = {
  /** The names there already, in a run's folder. */
  taken: (inside: string | null) => Promise<string[]>;
  put: (path: string, blob: Blob) => Promise<void>;
  /** Hands over what was put, where it isn't there yet: whether it is now, and what shares it, on a press of its own. */
  finish: () => Promise<Pick<Exported, 'share'> & { isThere: boolean }>;
};

/** `zip`: what several are called as one. */
export function sinkFor(to: ExportTo, zip = 'photos.zip'): Sink {
  if (to.kind === 'folder') {
    const folders = saveFolders();
    if (!folders) throw new Error('This device can’t write in a folder.');
    return {
      taken: (inside) => folders.names(to.folder, inside ?? undefined),
      put: (path, blob) => folders.write(to.folder, path, blob),
      finish: async () => ({ isThere: true }),
    };
  }
  const files: { name: string; blob: Blob }[] = [];
  return {
    taken: async () => [],
    put: async (name, blob) => void files.push({ name, blob }),
    async finish() {
      const [first] = files;
      if (!first) return { isThere: false };
      const last = (path: string) => path.split('/').at(-1) ?? path;
      if (to.kind === 'share') {
        const shared = files.map(
          ({ name, blob }) => new File([blob], last(name), { type: blob.type }),
        );
        if (saver().canShare(shared)) {
          return { isThere: true, share: () => saver().share(shared) };
        }
      }
      const isThere = await (files.length === 1
        ? saver().save(first.blob, last(first.name))
        : saver().save(await createZip(files), zip));
      return { isThere };
    },
  };
}

/**
 * Makes the photos' files one photo after another, each put where it goes
 * before the next is held: a hundred take no more memory than one. A photo
 * that can't be made is told and the others go on; what the device can't
 * write (a full disk) ends it. `signal` ends it too: what is there is whole.
 * `onDone` hears how many photos are done.
 */
export async function exportFiles(
  { ids, runs, to, places, others = [] }: ExportPlan,
  {
    onDone,
    signal,
  }: { onDone?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<Exported> {
  const sink = sinkFor(to);
  const existing = to.kind === 'folder' ? to.existing : 'rename';
  const several = ids.length > 1;
  const made = await Promise.all(
    runs.map(async ({ name, settings }) => {
      const inside = runs.length > 1 ? folderName(name) : null;
      const taken = new Set(
        (await sink.taken(inside)).map((each) => each.toLowerCase()),
      );
      return {
        settings,
        inside,
        taken,
        // One that is there takes a name of its own only when that is asked.
        used: new Set([
          ...(existing === 'rename' ? taken : []),
          ...inFolder(others, inside),
        ]),
        mark: await pictureMark(settings),
        /** Those that become one PDF. */
        pages: [] as ExportEntry[],
      };
    }),
  );
  const paths = new Map<string, string[]>();
  const exported: Exported = {
    files: 0,
    made: paths,
    skipped: 0,
    failed: [],
    entries: [],
  };
  const put = async (
    inside: string | null,
    name: string,
    blob: Blob,
    id?: string,
  ) => {
    const path = inside ? `${inside}/${name}` : name;
    await sink.put(path, blob);
    exported.files++;
    exported.first ??= path;
    if (id !== undefined) paths.set(id, [...(paths.get(id) ?? []), path]);
  };
  /** The files of the photo before are put as the next one is made. */
  let writing: Promise<void> = Promise.resolve();
  let broken: unknown;
  const wait = async () => {
    await writing;
    if (broken) throw broken;
  };
  for (const [index, id] of ids.entries()) {
    if (signal?.aborted) break;
    try {
      const target = await targetOf(id);
      let all: ExportEntry[][];
      try {
        all = await photoFiles(
          target,
          made.map(({ settings, mark, used }) => {
            const how: ExportHow = {
              index: places?.get(id) ?? index,
              mark,
              used,
              several,
            };
            return { settings, how };
          }),
        );
      } finally {
        target.close();
      }
      await wait();
      if (signal?.aborted) break;
      writing = (async () => {
        let isSkipped = false;
        for (const [i, entries] of all.entries()) {
          const { inside, taken, settings, pages } = made[i];
          exported.entries.push(
            ...entries.map(({ asked, note, smaller }) => ({
              asked,
              note,
              smaller,
            })),
          );
          if (settings.format === 'pdf') {
            pages.push(...entries);
            continue;
          }
          for (const { name, blob } of entries) {
            if (existing === 'skip' && taken.has(name.toLowerCase())) {
              isSkipped = true;
            } else await put(inside, name, blob, id);
          }
        }
        if (isSkipped) exported.skipped++;
        onDone?.(index + 1);
      })().catch((error) => {
        broken = error;
      });
    } catch (error) {
      if (broken) break;
      exported.failed.push({ id, name: nameOf(id), why: messageOf(error) });
      onDone?.(index + 1);
    }
  }
  await writing;
  if (!broken && !signal?.aborted) {
    try {
      for (const { settings, pages, inside, used, taken } of made) {
        if (!pages.length) continue;
        const { name, blob } = await pdfOf(pages, settings, used);
        if (existing === 'skip' && taken.has(name.toLowerCase())) {
          exported.skipped = ids.length;
        } else await put(inside, name, blob);
      }
    } catch (error) {
      broken = error;
    }
  }
  if (!signal?.aborted && !broken) {
    try {
      const { isThere, share } = await sink.finish();
      exported.share = share;
      // No place was chosen for them.
      if (!isThere) exported.files = 0;
    } catch (error) {
      broken = error;
    }
  }
  // What goes over in one file at the end isn't there before it has.
  if ((signal?.aborted || broken) && to.kind !== 'folder') exported.files = 0;
  if (broken) throw new ExportStopped(messageOf(broken), exported);
  return exported;
}

/** An export the device ended (its disk is full, the folder is gone): what came of it till then. */
export class ExportStopped extends Error {
  constructor(
    why: string,
    readonly exported: Exported,
  ) {
    super(why);
    this.name = 'ExportStopped';
  }
}
