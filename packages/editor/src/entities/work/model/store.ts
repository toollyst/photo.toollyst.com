import { create } from 'zustand';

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
  if (work?.thumbUrl) URL.revokeObjectURL(work.thumbUrl);
};

/** Reads the kept works again (Home opening, the window coming back). */
export async function loadWorks(): Promise<Work[]> {
  let records: WorkRecord[] = [];
  try {
    records = await listWorkRecords();
  } catch {
    // Nothing readable on this device.
  }
  const works = await Promise.all(
    records.map(async (record) => {
      const thumb = record.thumb
        ? await readWorkThumb(record.id).catch(() => null)
        : null;
      return workOf(record, thumb ? URL.createObjectURL(thumb) : null);
    }),
  );
  for (const work of useWorksStore.getState().works ?? []) release(work);
  useWorksStore.setState({ works });
  return works;
}

/**
 * Puts a saved work in the list, in place of what it was. `thumb` is its
 * new thumbnail; without one it keeps the one it shows.
 */
export function putWork(record: WorkRecord, thumb?: Blob) {
  const { works } = useWorksStore.getState();
  if (!works) return;
  const before = works.find((work) => work.id === record.id);
  let thumbUrl = before?.thumbUrl ?? null;
  if (thumb) {
    release(before);
    thumbUrl = URL.createObjectURL(thumb);
  }
  const next = [
    workOf(record, thumbUrl),
    ...works.filter((work) => work.id !== record.id),
  ].sort(byEdited);
  useWorksStore.setState({ works: next });
}

/** Takes a forgotten work off the list. */
export function dropWork(id: string) {
  const { works } = useWorksStore.getState();
  if (!works) return;
  release(works.find((work) => work.id === id));
  useWorksStore.setState({ works: works.filter((work) => work.id !== id) });
}
