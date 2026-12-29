import type { PhotoInfo } from '@photo/doc';
import { create } from 'zustand';

import { settings } from '../../../shared/platform';
import {
  type ListedWork,
  listed,
  noteChanged,
  writeListFile,
} from '../lib/list-file';
import { byEdited } from '../lib/record';
import { keptWorkRefs as keptRefs, listWorks } from '../lib/repository';
import { forgetThumb, forgetThumbs } from './thumbs';
import type { Work, WorkRecord } from './types';

/**
 * The works Home's Recent lists, newest first: null until read from the
 * device. Kept in step as works are saved and forgotten.
 */
export const useWorksStore = create<{ works: Work[] | null }>()(() => ({
  works: null,
}));

const SETTING = 'toollyst:works';

/** Whether works are kept on this device: on unless the person turned it off. */
export function worksKept(): boolean {
  try {
    return settings().get(SETTING) !== 'off';
  } catch {
    // Storage refused: nothing can be kept anyway.
    return false;
  }
}

/**
 * Keeps works on this device, or stops (the setting only). Throws when the
 * device refuses to remember it: works would be kept again next time.
 */
export function setWorksSetting(on: boolean) {
  if (on) settings().remove(SETTING);
  else settings().set(SETTING, 'off');
}

/** How many thumbnails were put in place in this window: each a picture of its own. */
let pictures = 0;

/** Works whose last word isn't written yet, by how many are under way. */
const saying = new Map<string, number>();

/**
 * Shows what is said of works at once; each is kept as said by its own
 * save. Until `infoKept`, what an earlier save wrote doesn't show again.
 */
export function showInfo(
  ids: ReadonlySet<string>,
  say: (info: PhotoInfo, id: string) => PhotoInfo,
) {
  for (const id of ids) saying.set(id, (saying.get(id) ?? 0) + 1);
  change((works) =>
    works.map((work) =>
      ids.has(work.id) ? { ...work, info: say(work.info, work.id) } : work,
    ),
  );
}

/** What was shown of these is written, or never will be. */
export function infoKept(ids: ReadonlySet<string>) {
  for (const id of ids) {
    const left = (saying.get(id) ?? 1) - 1;
    if (left) saying.set(id, left);
    else saying.delete(id);
  }
}

const GONE = 'toollyst:works-gone';

/** Works taken off the list whose notice may still bring them back (`takeWorks`). */
export function goneWorks(): string[] {
  try {
    const list: unknown = JSON.parse(settings().get(GONE) ?? '[]');
    return Array.isArray(list)
      ? list.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Notes them, so they are gone the next time too. */
function setGone(ids: readonly string[]) {
  try {
    if (ids.length) settings().set(GONE, JSON.stringify(ids));
    else settings().remove(GONE);
  } catch {
    // The device won't remember: they show again next time.
  }
}

const workOf = (
  { record, refs, keeps, past }: ListedWork,
  picture: number | null,
): Work => ({
  id: record.id,
  name: record.name,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
  editedBy: record.editedBy,
  width: record.thumb?.width ?? record.width,
  height: record.thumb?.height ?? record.height,
  size: { width: record.width, height: record.height },
  picture,
  source: record.source,
  edited: record.edited,
  info: record.info,
  file: record.file,
  refs,
  keeps,
  past,
});

/** What the file on the device lists of the works in memory, by id. */
const kept = new Map<string, ListedWork>();

/** How long the file waits for changes to pause, and at most while they go on. */
const SETTLES_MS = 2000;
const AT_MOST_MS = 10_000;
let writing: ReturnType<typeof setTimeout> | null = null;
let waitsSince = 0;

/**
 * Writes the file that lists the works once changes pause. Until then, and
 * should it fail, the works changed say so on the device: nothing is lost.
 */
function writeSoon() {
  if (!writing) waitsSince = Date.now();
  else clearTimeout(writing);
  const left = waitsSince + AT_MOST_MS - Date.now();
  writing = setTimeout(
    () => {
      writing = null;
      const { works } = useWorksStore.getState();
      if (!works) return;
      const list = works.flatMap(({ id }) => kept.get(id) ?? []);
      void writeListFile(list).catch(() => {});
    },
    Math.max(0, Math.min(SETTLES_MS, left)),
  );
}

/** A change of the list in memory. */
type Change = (works: Work[]) => Work[];

/**
 * The read of the device under way, and the changes made in memory since
 * it began: they go onto what it read, so it never drops a work saved
 * meanwhile nor brings back one removed.
 */
let reading: {
  done: Promise<Work[]>;
  since: Change[];
  /** The works changed since. */
  changed: Set<string>;
} | null = null;

/** Changes the list in memory, and what the read under way will show. */
function change(run: Change) {
  reading?.since.push(run);
  const { works } = useWorksStore.getState();
  if (works) useWorksStore.setState({ works: run(works) });
}

/**
 * The kept works: read from the device the first time, then the list in
 * memory, which every save and removal keeps in step (this window is the
 * only one writing them).
 */
export function loadWorks(): Promise<Work[]> {
  const { works } = useWorksStore.getState();
  if (works) return Promise.resolve(works);
  return reading?.done ?? readWorksAgain();
}

/**
 * Reads the kept works from the device again: after a change there went
 * wrong half way. What changes in memory meanwhile stays.
 */
export function readWorksAgain(): Promise<Work[]> {
  const read = {
    done: Promise.resolve<Work[]>([]),
    since: [] as Change[],
    changed: new Set<string>(),
  };
  reading = read;
  read.done = readWorks();
  read.done = read.done.then((found) => {
    // A later read began: it has what this one would have shown.
    if (reading !== read) {
      return reading?.done ?? useWorksStore.getState().works ?? [];
    }
    reading = null;
    const works = read.since.reduce((list, run) => run(list), found);
    useWorksStore.setState({ works });
    return works;
  });
  return read.done;
}

async function readWorks(): Promise<Work[]> {
  try {
    const { works, read } = await listWorks();
    const found = new Set(works.map(({ record }) => record.id));
    for (const id of kept.keys()) {
      if (!found.has(id) && !reading?.changed.has(id)) kept.delete(id);
    }
    for (const each of works) {
      // One saved while this read is as it was saved.
      if (!reading?.changed.has(each.record.id)) kept.set(each.record.id, each);
    }
    // The next start reads the one file.
    if (read) writeSoon();
    const gone = new Set(goneWorks());
    for (const { record } of works) {
      if (gone.has(record.id)) taken.set(record.id, null);
    }
    return works
      .filter(({ record }) => !gone.has(record.id))
      .map((each) => workOf(each, each.record.thumb ? 0 : null));
  } catch {
    // Nothing readable on this device.
    return [];
  }
}

/**
 * Every reference the kept works hold to the person's files (RT-57); null
 * when one can't be read.
 */
export const keptWorkRefs = () =>
  keptRefs(new Map([...kept].map(([id, { refs }]) => [id, refs])));

/** Puts a saved work in the list, in place of what it was: `thumb` when its thumbnail is new. */
export function putWork(record: WorkRecord, thumb?: Blob) {
  putWorks([{ record, thumb: !!thumb }]);
}

/** Puts saved works in the list at once (`putWork`). */
export function putWorks(saved: { record: WorkRecord; thumb: boolean }[]) {
  const made = new Map(
    saved.map(({ record, thumb }) => {
      const each = listed(record);
      kept.set(record.id, each);
      reading?.changed.add(record.id);
      noteChanged(record.id);
      return [record.id, { each, picture: thumb ? ++pictures : null }];
    }),
  );
  change((works) => {
    const before = new Map<string, Work>();
    const rest = works.filter((work) => {
      if (!made.has(work.id)) return true;
      before.set(work.id, work);
      return false;
    });
    const put = [...made].map(([id, { each, picture }]) => {
      const was = before.get(id);
      const work = workOf(
        each,
        picture ?? was?.picture ?? (each.record.thumb ? 0 : null),
      );
      return was && saying.has(id) ? { ...work, info: was.info } : work;
    });
    return [...put, ...rest].sort(byEdited);
  });
  writeSoon();
}

/** Works taken off the list and still on the device, as they were there. */
const taken = new Map<string, Work | null>();

/**
 * Takes works off the list, nothing of them removed yet: `bringBack` puts
 * them there again as they were, until they are forgotten for good.
 */
export function takeWorks(ids: readonly string[]) {
  const all = new Set(ids);
  for (const work of useWorksStore.getState().works ?? []) {
    if (all.has(work.id)) taken.set(work.id, work);
  }
  setGone([...taken.keys()]);
  change((works) => works.filter((work) => !all.has(work.id)));
  writeSoon();
}

/** Puts works taken off the list back in it. */
export function bringBack(ids: readonly string[]) {
  const back = ids.flatMap((id) => taken.get(id) ?? []);
  for (const id of ids) taken.delete(id);
  setGone([...taken.keys()]);
  change((works) => {
    const here = new Set(works.map((work) => work.id));
    return [...works, ...back.filter((work) => !here.has(work.id))].sort(
      byEdited,
    );
  });
  writeSoon();
}

/** Takes a forgotten work off the list. */
export function dropWork(id: string) {
  if (taken.delete(id)) setGone([...taken.keys()]);
  kept.delete(id);
  reading?.changed.add(id);
  noteChanged(id);
  forgetThumb(id);
  change((works) => works.filter((work) => work.id !== id));
  writeSoon();
}

/** Empties the list: Recent turned off, every work gone from the device. */
export function dropAllWorks() {
  if (writing) clearTimeout(writing);
  writing = null;
  kept.clear();
  taken.clear();
  setGone([]);
  forgetThumbs();
  change(() => []);
  useWorksStore.setState({ works: [] });
}
