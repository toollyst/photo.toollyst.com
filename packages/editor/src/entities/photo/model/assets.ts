import { renderEngine } from '@photo/engine';

/*
 * Assets: pixels kept apart from the steps (what merging or rasterizing
 * layers made), by id. A step holds only the id, so undo, recipes and the
 * document stay small; the files live here while photos use them, go to the
 * render worker as they arrive, and are kept with a photo when it is saved
 * (history, project files). An id always means the same pixels: assets are
 * never changed, only let go when nothing uses them.
 */

const blobs = new Map<string, Blob>();

/** Keeps pixels as an asset, under `id` when it has one already. Returns the id. */
export function addAsset(blob: Blob, id: string = crypto.randomUUID()): string {
  blobs.set(id, blob);
  renderEngine.asset(id, blob);
  return id;
}

/** An asset's file, or null when it is not here. */
export const assetBlob = (id: string): Blob | null => blobs.get(id) ?? null;

/** Lets assets go: nothing uses them any more. */
export function forgetAssets(ids: Iterable<string>) {
  for (const id of ids) {
    if (!blobs.delete(id)) continue;
    renderEngine.asset(id, null);
  }
}
