import {
  type Edit,
  type PhotoDocument,
  type SyncPart,
  settleOn,
  stepAssets,
  syncSettings,
} from '@photo/doc';

import { assetBlob, usePhotoStore } from '../../../entities/photo';
import {
  type AssetLink,
  readWorkAsset,
  type WorkRecord,
  worksKept,
} from '../../../entities/work';
import { linkOf, readKeptWork, rewriteKeptDocument } from './sync';

/*
 * Lightroom's Sync Settings over the library: chosen parts of one photo's
 * settings (white balance and tone, say, never the crop) onto other photos,
 * open or kept in Recent, without opening the kept ones. No screen offers
 * it yet; the screen that does asks first, since a kept work has no undo.
 */

/** Where the settings come from: an open photo, or a kept work. */
type Source = {
  document: PhotoDocument;
  name: string;
  /** How a target keeps an asset the source draws: a link, or its pixels. */
  keep: (id: string) => Promise<AssetLink | Blob | null>;
};

async function sourceOf(id: string): Promise<Source | null> {
  const photo = usePhotoStore.getState().photos[id];
  if (photo) {
    return {
      document: photo,
      name: photo.name,
      keep: async (asset) => (await linkOf(asset)) ?? assetBlob(asset),
    };
  }
  if (!worksKept()) return null;
  const kept = await readKeptWork(id).catch(() => null);
  if (!kept) return null;
  const { record, document } = kept;
  return {
    document,
    name: record.name,
    keep: async (asset) =>
      record.linked[asset] ?? (await readWorkAsset(id, asset)),
  };
}

/** What a kept work newly needs of the assets the synced document draws. */
async function carried(
  record: WorkRecord,
  document: PhotoDocument,
  source: Source,
) {
  const linked: Record<string, AssetLink> = {};
  const assets = new Map<string, Blob>();
  for (const id of stepAssets(document.steps)) {
    if (record.assets.includes(id) || record.linked[id]) continue;
    const kept = await source.keep(id);
    if (kept instanceof Blob) assets.set(id, kept);
    else if (kept) linked[id] = kept;
  }
  return { linked, assets };
}

/**
 * Gives other photos the settings of the parts chosen from one (`from`, an
 * open photo or a kept work), as they are now. An open photo gets it as an
 * edit (one undo); a kept work that isn't open has its saved settings
 * changed at once (no undo), its thumbnail as it was until it opens again.
 * Returns the photos that changed, and the ids that are no photo (or whose
 * settings can't be read).
 */
export async function syncWorkSettings(
  from: string,
  toIds: readonly string[],
  parts: readonly SyncPart[],
): Promise<{ changed: string[]; missing: string[] }> {
  const source = await sourceOf(from);
  if (!source) throw new Error(`There is no photo ${from}.`);
  const changed: string[] = [];
  const missing: string[] = [];
  for (const id of new Set(toIds)) {
    if (id === from) continue;
    const sync = (target: PhotoDocument) =>
      syncSettings(target, source.document, parts, source.name);
    const onOpen = () => {
      let did = false;
      usePhotoStore.getState().edit(id, (target) => {
        const made = sync(target);
        did = made !== null;
        return made;
      });
      return did;
    };
    if (usePhotoStore.getState().photos[id]) {
      if (onOpen()) changed.push(id);
      continue;
    }
    const did = worksKept()
      ? await rewriteKeptDocument(
          id,
          async ({ record, document }) => {
            const made = sync(document);
            if (!made) return null;
            const next = settleOn(document, made, record);
            return {
              document: next,
              ...(await carried(record, next, source)),
            };
          },
          onOpen,
        ).catch(() => null)
      : null;
    if (did === null) missing.push(id);
    else if (did) changed.push(id);
  }
  return { changed, missing };
}

/**
 * One edit made on many photos (an action played as Photoshop's Batch):
 * an open photo gets it as an edit (one undo); a kept work that isn't open
 * has its saved settings changed at once (no undo). Returns what the edit
 * gave on each photo it changed, and the ids that are no photo (or whose
 * settings can't be read). The files an edit brings (`Edit.assets`: a
 * preset's LUT table) are kept with the work.
 */
export async function editWorks<Result>(
  ids: readonly string[],
  make: (document: PhotoDocument) => Edit<Result> | null,
): Promise<{ results: Record<string, Result>; missing: string[] }> {
  const results: Record<string, Result> = {};
  const missing: string[] = [];
  for (const id of new Set(ids)) {
    let made: Edit<Result> | null = null;
    const onOpen = () => {
      usePhotoStore.getState().edit(id, (target) => {
        made = make(target);
        return made;
      });
      return made !== null;
    };
    if (usePhotoStore.getState().photos[id]) {
      if (onOpen() && made) results[id] = (made as Edit<Result>).result;
      continue;
    }
    const did = worksKept()
      ? await rewriteKeptDocument(
          id,
          async ({ record, document }) => {
            made = make(document);
            if (!made) return null;
            return {
              document: settleOn(document, made, record),
              linked: {},
              assets: new Map(Object.entries(made.assets ?? {})),
            };
          },
          onOpen,
        ).catch(() => null)
      : null;
    if (did === null) missing.push(id);
    else if (did && made) results[id] = (made as Edit<Result>).result;
  }
  return { results, missing };
}
