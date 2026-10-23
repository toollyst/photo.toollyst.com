import { type LutTable, readLutFile } from '../../core/lut';
import { assetBytes } from '../../render/assets';

/*
 * Worker only. A LUT layer's table, read from its asset: kept for the
 * last few assets, since a slider drag re-renders often with the same one
 * and an asset never changes. Missing or unreadable is the step's error,
 * never a layer that passes the picture on unchanged.
 */

const kept = new Map<string, LutTable>();

export async function lutTableOf(asset: string): Promise<LutTable> {
  const known = kept.get(asset);
  if (known) return known;
  const bytes = await assetBytes(asset);
  if (!bytes) throw new Error('This LUT’s table is missing.');
  const table = readLutFile(bytes);
  if (!table) throw new Error('This LUT’s table can’t be read.');
  if (kept.size >= 2) kept.delete(kept.keys().next().value ?? '');
  kept.set(asset, table);
  return table;
}
