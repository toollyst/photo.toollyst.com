import {
  type Lut,
  type ReadLut,
  renderEngine,
  type SmallLut,
} from '@photo/engine';

import { photoSources } from '../../../shared/platform';
import {
  readLutTable,
  readSmallLutOf,
  writeLutTable,
  writeSmallLut,
} from '../lib/repository';
import { changeLut, dropTables, keptLut } from './store';

/*
 * A kept LUT's tables: the small one it is looked at by, read from the
 * app's own file, and the whole one, read from the person's file only when
 * the LUT is put on a photo.
 */

/** Small tables kept in memory: more than any screen shows at once. */
const SMALL_KEPT = 200;
const small = new Map<string, Promise<SmallLut | null>>();

/** A LUT's small table; null when it isn't here. */
export function smallLutOf(table: string): Promise<SmallLut | null> {
  let read = small.get(table);
  // Asked for again: the last to go.
  if (read) small.delete(table);
  else {
    read = readSmallLutOf(table).catch(() => null);
    void read.then((found) => {
      if (!found) small.delete(table);
    });
  }
  small.set(table, read);
  if (small.size > SMALL_KEPT) small.delete(small.keys().next().value ?? '');
  return read;
}

/** Keeps the small table of one read, and the whole one when nothing else has it. */
export async function keepTables({ asset, small: bytes, table }: ReadLut) {
  await writeSmallLut(asset, bytes);
  if (table) await writeLutTable(asset, table);
}

/** What putting a kept LUT on a photo needs: the value of its step, and its table as the asset that names. */
export type OpenedLut = { lut: Lut; assets: Record<string, Blob> };

export const openedLut = (
  name: string,
  { asset, table }: Pick<ReadLut, 'asset' | 'table'>,
): OpenedLut => ({
  lut: { name, asset },
  assets: table ? { [asset]: table } : {},
});

/** The person's file of a kept LUT, as it is now; null when it isn't where it was. */
async function fileOf(ref: string): Promise<File | null> {
  let found = await photoSources().open(ref);
  if (found === 'needs-permission' && (await photoSources().request(ref))) {
    found = await photoSources().open(ref);
  }
  return found instanceof File ? found : null;
}

/**
 * Reads a kept LUT whole, before the files being put in the library. One
 * whose file changed is that from now on. Null when its file isn't where it
 * was; throws what is wrong with it, or that it was stopped.
 */
export async function openKeptLut(
  id: string,
  signal?: AbortSignal,
): Promise<OpenedLut | null> {
  const lut = keptLut(id);
  if (!lut) return null;
  if (!lut.ref) {
    const table = await readLutTable(lut.table);
    return table && openedLut(lut.name, { asset: lut.table, table });
  }
  const file = await fileOf(lut.ref);
  if (!file) return null;
  const read = await renderEngine.readLut(file, {
    whole: true,
    first: true,
    signal,
  });
  if (read.asset !== lut.table) {
    await keepTables({ ...read, table: undefined });
    await changeLut(id, { table: read.asset, title: read.title || undefined });
    await dropTables([lut.table]);
  }
  return openedLut(lut.name, read);
}
