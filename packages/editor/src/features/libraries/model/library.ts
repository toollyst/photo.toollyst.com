import {
  type FontFile,
  LIBRARY_KINDS,
  type LibraryEntry,
  type LibraryFiles,
  type LibraryKind,
  libraryEntries,
  libraryPart,
  mergeLibrary,
  readLibrary,
  type SharedItems,
  saveToLibrary,
  takeFromLibrary,
} from '@photo/doc';
import { create } from 'zustand';

import { assetBlob, usePhotoStore } from '../../../entities/photo';
import { files } from '../../../shared/platform';

/*
 * Libraries, as Illustrator's and Photoshop's: layers whole, swatches,
 * text and graphic styles, brushes and custom shapes kept on this device, apart from any
 * photo, to save from one and use in another. Using one copies it into the
 * photo with the files its styles name (a pattern's picture, a font file),
 * so a photo never depends on the library (or this device).
 *
 * Kept in the device's file store (the platform's FileStore), as large as
 * the disk lets them be (a brush's sampled tip, a custom shape's outline):
 *   shared-library/index.json       each item in short (kind, name, a
 *                                   swatch's color, the assets it names)
 *                                   and each kept file's type: what
 *                                   listing reads
 *   shared-library/items/<id>.json  an item whole, read when it is used
 *   shared-library/assets/<id>      a file a style names, the bytes as
 *                                   the photo had them, under the
 *                                   asset's own id
 * The index is written last, so an item only counts once it is whole and
 * its files are there; a file no item names any more is let go.
 */

// Not `library/`: that is the works' (collections, keywords …) and goes
// with them when Recent is turned off.
const ROOT = 'shared-library';
const INDEX = `${ROOT}/index.json`;
const itemPath = (id: string) => `${ROOT}/items/${id}.json`;
const assetPath = (id: string) => `${ROOT}/assets/${id}`;
const ID = /^[\w-]+$/;

/** A file the library keeps: its type, and what it is when it is a font. */
type KeptFile = { type: string; font?: Omit<FontFile, 'id'> };

type Index = { items: LibraryEntry[]; files: Record<string, KeptFile> };

/** Items whole, with the files their styles name. */
export type LibraryItems = LibraryFiles & { items: SharedItems };

/** How items go in: over the one by an id, or as a library's own file brings them (`mergeLibrary`). */
export type KeepHow = { over?: string; merge?: true };

/** What there is, each in short, in the order kept; null until it is read (`readSharedLibrary`). */
export const useSharedLibrary = create<{
  entries: readonly LibraryEntry[] | null;
}>(() => ({ entries: null }));

const say = (entries: readonly LibraryEntry[]) =>
  useSharedLibrary.setState({ entries });

const reason = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const text = (value: unknown): value is string => typeof value === 'string';

const entryOf = (value: unknown): LibraryEntry | null => {
  if (!value || typeof value !== 'object') return null;
  const { id, kind, name, color, assets, mark, picture } = value as Record<
    string,
    unknown
  >;
  if (!text(id) || !ID.test(id) || !text(name)) return null;
  if (!LIBRARY_KINDS.includes(kind as LibraryKind)) return null;
  const named = Array.isArray(assets)
    ? assets.filter((each): each is string => text(each) && ID.test(each))
    : [];
  return {
    id,
    kind: kind as LibraryKind,
    name,
    ...(text(color) ? { color } : {}),
    ...(named.length ? { assets: named } : {}),
    ...(text(mark) ? { mark } : {}),
    ...(text(picture) && named.includes(picture) ? { picture } : {}),
  };
};

const fileOf = (value: unknown): KeptFile | null => {
  if (!value || typeof value !== 'object') return null;
  const { type, font } = value as Record<string, unknown>;
  if (!text(type)) return null;
  const { name, family, style } = (font ?? {}) as Record<string, unknown>;
  return text(name) && text(family) && text(style)
    ? { type, font: { name, family, style } }
    : { type };
};

async function readJson(path: string): Promise<unknown> {
  const file = await files().read(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}

async function readIndex(): Promise<Index> {
  const kept = (await readJson(INDEX)) as Record<string, unknown> | null;
  const items = Array.isArray(kept?.items)
    ? kept.items.flatMap((each) => entryOf(each) ?? [])
    : [];
  const given = (kept?.files ?? {}) as Record<string, unknown>;
  const kinds = Object.entries(given).flatMap(([id, each]) => {
    const file = ID.test(id) ? fileOf(each) : null;
    return file ? [[id, file] as const] : [];
  });
  return { items, files: Object.fromEntries(kinds) };
}

/** An item as kept, whole; null when it doesn't read. */
async function readItem(entry: LibraryEntry) {
  const json = await readJson(itemPath(entry.id));
  const [item] = readLibrary({ [entry.kind]: [json] })[entry.kind] ?? [];
  return item?.id === entry.id ? item : null;
}

/** One change of the library at a time, each on the one before it. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}

/** The files the items name, only those. */
const namedBy = (items: readonly LibraryEntry[], kept: Index['files']) => {
  const named = new Set(items.flatMap((entry) => entry.assets ?? []));
  return Object.fromEntries(
    Object.entries(kept).filter(([id]) => named.has(id)),
  );
};

/** Files the library no longer names, let go after the index says so. */
async function letGo(before: Index['files'], after: Index['files']) {
  for (const id of Object.keys(before)) {
    if (!after[id])
      await files()
        .remove(assetPath(id))
        .catch(() => {});
  }
}

/** What the library holds, each item in short, in the order kept. */
export async function sharedLibrary(): Promise<LibraryEntry[]> {
  return (await readIndex()).items;
}

/** Reads it for the screens (`useSharedLibrary`); every change says itself after. */
export const readSharedLibrary = () =>
  inTurn(async () => say((await readIndex()).items));

/** A kept file's bytes, there still once the library lets the file go. */
const ofItsOwn = async (file: Blob, type: string) =>
  new Blob([await file.arrayBuffer()], { type });

/** A file the library keeps, by its asset; null when it is not there. */
export async function sharedLibraryFile(id: string): Promise<Blob | null> {
  if (!ID.test(id)) return null;
  const { files: kept } = await readIndex();
  const file = kept[id] && (await files().read(assetPath(id)));
  return file ? ofItsOwn(file, kept[id].type) : null;
}

/**
 * Items of the library (these ids; all when null) whole, with the files
 * their styles name; one that doesn't read is left out.
 */
export async function sharedLibraryItems(
  ids: readonly string[] | null = null,
): Promise<LibraryItems> {
  const index = await readIndex();
  const wanted = ids ? new Set(ids) : null;
  const lists: Partial<Record<LibraryKind, unknown[]>> = {};
  const named = new Set<string>();
  for (const entry of index.items) {
    if (wanted && !wanted.has(entry.id)) continue;
    const item = await readItem(entry);
    if (!item) continue;
    lists[entry.kind] = [...(lists[entry.kind] ?? []), item];
    for (const id of entry.assets ?? []) named.add(id);
  }
  const assets: Record<string, Blob> = {};
  const fonts: FontFile[] = [];
  for (const id of named) {
    const kept = index.files[id];
    const file = kept && (await files().read(assetPath(id)));
    if (!kept || !file) continue;
    assets[id] = await ofItsOwn(file, kept.type);
    if (kept.font) fonts.push({ id, ...kept.font });
  }
  return { items: lists as SharedItems, assets, fonts };
}

/**
 * Items kept in the library with the files their styles name (read from
 * the photos' assets; `fonts` says what the font files among them are):
 * one by a name it has takes its place, unless `how` says another way. Their ids in the library; null when nothing changes. Throws,
 * saying why, when it can't keep them all, and keeps none of them.
 */
export function keepInSharedLibrary(
  items: SharedItems,
  fonts: readonly FontFile[] = [],
  { over, merge }: KeepHow = {},
): Promise<string[] | null> {
  const failed = (why: string) =>
    new Error(`Couldn’t save to the library: ${why}`);
  return inTurn(async () => {
    const index = await readIndex();
    const fresh: [string, Blob][] = [];
    const named = libraryEntries(items).flatMap(({ assets = [] }) => assets);
    for (const id of new Set(named)) {
      if (index.files[id]) continue;
      const blob = ID.test(id) ? assetBlob(id) : null;
      if (!blob) {
        throw failed(
          `the photo doesn’t have the file ${id} that a style uses.`,
        );
      }
      fresh.push([id, blob]);
    }

    // Those by a name it has, read to compare and to keep their ids.
    const coming = libraryEntries(items);
    const names = new Set(
      coming.map((entry) => `${entry.kind}\n${entry.name}`),
    );
    const kinds = new Set(coming.map(({ kind }) => kind));
    const broken = new Set<string>();
    const had: Partial<Record<LibraryKind, unknown[]>> = {};
    const wasText = new Map<string, string>();
    for (const entry of index.items) {
      const wanted = over
        ? entry.id === over
        : merge
          ? kinds.has(entry.kind)
          : names.has(`${entry.kind}\n${entry.name}`);
      if (!wanted) continue;
      const item = await readItem(entry);
      if (!item) {
        broken.add(entry.id);
        continue;
      }
      had[entry.kind] = [...(had[entry.kind] ?? []), item];
      wasText.set(entry.id, JSON.stringify(item));
    }
    // The one it was to take the place of is gone: it is a new one.
    const place = over && wasText.has(over) ? over : null;
    const saved = merge
      ? mergeLibrary(had as SharedItems, items)
      : saveToLibrary(had as SharedItems, items, place);
    if (!saved) return null;

    // New ones and those it changed: what is written.
    const byId = new Map(
      LIBRARY_KINDS.flatMap((kind) =>
        ((saved.library[kind] ?? []) as { id: string }[]).map(
          (item) => [item.id, item] as const,
        ),
      ),
    );
    const writes: { entry: LibraryEntry; text: string }[] = [];
    for (const entry of libraryEntries(saved.library)) {
      const json = JSON.stringify(byId.get(entry.id));
      if (wasText.get(entry.id) !== json) writes.push({ entry, text: json });
    }
    const changed = new Map(writes.map(({ entry }) => [entry.id, entry]));
    const known = new Set(index.items.map((entry) => entry.id));
    const listed = [
      ...index.items
        .filter((entry) => !broken.has(entry.id))
        .map((entry) => changed.get(entry.id) ?? entry),
      ...writes.flatMap(({ entry }) => (known.has(entry.id) ? [] : [entry])),
    ];
    const kept: Index['files'] = { ...index.files };
    for (const [id, blob] of fresh) {
      const font = fonts.find((each) => each.id === id);
      kept[id] = {
        type: blob.type,
        ...(font
          ? {
              font: { name: font.name, family: font.family, style: font.style },
            }
          : {}),
      };
    }
    const next: Index = { items: listed, files: namedBy(listed, kept) };
    // Only the files an item it writes names.
    const adding = fresh.filter(([id]) => next.files[id]);

    try {
      for (const [id, blob] of adding) await files().write(assetPath(id), blob);
      for (const { entry, text } of writes) {
        await files().write(itemPath(entry.id), text);
      }
      await files().write(INDEX, JSON.stringify(next));
    } catch (error) {
      for (const [id] of adding) {
        await files()
          .remove(assetPath(id))
          .catch(() => {});
      }
      for (const { entry } of writes) {
        const was = wasText.get(entry.id);
        await (was === undefined
          ? files().remove(itemPath(entry.id))
          : files().write(itemPath(entry.id), was)
        ).catch(() => {});
      }
      throw failed(reason(error));
    }
    await letGo(index.files, next.files);
    say(next.items);
    return saved.ids;
  });
}

/**
 * Items of a photo's library saved into the shared one (those with these
 * ids, of these kinds; all when null), with the files they name. Their
 * ids in the library; null when nothing changes. Throws, saying why, when
 * the device can't keep them.
 */
export async function saveToSharedLibrary(
  photoId: string,
  ids: readonly string[] | null = null,
  kinds: readonly LibraryKind[] | null = null,
): Promise<string[] | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return null;
  return keepInSharedLibrary(
    libraryPart(photo.library ?? {}, ids, kinds),
    photo.library?.fonts ?? [],
  );
}

/**
 * Items taken out of the shared library; whether any were. Throws, saying
 * why, when the device can't change it.
 */
export function removeFromSharedLibrary(
  ids: readonly string[],
): Promise<boolean> {
  return inTurn(async () => {
    const index = await readIndex();
    const gone = new Set(ids);
    if (!index.items.some((entry) => gone.has(entry.id))) return false;
    const items = index.items.filter((entry) => !gone.has(entry.id));
    const next: Index = { items, files: namedBy(items, index.files) };
    try {
      await files().write(INDEX, JSON.stringify(next));
    } catch (error) {
      throw new Error(`Couldn’t change the library: ${reason(error)}`);
    }
    for (const id of gone)
      await files()
        .remove(itemPath(id))
        .catch(() => {});
    await letGo(index.files, next.files);
    say(next.items);
    return true;
  });
}

/**
 * Items of the shared library (these ids; all when null) copied into a
 * photo with the files they name, as one undo; the photo's new ids, or
 * null when it has them all.
 */
export async function takeFromSharedLibrary(
  photoId: string,
  ids: readonly string[] | null = null,
): Promise<string[] | null> {
  const { items, ...kept } = await sharedLibraryItems(ids);
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => takeFromLibrary(photo, items, kept)) ?? null
  );
}
