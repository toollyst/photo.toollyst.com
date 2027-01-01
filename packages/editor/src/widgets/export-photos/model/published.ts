import {
  changedSince,
  type PublishedFolder,
  type PublishedPhoto,
  withPublished,
} from '@photo/doc';
import { sameData } from '@photo/engine';
import type { SaveFolder } from '@photo/platform';

import { usePhotoStore, versionIn } from '../../../entities/photo';
import {
  changePublished,
  loadPublished,
  loadWorks,
  useWorksStore,
  type Work,
} from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { saveFolders } from '../../../shared/platform';
import type { Exported, ExportRun } from './export';
import { runExport } from './run';

/*
 * Folders photos were exported to and are kept up with (Lightroom's
 * Publish to a Hard Drive): the photos edited since are exported again in
 * the places of their files, and a file the person changed there is asked
 * about before it is written over.
 */

/** How many files are looked at at once. */
const AT_ONCE = 8;

/** When each photo was last edited, open ones as they are now. */
export function editedNow(
  works: readonly Work[] = useWorksStore.getState().works ?? [],
  photos = usePhotoStore.getState().photos,
): Map<string, number> {
  const now = new Map(works.map(({ id, updatedAt }) => [id, updatedAt]));
  for (const photo of Object.values(photos)) {
    now.set(photo.id, photo.updatedAt);
  }
  return now;
}

/** Whether what these make can be kept up with: one PDF of all of them can't, nor a version of an open photo. */
export const canKeepUp = (ids: readonly string[], runs: readonly ExportRun[]) =>
  runs.every(({ settings }) => settings.format !== 'pdf') &&
  !ids.some((id) => versionIn(id));

/** The photos as they were exported: the files each has in the folder now. */
async function publishedOf(
  folder: SaveFolder,
  ids: readonly string[],
  edited: ReadonlyMap<string, number>,
  made: Exported['made'],
): Promise<PublishedPhoto[]> {
  const photos: PublishedPhoto[] = [];
  await eachOf(ids, AT_ONCE, async (id, index) => {
    const files = [];
    for (const path of made.get(id) ?? []) {
      const stamp = await saveFolders()?.stamp(folder, path);
      if (stamp) files.push({ path, ...stamp });
    }
    // One that gave no file has to go again.
    const at = files.length ? (edited.get(id) ?? 0) : 0;
    photos[index] = { id, at, files };
  });
  return photos;
}

/** Keeps up with a folder photos have just been exported to: with the one that is kept up with already, when it is made the same way. */
export async function keepUpWith(
  folder: SaveFolder,
  runs: readonly ExportRun[],
  ids: readonly string[],
  edited: ReadonlyMap<string, number>,
  { made }: Exported,
) {
  const photos = await publishedOf(folder, ids, edited, made);
  await changePublished((all) => {
    const same = all.find(
      (each) => each.folder.id === folder.id && sameData(each.runs, runs),
    );
    return same
      ? all.map((each) => (each === same ? withPublished(each, photos) : each))
      : [...all, { id: crypto.randomUUID(), folder, runs: [...runs], photos }];
  });
}

/** Keeps up with a folder no more: its files stay. */
export const forgetPublished = (id: string) =>
  changePublished((all) => all.filter((each) => each.id !== id));

/** What came of bringing a folder up to date. */
export type KeptUp =
  /** The folder is gone, or may not be written in. */
  | 'gone'
  /** Files of these paths were changed there: nothing was done yet. */
  | { changed: string[] }
  | { exported: Exported | null; photos: number };

/**
 * Exports the photos edited since to the folder again (`all`: every one of
 * them), in the places of their files. `existing` says what to do with
 * files someone changed there; `ask`: nothing is done, and they are told.
 * Call it on a press: a browser asks for the folder again.
 */
export async function keepUp(
  id: string,
  {
    all = false,
    existing = 'ask',
  }: { all?: boolean; existing?: 'ask' | 'replace' | 'leave' } = {},
): Promise<KeptUp> {
  const folders = saveFolders();
  const kept = (await loadPublished()).find((each) => each.id === id);
  const folder = kept && (await folders?.again(kept.folder.id));
  if (!kept || !folder || !folders) return 'gone';
  await loadWorks();
  const edited = editedNow();
  const wanted = all
    ? kept.photos.flatMap((photo) => (edited.has(photo.id) ? photo.id : []))
    : changedSince(kept, edited);
  const byId = new Map(kept.photos.map((photo) => [photo.id, photo]));

  // What was left there, and is another now.
  const theirs = new Map<string, PublishedPhoto>();
  const changed: string[] = [];
  if (existing !== 'replace') {
    await eachOf(wanted, AT_ONCE, async (photoId) => {
      const files = byId.get(photoId)?.files ?? [];
      const now = [];
      let isTheirs = false;
      for (const file of files) {
        const stamp = await folders.stamp(folder, file.path);
        if (!stamp) continue;
        now.push({ path: file.path, ...stamp });
        if (stamp.size === file.size && stamp.modified === file.modified) {
          continue;
        }
        isTheirs = true;
        changed.push(file.path);
      }
      if (isTheirs) {
        theirs.set(photoId, {
          id: photoId,
          at: edited.get(photoId) ?? 0,
          files: now,
        });
      }
    });
    if (existing === 'ask' && changed.length) return { changed };
  }
  const ids = wanted.filter((photoId) => !theirs.has(photoId));
  const keep = (photos: readonly PublishedPhoto[]) =>
    changePublished((now) =>
      now.map((each) => (each.id === id ? withPublished(each, photos) : each)),
    );
  // Theirs is what the folder has from now on.
  if (theirs.size) await keep([...theirs.values()]);
  if (!ids.length) return { exported: null, photos: 0 };
  const going = new Set(ids);
  const exported = await runExport({
    ids,
    runs: kept.runs,
    places: new Map(kept.photos.map((photo, place) => [photo.id, place])),
    to: { kind: 'folder', folder, existing: 'replace' },
    others: kept.photos.flatMap((photo) =>
      going.has(photo.id) ? [] : photo.files.map(({ path }) => path),
    ),
  });
  if (exported) {
    const did = ids.filter((photoId) => exported.made.has(photoId));
    await keep(await publishedOf(folder, did, edited, exported.made));
  }
  return { exported, photos: ids.length };
}

/** How many of its photos were edited since, as these now are. */
export const behind = (
  folder: PublishedFolder,
  ...now: Parameters<typeof editedNow>
) => changedSince(folder, editedNow(...now)).length;
