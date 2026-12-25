import { LUT_FILE_TYPE, readSmallLut, type SmallLut } from '@photo/engine';

import { files } from '../../../shared/platform';
import type { KeptLut } from '../model/types';

/*
 * Where the library is kept, in the device's file store:
 *   luts/index.json      each LUT (`KeptLut`): what it is called, where its
 *                        file is, its star
 *   luts/small/<table>   the small table it is looked at by, once a table
 *   luts/tables/<table>  a table whole: only of a file the device can't
 *                        find again
 * Not in `works/` or `library/`: those go when Recent is turned off. The
 * index is written after the tables it names.
 */

const ROOT = 'luts';
const INDEX = `${ROOT}/index.json`;
const smallPath = (table: string) => `${ROOT}/small/${table}`;
const tablePath = (table: string) => `${ROOT}/tables/${table}`;
/** A table's id, as `lutAsset` names it. */
const TABLE = /^[\w-]+$/;

/** `luts` as they show; `gone`: taken out, while Undo can still bring them back. */
export type LutIndex = { luts: KeptLut[]; gone: KeptLut[] };

const text = (value: unknown): value is string => typeof value === 'string';
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

function lutOf(value: unknown): KeptLut | null {
  if (!value || typeof value !== 'object') return null;
  const each = value as Record<string, unknown>;
  const { id, name, title, path, copy, table, ref, star, usedAt, at } = each;
  if (!text(id) || !text(name) || !text(table) || !TABLE.test(table)) {
    return null;
  }
  return {
    id,
    name,
    ...(text(title) && title ? { title } : {}),
    path: text(path) ? path : '',
    ...(count(copy) && copy > 1 ? { copy } : {}),
    table,
    ref: text(ref) ? ref : null,
    ...(star === true ? { star } : {}),
    ...(count(usedAt) ? { usedAt } : {}),
    at: count(at) ? at : 0,
  };
}

const lutsOf = (value: unknown): KeptLut[] =>
  Array.isArray(value) ? value.flatMap((each) => lutOf(each) ?? []) : [];

/** The library as kept; empty when there is none yet or it doesn't read. Throws when the device can't. */
export async function readLutIndex(): Promise<LutIndex> {
  const file = await files().read(INDEX);
  if (!file) return { luts: [], gone: [] };
  try {
    const kept = JSON.parse(await file.text()) as Partial<LutIndex> | null;
    return { luts: lutsOf(kept?.luts), gone: lutsOf(kept?.gone) };
  } catch {
    return { luts: [], gone: [] };
  }
}

export const writeLutIndex = (index: LutIndex) =>
  files().write(INDEX, JSON.stringify(index));

export const writeSmallLut = (table: string, small: Uint8Array<ArrayBuffer>) =>
  files().write(smallPath(table), new Blob([small]));

export async function readSmallLutOf(table: string): Promise<SmallLut | null> {
  const file = await files().read(smallPath(table));
  return file && readSmallLut(new Uint8Array(await file.arrayBuffer()));
}

/** Keeps a table whole. */
export const writeLutTable = (table: string, blob: Blob) =>
  files().write(tablePath(table), blob);

export async function readLutTable(table: string): Promise<Blob | null> {
  const file = await files().read(tablePath(table));
  return file && new Blob([file], { type: LUT_FILE_TYPE });
}

export async function removeLutTables(table: string) {
  await files().remove(smallPath(table));
  await files().remove(tablePath(table));
}
