import { isAnswerKey } from '@photo/doc';

import { files } from '../../../shared/platform';
import type { WorkRecord } from '../model/types';
import { markChanged } from './list-file';
import { readWorkAsset, readWorkRecordOf } from './repository';
import { isTable, keepTable, letTableGo } from './tables';

/*
 * A work with every file of it, as it is carried to another device or kept
 * under another id: what its folder holds beside its record, by the path
 * there, the color tables it is drawn with among its assets.
 */

const dirOf = (id: string) => `works/${id}`;
const ALONE = ['document.json', 'snapshots.json', 'thumb', 'small'];

/** A name no folder is left by. */
const isName = (name: string) =>
  name !== '.' && name !== '..' && /^[^/\\\0]+$/.test(name);

/** Which files the work may have. */
export function workPaths(record: WorkRecord): string[] {
  return [
    ...ALONE,
    ...record.assets.filter(isName).map((id) => `assets/${id}`),
    ...(record.answers?.files ?? [])
      .filter(isAnswerKey)
      .map((key) => `answers/${key}`),
    ...(record.history?.files ?? []).map((name) => `history/${name}`),
  ];
}

const assetAt = (path: string) =>
  path.startsWith('assets/') ? path.slice('assets/'.length) : null;

/** The files the work has. */
export async function readWholeWork(
  record: WorkRecord,
): Promise<Map<string, Blob>> {
  const found = await Promise.all(
    workPaths(record).map(async (path): Promise<[string, Blob][]> => {
      const asset = assetAt(path);
      const file =
        asset && isTable(asset)
          ? await readWorkAsset(record.id, asset)
          : await files().read(`${dirOf(record.id)}/${path}`);
      // An answer there was no room for is an empty one.
      return file && (file.size || !path.startsWith('answers/'))
        ? [[path, file]]
        : [];
    }),
  );
  return new Map(found.flat());
}

/**
 * Keeps a work with these files, in place of the one of its id. What it is
 * drawn with comes first and its record last, so stopped anywhere it is
 * the one before, or this one; what only the one before had goes after.
 */
export async function writeWholeWork(
  record: WorkRecord,
  has: ReadonlyMap<string, Blob>,
): Promise<void> {
  const dir = dirOf(record.id);
  const before = await readWorkRecordOf(record.id);
  const paths = new Set(workPaths(record));
  const later = ['history/', 'document.json', 'snapshots.json', 'thumb'];
  const order = (path: string) =>
    later.findIndex((each) => path.startsWith(each));
  for (const [path, file] of [...has]
    .filter(([path]) => paths.has(path))
    .sort(([a], [b]) => order(a) - order(b))) {
    const asset = assetAt(path);
    if (asset && isTable(asset)) await keepTable(asset, file, record.id);
    else await files().write(`${dir}/${path}`, file);
  }
  await markChanged(record.id);
  await files().write(`${dir}/work.json`, JSON.stringify(record));
  if (!before) return;
  for (const path of workPaths(before)) {
    // The photo's small copy is the same photo's still.
    if ((has.has(path) && paths.has(path)) || path === 'small') continue;
    await files().remove(`${dir}/${path}`);
    const asset = assetAt(path);
    if (asset && isTable(asset)) await letTableGo(asset, record.id);
  }
}
