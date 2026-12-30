import {
  isLutAsset,
  isPressAsset,
  LUT_FILE_TYPE,
  PRESS_FILE_TYPE,
} from '@photo/engine';

import { files } from '../../../shared/platform';

/*
 * The color tables of the LUTs on works, and of the printers they are for,
 * each kept once however many works are drawn with it (one of 256³ is
 * 201 MB):
 *   library/tables/<asset id>/table           the table
 *   library/tables/<asset id>/for/<work>/on   a work that is drawn with it
 * It goes with the last of them. A work kept before has its own copy among
 * its assets, and is read from there.
 */

/** Whether an asset is kept so: its id says it. */
export const isTable = (id: string) => isLutAsset(id) || isPressAsset(id);

const ROOT = 'library/tables';
const tableOf = (id: string) => `${ROOT}/${id}/table`;
const usersOf = (id: string) => `${ROOT}/${id}/for`;

/** Each table's changes one after another: one let go isn't taken again meanwhile. */
const turns = new Map<string, Promise<unknown>>();

function inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
  const run = (turns.get(id) ?? Promise.resolve()).then(work, work);
  const settled = run.catch(() => {});
  turns.set(id, settled);
  void settled.then(() => {
    if (turns.get(id) === settled) turns.delete(id);
  });
  return run;
}

export async function readTable(id: string): Promise<Blob | null> {
  const file = await files().read(tableOf(id));
  return (
    file &&
    new Blob([file], {
      type: isPressAsset(id) ? PRESS_FILE_TYPE : LUT_FILE_TYPE,
    })
  );
}

/** Keeps a table for a work, once: said to be for it first, so what is half done is found again. */
export const keepTable = (id: string, table: Blob, work: string) =>
  inTurn(id, async () => {
    await files().write(`${usersOf(id)}/${work}/on`, '');
    if ((await files().size(tableOf(id))) !== table.size) {
      await files().write(tableOf(id), table);
    }
  });

/** A work is drawn with a table no more; the table goes with the last. */
export const letTableGo = (id: string, work: string) =>
  inTurn(id, async () => {
    await files().remove(`${usersOf(id)}/${work}`);
    if (!(await files().folders(usersOf(id))).length) {
      await files().remove(`${ROOT}/${id}`);
    }
  });

/** What of a table's bytes one of its works stands for; 0 when it is no table. */
export async function tableShare(id: string): Promise<number> {
  if (!isTable(id)) return 0;
  const [size, users] = await Promise.all([
    files().size(tableOf(id)),
    files().folders(usersOf(id)),
  ]);
  return (size ?? 0) / Math.max(1, users.length);
}
