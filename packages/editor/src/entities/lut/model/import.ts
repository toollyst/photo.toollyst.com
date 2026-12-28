import {
  isLutStopped,
  type ReadLut,
  type ReadLutOptions,
  renderEngine,
} from '@photo/engine';
import { byPath } from '@photo/platform';

import { checkLutSize, lutName } from '../../../shared/lib/lut-file';
import { photoSources } from '../../../shared/platform';
import {
  changeLut,
  changeLutsSoon,
  dropTables,
  keptLut,
  keptLuts,
  loadLuts,
  saveLuts,
} from './store';
import { keepTables } from './tables';
import type { KeptLut, LutGroup } from './types';

/*
 * Putting `.cube` files in the library: each a LUT of its own, by its
 * file's name, in a group for the folder it was in. Only where a file is is
 * kept, and the small table worked out from it; a file the device can't
 * find again has its table kept whole.
 *
 * A file that is there already is that LUT, its star kept, in two cases
 * alone: it is where that one's file is, or it has the same folders, name
 * and table as one whose file is gone from where it was (its folder was
 * moved, or the device never knew). Any other is another LUT, whatever its
 * name; a folder with none of one that is there is another folder.
 */

export type LutImport = {
  /** The LUTs of the files that were read, new or there already, in their order. */
  luts: KeptLut[];
  /** How many are new. */
  added: number;
  /** Files that aren't LUTs, and why. */
  failed: { name: string; why: string }[];
  /** Whether it was stopped before the last. */
  stopped: boolean;
  /** References the library doesn't need any more, for the caller to let go of. */
  loose: string[];
};

export type ImportLutsOptions = {
  signal?: AbortSignal;
  /** How many of the files were read. */
  onProgress?: (done: number, total: number) => void;
  /** How a file is read, when not by the engine's worker: it was read already. */
  read?: (file: File, options: ReadLutOptions) => Promise<ReadLut>;
};

/** A file to read: where it was in the folder picked, and where it is. */
type Given = { file: File; name: string; path: string; ref: string | null };

/** What was read of one. */
type Found = Given & { read: ReadLut };

/** The folders a file was in, from the one picked down; empty when it was picked itself. */
export const folderPath = (file: File) =>
  file.webkitRelativePath.split('/').slice(0, -1).join(' / ');

/** Whether a file is still where it was; one the device can't tell of may be. */
const isThere = (ref: string) =>
  photoSources()
    .has(ref)
    .catch(() => true);

/** The LUT there already that this file is, if one. */
async function sameLut({ name, path, ref, read }: Found) {
  const byRef = ref && keptLuts().find((lut) => lut.ref === ref);
  if (byRef) return byRef;
  for (const lut of keptLuts()) {
    if (lut.path !== path || lut.name !== name || lut.table !== read.asset) {
      continue;
    }
    // Nothing says where one of them is; or it is no longer where it was.
    if (!ref || !lut.ref || !(await isThere(lut.ref))) return lut;
  }
  return undefined;
}

/** Files put in one after another: a folder is told apart from what is there. */
let turn: Promise<unknown> = Promise.resolve();

export async function importLuts(
  files: readonly File[],
  options: ImportLutsOptions = {},
): Promise<LutImport> {
  await loadLuts();
  const work = () => importAll(files, options);
  // Files on their own go to one place: nothing to wait for.
  if (files.every((file) => !folderPath(file))) return work();
  const run = turn.then(work);
  turn = run.catch(() => {});
  return run;
}

async function importAll(
  files: readonly File[],
  { signal, onProgress, read = renderEngine.readLut }: ImportLutsOptions,
): Promise<LutImport> {
  const done: LutImport = {
    luts: [],
    added: 0,
    failed: [],
    stopped: false,
    loose: [],
  };
  let count = 0;
  onProgress?.(0, files.length);
  const folders = new Map<string, File[]>();
  for (const file of [...files].sort((a, b) =>
    byPath(a.webkitRelativePath || a.name, b.webkitRelativePath || b.name),
  )) {
    const path = folderPath(file);
    folders.set(path, [...(folders.get(path) ?? []), file]);
  }

  /** One file read; null when it is no LUT. Throws when it was stopped. */
  const readOne = async (given: Given): Promise<Found | null> => {
    const { file, ref } = given;
    try {
      checkLutSize(file);
      const table = await read(file, {
        whole: !ref,
        signal,
      });
      return { ...given, read: table };
    } catch (error) {
      if (isLutStopped(error)) throw error;
      done.failed.push({
        name: file.name,
        why: error instanceof Error ? error.message : String(error),
      });
      if (ref) done.loose.push(ref);
      return null;
    } finally {
      count += 1;
      onProgress?.(count, files.length);
    }
  };

  /** Puts one that was read in the library: a new LUT of `group`, or the one it is. */
  const put = async (
    { name, ref, read: table }: Found,
    same: KeptLut | undefined,
    group: LutGroup,
  ) => {
    await keepTables({ ...table, table: ref ? undefined : table.table });
    const title = table.title || undefined;
    const before = same && keptLut(same.id);
    const lut: KeptLut = before
      ? {
          ...before,
          title,
          table: table.asset,
          ref: ref ?? before.ref,
          // Put in on its own once, its folder says more of it.
          ...(before.path ? {} : { path: group.path, copy: group.copy }),
        }
      : {
          id: crypto.randomUUID(),
          name,
          title,
          path: group.path,
          copy: group.copy,
          table: table.asset,
          ref,
          at: Math.max(0, ...keptLuts().map(({ at }) => at)) + 1,
        };
    changeLutsSoon((index) => ({
      ...index,
      luts: before
        ? index.luts.map((each) => (each.id === lut.id ? lut : each))
        : [...index.luts, lut],
    }));
    done.luts.push(lut);
    if (!before) done.added += 1;
    else if (before.ref && before.ref !== lut.ref) done.loose.push(before.ref);
    if (before) await dropTables([before.table]);
  };

  try {
    for (const [path, inside] of folders) {
      if (signal?.aborted) break;
      const given: Given[] = await Promise.all(
        inside.map(async (file) => ({
          file,
          name: lutName(file),
          path,
          ref: await photoSources()
            .remember(file)
            .catch(() => null),
        })),
      );
      const refs = new Set(given.map(({ ref }) => ref));
      const known = keptLuts().find(
        (lut) => lut.path && lut.ref && refs.has(lut.ref),
      );
      const likely = keptLuts().filter((lut) => lut.path === path);
      /** The group the folder's files go to, once that is known. */
      let group: LutGroup | null = path ? (known ?? null) : { path };
      if (!group && !likely.length) group = { path };
      // Those of a folder there already may be it, moved: their files say.
      const mayBe = (each: Given) =>
        !group && likely.some((lut) => lut.name === each.name);
      const order = [
        ...given.filter(mayBe),
        ...given.filter((each) => !mayBe(each)),
      ];
      const held: Found[] = [];
      const release = async (into: LutGroup) => {
        group = into;
        // Stopped meanwhile, the rest wait: they are let go of below.
        while (held.length && !signal?.aborted) {
          await put(held.shift() as Found, undefined, into);
        }
      };
      let left = order.filter(mayBe).length;
      for (const [index, each] of order.entries()) {
        let found: Found | null;
        try {
          if (signal?.aborted) throw signal.reason;
          found = await readOne(each);
        } catch {
          // Stopped: what is not in the library isn't put there any more.
          done.stopped = true;
          done.loose.push(
            ...[...held, ...order.slice(index)].flatMap(({ ref }) => ref ?? []),
          );
          break;
        }
        if (found) {
          const same = await sameLut(found);
          if (same && !group) await release(same);
          if (group && !held.length) await put(found, same, group);
          else held.push(found);
        }
        left -= 1;
        // None of it is in the one there: another folder of the same path.
        if (!group && left <= 0) {
          const copies = keptLuts()
            .filter((lut) => lut.path === path)
            .map(({ copy = 1 }) => copy);
          await release({ path, copy: Math.max(...copies) + 1 });
        }
      }
      if (held.length && !done.stopped) {
        done.stopped = true;
        done.loose.push(...held.flatMap(({ ref }) => ref ?? []));
      }
      if (done.stopped) break;
    }
    if (signal?.aborted) done.stopped = true;
  } finally {
    // All of it kept before it is said to be.
    await saveLuts();
  }
  const used = new Set(keptLuts().map(({ ref }) => ref));
  done.loose = done.loose.filter((ref) => !used.has(ref));
  return done;
}

/**
 * A LUT whose file wasn't where it was, tied to the file the person found:
 * its star stays, its name and colors are that file's. The references the
 * library doesn't need any more, for the caller to let go of.
 */
export async function tieLut(id: string, file: File): Promise<string[]> {
  checkLutSize(file);
  const ref = await photoSources()
    .remember(file)
    .catch(() => null);
  const read = await renderEngine.readLut(file, { whole: !ref, first: true });
  const before = keptLut(id);
  if (!before) return ref ? [ref] : [];
  await keepTables(read);
  await changeLut(id, {
    name: lutName(file),
    title: read.title || undefined,
    table: read.asset,
    ref,
  });
  await dropTables([before.table]);
  return before.ref && before.ref !== ref ? [before.ref] : [];
}
