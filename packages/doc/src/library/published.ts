import {
  type ExportSettings,
  normalizeExportSettings,
} from '../files/export-settings';
import { isObject, isString } from './library';

/*
 * Lightroom's Publish to a Hard Drive: folders photos were exported to and
 * are kept up with. Which photos, as they were then; the files each made,
 * as they were left, so one the person changed there is told from ours.
 * Pure.
 */

/** A file in the folder as it was left: its path in it, and which it is. */
export type PublishedFile = { path: string; size: number; modified: number };

/** A photo of the folder: when it was last edited as it was exported (0: it has to go again), and its files. */
export type PublishedPhoto = {
  id: string;
  at: number;
  files: PublishedFile[];
};

export type PublishedFolder = {
  id: string;
  folder: { id: string; name: string };
  /** What each photo is made into, a folder in it for each when there are more. */
  runs: { name: string; settings: ExportSettings }[];
  /** In the order they were numbered. */
  photos: PublishedPhoto[];
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** The folders as kept on the device; what doesn't read is left out. */
export function readPublished(raw: unknown): PublishedFolder[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((each): PublishedFolder[] => {
    if (!isObject(each) || !isString(each.id) || !isObject(each.folder)) {
      return [];
    }
    const { id, name } = each.folder;
    if (!isString(id) || !isString(name)) return [];
    if (!Array.isArray(each.runs) || !Array.isArray(each.photos)) return [];
    const runs = each.runs.flatMap((run) =>
      isObject(run) && isString(run.name) && isObject(run.settings)
        ? [{ name: run.name, settings: normalizeExportSettings(run.settings) }]
        : [],
    );
    if (!runs.length) return [];
    const photos = each.photos.flatMap((photo): PublishedPhoto[] => {
      if (!isObject(photo) || !isString(photo.id) || !isNumber(photo.at)) {
        return [];
      }
      const files = (Array.isArray(photo.files) ? photo.files : []).flatMap(
        (file): PublishedFile[] =>
          isObject(file) &&
          isString(file.path) &&
          isNumber(file.size) &&
          isNumber(file.modified)
            ? [{ path: file.path, size: file.size, modified: file.modified }]
            : [],
      );
      return [{ id: photo.id, at: photo.at, files }];
    });
    return [{ id: each.id, folder: { id, name }, runs, photos }];
  });
}

/** The photos of the folder edited since they were exported to it; those no longer here are passed by. */
export function changedSince(
  { photos }: Pick<PublishedFolder, 'photos'>,
  now: ReadonlyMap<string, number>,
): string[] {
  return photos.flatMap(({ id, at }) => {
    const edited = now.get(id);
    return edited !== undefined && edited !== at ? [id] : [];
  });
}

/** The folder with these photos as they have just been exported to it: in their places, new ones last. */
export function withPublished(
  folder: PublishedFolder,
  made: readonly PublishedPhoto[],
): PublishedFolder {
  const byId = new Map(made.map((photo) => [photo.id, photo]));
  const has = new Set(folder.photos.map(({ id }) => id));
  return {
    ...folder,
    photos: [
      ...folder.photos.map((photo) => byId.get(photo.id) ?? photo),
      ...made.filter(({ id }) => !has.has(id)),
    ],
  };
}
