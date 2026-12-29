import { readFontFilesWith, renderEngine } from '@photo/engine';
import type { PhotoRef, PhotoStamp } from '@photo/platform';

import type { AssetPart } from '../../../shared/lib/asset-part';

/*
 * Assets: pixels kept apart from the steps (what merging or rasterizing
 * layers made), by id. A step holds only the id, so undo and the
 * document stay small; the files live here while photos use them, go to the
 * render worker as they arrive, and are kept with a photo when it is saved
 * (history, project files). An id always means the same pixels: assets are
 * never changed, only let go when nothing uses them.
 */

const blobs = new Map<string, Blob>();

/**
 * The person's file an asset's pixels came from, so its work reads them
 * there again instead of keeping a copy: the file as it came in, the part
 * of it the asset is, and the device's reference once remembered (null when
 * it can't find the file again, unset until asked). `now`: which file is
 * there since a project was saved over the one it came in from.
 */
export type AssetOrigin = {
  file: File;
  part: AssetPart;
  ref?: PhotoRef | null;
  now?: PhotoStamp;
};

const origins = new Map<string, AssetOrigin>();

/** Notes the file an asset came from, when it comes in. */
export function setAssetOrigin(id: string, origin: AssetOrigin) {
  origins.set(id, origin);
}

/** The file an asset came from; null when none did (pasted, baked). */
export const assetOrigin = (id: string): AssetOrigin | null =>
  origins.get(id) ?? null;

/** Every asset here that came from a file of the person's. */
export const assetOrigins = (): [string, AssetOrigin][] => [...origins];

/** An asset's file no longer has it: its pixels are here alone. */
export function forgetAssetOrigin(id: string) {
  origins.delete(id);
}

/** Keeps pixels as an asset, under `id` when it has one already; `held`: what the render worker holds them by, when it just drew them. Returns the id. */
export function addAsset(
  blob: Blob,
  id: string = crypto.randomUUID(),
  held?: number,
): string {
  blobs.set(id, blob);
  renderEngine.asset(id, blob, held);
  return id;
}

/** An asset's file, or null when it is not here. */
export const assetBlob = (id: string): Blob | null => blobs.get(id) ?? null;

/** Keeps the files an edit brings (`Edit.assets`) that aren't here yet. */
export function keepEditAssets(files: Record<string, Blob> | undefined) {
  for (const [id, blob] of Object.entries(files ?? {})) {
    if (!blobs.has(id)) addAsset(blob, id);
  }
}

// Text in a font file the photo holds measures with it on this thread too.
readFontFilesWith(assetBlob);

/** Lets assets go: nothing uses them any more. */
export function forgetAssets(ids: Iterable<string>) {
  for (const id of ids) {
    origins.delete(id);
    if (!blobs.delete(id)) continue;
    renderEngine.asset(id, null);
  }
}

/** What draws an asset of no open photo now: how many each. */
const holds = new Map<string, number>();

/** Keeps assets for something that isn't an open photo (a work drawn apart) until the function it gives is called: then `letAssetsGo`. */
export function holdAssets(ids: Iterable<string>): () => void {
  const held = [...ids];
  for (const id of held) holds.set(id, (holds.get(id) ?? 0) + 1);
  return () => {
    for (const id of held.splice(0)) {
      const left = (holds.get(id) ?? 1) - 1;
      if (left) holds.set(id, left);
      else holds.delete(id);
    }
  };
}

export const isAssetHeld = (id: string) => holds.has(id);
