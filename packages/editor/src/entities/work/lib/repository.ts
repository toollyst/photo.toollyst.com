import type { SavedDocument } from '@photo/engine-director';

import { files } from '../../../shared/platform';
import type { WorkRecord } from '../model/types';
import { byEdited, readWorkRecord } from './record';

/*
 * Works in the device's file store (the platform's FileStore):
 *   works/<id>/work.json          the record: name, times, source, thumbnail
 *   works/<id>/document.json      the document (savedDocument)
 *   works/<id>/thumb              a small picture of the result
 *   works/<id>/assets/<asset id>  pixels its layers draw (pasted, baked)
 * Never the photo: the record refers to it. The record is written last, so
 * a work only counts once everything it names is in place.
 */

const ROOT = 'works';
const dirOf = (id: string) => `${ROOT}/${id}`;

const readJson = async (path: string): Promise<unknown> => {
  const file = await files().read(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
};

/** Every kept work's record, newest first. Damaged ones are skipped. */
export async function listWorkRecords(): Promise<WorkRecord[]> {
  const records: WorkRecord[] = [];
  for (const id of await files().folders(ROOT)) {
    const record = readWorkRecord(await readJson(`${dirOf(id)}/work.json`));
    if (record?.id === id) records.push(record);
  }
  return records.sort(byEdited);
}

export async function readWorkRecordOf(id: string): Promise<WorkRecord | null> {
  const record = readWorkRecord(await readJson(`${dirOf(id)}/work.json`));
  return record?.id === id ? record : null;
}

/** The kept document, as written: read it with engine-director's readDocument. */
export const readWorkDocument = (id: string): Promise<unknown> =>
  readJson(`${dirOf(id)}/document.json`);

export const readWorkThumb = (id: string): Promise<File | null> =>
  files().read(`${dirOf(id)}/thumb`);

export async function readWorkAsset(
  id: string,
  assetId: string,
): Promise<Blob | null> {
  const file = await files().read(`${dirOf(id)}/assets/${assetId}`);
  return file ? new Blob([file], { type: 'image/png' }) : null;
}

/**
 * Writes a work: the assets it names that aren't kept yet (`assets`, by
 * id), its document and thumbnail when given, then its record; assets the
 * record no longer names go. `kept` is what was kept before (the last
 * record's assets).
 */
export async function writeWork({
  record,
  document,
  thumb,
  assets,
  kept,
}: {
  record: WorkRecord;
  document?: SavedDocument;
  thumb?: Blob;
  assets: Map<string, Blob>;
  kept: readonly string[];
}): Promise<void> {
  const dir = dirOf(record.id);
  for (const id of record.assets) {
    const blob = assets.get(id);
    if (blob && !kept.includes(id)) {
      await files().write(`${dir}/assets/${id}`, blob);
    }
  }
  if (document) {
    await files().write(`${dir}/document.json`, JSON.stringify(document));
  }
  if (thumb) await files().write(`${dir}/thumb`, thumb);
  await files().write(`${dir}/work.json`, JSON.stringify(record));
  for (const id of kept) {
    if (!record.assets.includes(id)) {
      await files().remove(`${dir}/assets/${id}`);
    }
  }
}

export const removeWorkFiles = (id: string) => files().remove(dirOf(id));
