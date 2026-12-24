import { create } from 'zustand';

import { letGoOfUrl } from '../../../shared/lib/image';
import { settings } from '../../../shared/platform';
import { byEdited } from '../lib/record';
import { listWorkRecords, readWorkThumb } from '../lib/repository';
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

const workOf = (record: WorkRecord, thumbUrl: string | null): Work => ({
  id: record.id,
  name: record.name,
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
  editedBy: record.editedBy,
  width: record.thumb?.width ?? record.width,
  height: record.thumb?.height ?? record.height,
  thumbUrl,
  source: record.source,
  edited: record.edited,
  info: record.info,
  file: record.file,
});

const release = (work: Work | undefined) => {
  if (work?.thumbUrl) letGoOfUrl(work.thumbUrl);
};

/** A change of the list in memory. */
type Change = (works: Work[]) => Work[];

/**
 * The read of the device under way, and the changes made in memory since
 * it began: they go onto what it read, so it never drops a work saved
 * meanwhile nor brings back one removed.
 */
let reading: { done: Promise<Work[]>; since: Change[] } | null = null;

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
  const read = { done: readWorks(), since: [] as Change[] };
  reading = read;
  read.done = read.done.then((found) => {
    // A later read began: it has what this one would have shown.
    if (reading !== read) {
      for (const work of found) release(work);
      return reading?.done ?? useWorksStore.getState().works ?? [];
    }
    reading = null;
    const works = read.since.reduce((list, run) => run(list), found);
    for (const work of useWorksStore.getState().works ?? []) release(work);
    useWorksStore.setState({ works });
    return works;
  });
  return read.done;
}

async function readWorks(): Promise<Work[]> {
  let records: WorkRecord[] = [];
  try {
    records = await listWorkRecords();
  } catch {
    // Nothing readable on this device.
  }
  return Promise.all(
    records.map(async (record) => {
      const thumb = record.thumb
        ? await readWorkThumb(record.id).catch(() => null)
        : null;
      return workOf(record, thumb ? URL.createObjectURL(thumb) : null);
    }),
  );
}

/**
 * Puts a saved work in the list, in place of what it was. `thumb` is its
 * new thumbnail; without one it keeps the one it shows.
 */
export function putWork(record: WorkRecord, thumb?: Blob) {
  change((works) => {
    const before = works.find((work) => work.id === record.id);
    let thumbUrl = before?.thumbUrl ?? null;
    if (thumb) {
      release(before);
      thumbUrl = URL.createObjectURL(thumb);
    }
    return [
      workOf(record, thumbUrl),
      ...works.filter((work) => work.id !== record.id),
    ].sort(byEdited);
  });
}

/** Takes a forgotten work off the list. */
export function dropWork(id: string) {
  change((works) => {
    release(works.find((work) => work.id === id));
    return works.filter((work) => work.id !== id);
  });
}

/** Empties the list: Recent turned off, every work gone from the device. */
export function dropAllWorks() {
  change((works) => {
    for (const work of works) release(work);
    return [];
  });
  useWorksStore.setState({ works: [] });
}
