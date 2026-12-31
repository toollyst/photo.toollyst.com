import {
  type ColorView,
  colorViewTable,
  readColorView,
} from '../../color/view';
import { type LutTable, readLutFile } from '../../core/color/lut';
import { assetBytes } from '../../render/assets';

/*
 * Worker only. A LUT layer's table, read from its asset: kept for the
 * last few assets, since a slider drag re-renders often with the same one
 * and an asset never changes. Missing or unreadable is the step's error,
 * never a layer that passes the picture on unchanged. The asset may be a
 * color view instead (the proof, the gamut warning: `color/view.ts`),
 * which the GPU works out for each pixel and the 8-bit engine reads as a
 * table.
 */

/** What a LUT layer's asset holds: a table, or a color view. */
export type LutSource =
  | { table: LutTable; view?: undefined }
  | { view: ColorView; table?: undefined };

const sources = new Map<string, LutSource>();

export async function lutSourceOf(asset: string): Promise<LutSource> {
  const known = sources.get(asset);
  if (known) return known;
  const bytes = await assetBytes(asset);
  if (!bytes) throw new Error('This LUT’s table is missing.');
  const table = readLutFile(bytes);
  const view = table ? null : readColorView(bytes);
  if (!table && !view) throw new Error('This LUT’s table can’t be read.');
  const source: LutSource = table ? { table } : { view: view as ColorView };
  if (sources.size >= 2) sources.delete(sources.keys().next().value ?? '');
  sources.set(asset, source);
  return source;
}

const viewTables = new Map<string, LutTable>();

/** A color view's table, where it was worked out already. */
export const lutTableHere = (asset: string): LutTable | undefined =>
  viewTables.get(asset);

/** The table the 8-bit engine reads for a LUT layer's asset. */
export async function lutTableOf(asset: string): Promise<LutTable> {
  const source = await lutSourceOf(asset);
  if (source.table) return source.table;
  let table = viewTables.get(asset);
  if (!table) {
    table = colorViewTable(source.view);
    if (viewTables.size >= 2) {
      viewTables.delete(viewTables.keys().next().value ?? '');
    }
    viewTables.set(asset, table);
  }
  return table;
}
