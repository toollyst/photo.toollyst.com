import {
  joinCollections,
  joinKeywords,
  joinPeople,
  joinStacks,
  NO_INFO,
  readSnapshots,
} from '@photo/doc';
import type { PhotoRef } from '@photo/platform';

import { copyName, usePhotoStore } from '../../../entities/photo';
import {
  changeKeptCollections,
  changeKeptKeywordList,
  changeKeptPeople,
  changeKeptStacks,
  changeSmall,
  goneWorks,
  loadSmall,
  loadWorks,
  putWorks,
  readWholeWork,
  readWorkDocument,
  readWorkRecordOf,
  readWorkSnapshots,
  type SmallCopies,
  type WorkRecord,
  worksKept,
} from '../../../entities/work';
import { keepWholeWork, worksWritten } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { photoSources } from '../../../shared/platform';
import type { PhotosFile } from '../lib/file';
import { type Side, type WhenBoth, whichWork } from '../lib/which';

/*
 * A library's file put in the library here (Lightroom's Import from
 * Another Catalog): nothing of either is lost unless the person chose so.
 * A photo that is in both is looked at closely; the collections, stacks,
 * keywords and people of both are joined.
 */

/** How many works are looked at, or written, at once. */
const AT_ONCE = 32;
/** How many come in before the list shows them. */
const SHOWN_EACH = 48;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** What the settings of a document come to, '' when nothing is done. */
function settingsOf(raw: unknown): string {
  if (!isObject(raw)) return '';
  // What is selected isn't done to it, nor which app wrote it.
  const { version: _, selection: __, ...done } = raw;
  const isNone = Object.values(done).every(
    (value) =>
      !value || (typeof value === 'object' && !Object.keys(value).length),
  );
  return isNone ? '' : JSON.stringify(done);
}

const parsed = async (file: Blob | undefined): Promise<unknown> => {
  try {
    return file ? JSON.parse(await file.text()) : null;
  } catch {
    return null;
  }
};

function snapshotsOf(raw: unknown): string {
  try {
    const all = readSnapshots(raw);
    return all.length ? JSON.stringify(all) : '';
  } catch {
    return '';
  }
}

const sideOf = (
  { name, info, updatedAt }: WorkRecord,
  document: unknown,
  snapshots: unknown,
): Side => ({
  name,
  info,
  updatedAt,
  settings: settingsOf(document),
  snapshots: snapshotsOf(snapshots),
});

/** One photo of the file, and what there is here of it. */
type Met = {
  record: WorkRecord;
  theirs: Side;
  mine: { record: WorkRecord; side: Side } | null;
  /** Nothing was done to it or said of it, and its file is a photo's here. */
  as: string | null;
};

/** What a file brings, looked at before anything is done. */
export type Look = {
  file: PhotosFile;
  met: Met[];
  count: number;
  /** Photos that are not here at all. */
  fresh: number;
  /** Photos in both, each with something the other doesn't have. */
  differ: number;
};

const fileKey = (source: {
  name: string;
  size: number | null;
  modified: number | null;
}) => JSON.stringify([source.name, source.size, source.modified]);

/** The file of a work's photo, when it is its own and is known well enough to be told from others. */
const ownFile = ({ source }: Pick<WorkRecord, 'source'>) =>
  source.kind === 'file' && !source.project && source.size !== null
    ? source
    : null;

/** Looks at what a file holds and what of it is here. */
export async function lookAtPhotosFile(
  file: PhotosFile,
  signal?: AbortSignal,
): Promise<Look> {
  await worksWritten();
  const works = await loadWorks();
  const gone = new Set(goneWorks());
  const here = new Map<string, string>();
  for (const work of works) {
    const own = ownFile(work);
    if (own && !gone.has(work.id)) here.set(fileKey(own), work.id);
  }
  const known = new Set(works.map((work) => work.id));
  const met: Met[] = [];
  const nothing: Side = {
    name: '',
    info: NO_INFO,
    updatedAt: 0,
    settings: '',
    snapshots: '',
  };
  await eachOf(file.records, AT_ONCE, async (record, index) => {
    signal?.throwIfAborted();
    const files = await file.filesOf(record.id, (path) =>
      path.endsWith('.json'),
    );
    const theirs = sideOf(
      record,
      await parsed(files.get('document.json')),
      await parsed(files.get('snapshots.json')),
    );
    const found =
      known.has(record.id) && !gone.has(record.id)
        ? await readWorkRecordOf(record.id)
        : null;
    const own = ownFile(record);
    const isBare =
      whichWork({ ...nothing, name: record.name }, theirs, 'mine').how ===
      'here';
    met[index] = {
      record,
      theirs,
      mine: found
        ? {
            record: found,
            side: sideOf(
              found,
              await readWorkDocument(found.id),
              await readWorkSnapshots(found.id).catch(() => null),
            ),
          }
        : null,
      as: (!found && own && isBare && here.get(fileKey(own))) || null,
    };
  });
  return {
    file,
    met,
    count: met.length,
    fresh: met.filter(({ mine, as }) => !mine && !as).length,
    differ: met.filter(
      ({ mine, theirs }) => mine && whichWork(mine.side, theirs, 'both').differ,
    ).length,
  };
}

export type Brought = {
  /** Photos that came, and those here that are now as they were there. */
  came: string[];
  changed: string[];
  /** Copies of those that were edited in both. */
  copies: string[];
  /** Photos that were here as they were there. */
  same: number;
  /** Photos whose files aren't on this device, or not where they were. */
  missing: string[];
  stopped: boolean;
};

/** Brings in what was looked at. Throws when this device keeps no works. */
export async function bringPhotosFile(
  { file, met }: Look,
  {
    whenBoth = 'both',
    signal,
    onDone,
  }: {
    whenBoth?: WhenBoth;
    signal?: AbortSignal;
    onDone?: (done: number) => void;
  } = {},
): Promise<Brought> {
  if (!worksKept()) {
    throw new Error(
      translate('Recent is turned off on this device: turn it on to import.'),
    );
  }
  const result: Brought = {
    came: [],
    changed: [],
    copies: [],
    same: 0,
    missing: [],
    stopped: false,
  };
  /** Where the files of photos here are, by which files they are. */
  const placed = new Map<string, PhotoRef>();
  for (const { source } of await loadWorks()) {
    const own = ownFile({ source });
    if (own?.ref) placed.set(fileKey(own), own.ref);
  }
  const gone = new Set(goneWorks());
  const here = new Map<string, string>();
  /** Photos that are another work here: what is drawn with them names that. */
  const renamed: [string, string][] = met.flatMap(({ record, as }) =>
    as ? [[record.id, as] as [string, string]] : [],
  );
  const small = new Map<string, SmallCopies[string]>();
  let waiting: { record: WorkRecord; thumb: boolean }[] = [];
  const show = () => {
    if (waiting.length) putWorks(waiting);
    waiting = [];
  };

  /** Theirs, its files found where they are on this device. */
  const settled = (
    record: WorkRecord,
    id: string,
    mine: WorkRecord | null,
  ): WorkRecord => {
    const before = new Map<string, PhotoRef>();
    for (const each of [
      ...(mine?.source.kind === 'file' ? [mine.source] : []),
      ...Object.values(mine?.linked ?? {}),
    ]) {
      if (each.ref) before.set(fileKey(each), each.ref);
    }
    const at = (from: {
      name: string;
      size: number | null;
      modified: number | null;
    }) => before.get(fileKey(from)) ?? placed.get(fileKey(from));
    const { source } = record;
    return {
      ...record,
      id,
      source:
        source.kind === 'file'
          ? {
              ...source,
              // One that couldn't be found there can be looked for here.
              ref: at(source) ?? source.ref ?? `elsewhere:${id}`,
            }
          : source,
      linked: Object.fromEntries(
        Object.entries(record.linked).map(([asset, link]) => [
          asset,
          { ...link, ref: at(link) ?? link.ref },
        ]),
      ),
    };
  };
  const named = async (path: string, blob: Blob) => {
    if (
      !renamed.length ||
      !/^(document|snapshots)\.json$|^history\//.test(path)
    ) {
      return blob;
    }
    let text = await blob.text();
    for (const [from, to] of renamed) text = text.replaceAll(from, to);
    return new Blob([text]);
  };
  const put = async (record: WorkRecord, files: ReadonlyMap<string, Blob>) => {
    if (!(await keepWholeWork(record, files))) return false;
    waiting.push({ record, thumb: files.has('thumb') });
    if (waiting.length >= SHOWN_EACH) show();
    return true;
  };
  const bring = async ({ record, theirs, mine, as }: Met) => {
    if (as) {
      here.set(record.id, as);
      result.same += 1;
      return;
    }
    // One just taken out here goes for good in a moment: this is another.
    const own = gone.has(record.id) ? crypto.randomUUID() : record.id;
    let how: ReturnType<typeof whichWork>['how'] | 'new' = mine
      ? whichWork(mine.side, theirs, whenBoth).how
      : 'new';
    here.set(record.id, own);
    if (how === 'here') {
      result.same += 1;
      return;
    }
    // An open photo stays as it is.
    if (how !== 'new' && usePhotoStore.getState().photos[own]) how = 'beside';
    const files = new Map<string, Blob>();
    for (const [path, blob] of await file.filesOf(record.id)) {
      files.set(path, await named(path, blob));
    }
    const noteSmall = (id: string) => {
      const kept = file.small[record.id];
      if (kept && files.has('small')) small.set(id, kept);
    };
    if (how === 'take, keep' && mine) {
      const copy = {
        ...mine.record,
        id: crypto.randomUUID(),
        name: copyName(mine.record.name),
      };
      if (await put(copy, await readWholeWork(mine.record))) {
        result.copies.push(copy.id);
        const kept = (await loadSmall())[own];
        if (kept) small.set(copy.id, kept);
      }
    }
    if (how !== 'beside') {
      const next = settled(record, own, mine?.record ?? null);
      if (await put(next, files)) {
        (how === 'new' ? result.came : result.changed).push(own);
        noteSmall(own);
        return;
      }
      // Opened meanwhile.
    }
    const id = crypto.randomUUID();
    const copy = {
      ...settled(record, id, mine?.record ?? null),
      name: copyName(record.name),
    };
    if (await put(copy, files)) {
      result.copies.push(id);
      noteSmall(id);
    }
  };

  let done = 0;
  try {
    await eachOf(met, AT_ONCE, async (each) => {
      if (signal?.aborted) return;
      await bring(each);
      onDone?.(++done);
    });
  } finally {
    show();
  }
  result.stopped = !!signal?.aborted;
  const { collections, stacks, keywords, people } = file.lists;
  await changeKeptCollections((have) =>
    joinCollections(have, collections, here),
  );
  await changeKeptStacks((have) => joinStacks(have, stacks, here));
  await changeKeptKeywordList((have) => joinKeywords(have, keywords));
  await changeKeptPeople((have) => joinPeople(have, people, here));
  if (small.size) {
    await changeSmall((all) => ({ ...all, ...Object.fromEntries(small) }));
  }
  const there = new Map<PhotoRef, boolean>();
  await eachOf(
    [...result.came, ...result.changed, ...result.copies],
    AT_ONCE,
    async (id) => {
      const source = (await readWorkRecordOf(id))?.source;
      if (source?.kind !== 'file' || !source.ref) return;
      const has =
        there.get(source.ref) ??
        (await photoSources()
          .has(source.ref)
          .catch(() => false));
      there.set(source.ref, has);
      if (!has) result.missing.push(id);
    },
  );
  return result;
}
