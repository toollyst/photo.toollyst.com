import {
  addCollection,
  answerKeys,
  broaderKeywords,
  type CaptureTimeChange,
  type Collection,
  type ColorLabel,
  captureTimes,
  changeInfo,
  collectionItems,
  collectWorks,
  type FileMetadata,
  type Flag,
  filterItems,
  type GeoPoint,
  geotagItems,
  type InfoChange,
  type LibraryItem,
  moveCollection,
  type NewCollection,
  NO_ANSWERS,
  NO_INFO,
  openedAlone,
  orderWorks,
  type PhotoDocument,
  type PhotoFilter,
  type PhotoInfo,
  peopleIn,
  readTrack,
  removeCollection as removeFrom,
  renameCollection as renameIn,
  type SavedDocument,
  savedDocument,
  savedSnapshots,
  setSmartFilter,
} from '@photo/doc';

import {
  copyName,
  duplicatePhoto,
  factsOf,
  type Photo,
  photoOrigin,
  setPhotoInfo,
  usePhotoStore,
} from '../../../entities/photo';
import {
  changeKeptCollections,
  infoKept,
  loadCollections,
  loadKeywordList,
  loadPeople,
  loadWorks,
  putWork,
  readWorkAnswer,
  readWorkAsset,
  readWorkDocument,
  readWorkRecordOf,
  readWorkSnapshots,
  readWorksAgain,
  readWorkThumb,
  showInfo,
  useWorksStore,
  type Work,
  type WorkRecord,
  type WorkThumb,
  workFileSize,
  worksKept,
  writeWork,
  writeWorkAnswer,
} from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { rewriteWork, worksWritten } from './sync';

/*
 * Lightroom's library over the works (docs/roadmap.md F14): stars, flags,
 * color labels, keywords and IPTC text on a photo, what its file says,
 * finding photos by them, collections and smart collections, and virtual
 * copies. Home's library and the agent's tools both call these. A photo
 * is its work (the same id): open ones keep what is said on the photo and
 * their work writes it, closed ones have their record changed.
 */

/** A photo as the library lists it: a kept work, an open photo, or both. */
export type LibraryPhoto = LibraryItem & {
  width: number;
  height: number;
  editedBy: string | null;
  /** Open in the editor now. */
  open: boolean;
  /** Kept on this device as a work (Home's Recent). */
  kept: boolean;
  /** A photo the person has (`file`), a canvas the app made (`canvas`), or what it merged of several (`made`). */
  photo: 'file' | 'canvas' | 'made';
};

const fromWork = (work: Work, photo: Photo | undefined): LibraryPhoto => ({
  id: work.id,
  name: photo?.name ?? work.name,
  createdAt: work.createdAt,
  updatedAt: photo?.updatedAt ?? work.updatedAt,
  edited: photo ? photo.steps.length > 0 : work.edited,
  info: photo?.info ?? work.info,
  file: work.file,
  width: work.size.width,
  height: work.size.height,
  editedBy: work.editedBy,
  open: Boolean(photo),
  kept: true,
  photo: work.source.kind,
});

async function fromPhoto(photo: Photo): Promise<LibraryPhoto> {
  const origin = photoOrigin(photo.id);
  return {
    id: photo.id,
    name: photo.name,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
    edited: photo.steps.length > 0,
    info: photo.info ?? NO_INFO,
    file: (await factsOf(origin)) ?? null,
    width: photo.source.width,
    height: photo.source.height,
    editedBy: null,
    open: true,
    kept: false,
    photo: origin?.kind ?? 'file',
  };
}

/** Every photo: the kept works and the open photos, newest first. */
export async function libraryPhotos(): Promise<LibraryPhoto[]> {
  const works = worksKept()
    ? (useWorksStore.getState().works ?? (await loadWorks()))
    : [];
  const { photos } = usePhotoStore.getState();
  const kept = new Set(works.map((work) => work.id));
  const listed = [
    ...works.map((work) => fromWork(work, photos[work.id])),
    ...(await Promise.all(
      Object.values(photos)
        .filter((photo) => !kept.has(photo.id))
        .map(fromPhoto),
    )),
  ];
  const people = await loadPeople();
  const keywords = await loadKeywordList();
  return listed
    .map((item) => ({
      ...item,
      people: peopleIn(people, item.id),
      broader: broaderKeywords(keywords, item.info.keywords),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

/** The photos a filter finds (Lightroom's library filter), newest first. */
export async function findPhotos(filter: PhotoFilter): Promise<LibraryPhoto[]> {
  return filterItems(await libraryPhotos(), filter, Date.now());
}

/** How many works are written at once. */
const AT_ONCE = 16;

/**
 * Changes what is said about photos (open or kept): stars, flag, label,
 * keywords, title, caption, creator, copyright. Not an edit of the photo:
 * no undo, and its picture is not recalculated. Returns the ids changed
 * and those that are no photo.
 */
export const changePhotoInfo = (ids: readonly string[], change: InfoChange) =>
  changeEachInfo(new Map(ids.map((id) => [id, change])));

/** Changes what is said about photos, each in its own way, all at once. */
export async function changeEachInfo(
  changes: ReadonlyMap<string, InfoChange>,
): Promise<{ changed: string[]; missing: string[] }> {
  const changed: string[] = [];
  const missing: string[] = [];
  const asked = new Set(changes.keys());
  // Seen at once; each is kept as it is written.
  showInfo(asked, (info, id) => changeInfo(info, changes.get(id) ?? {}));
  try {
    await eachOf(changes, AT_ONCE, async ([id, change]) => {
      const onOpen = () => {
        const photo = usePhotoStore.getState().photos[id];
        if (photo) setPhotoInfo(id, changeInfo(photo.info ?? NO_INFO, change));
      };
      if (usePhotoStore.getState().photos[id]) {
        onOpen();
        changed.push(id);
        return;
      }
      // In the work's turn: when it is opening, the open photo gets it.
      const did = await rewriteWork(
        id,
        (before) => ({ ...before, info: changeInfo(before.info, change) }),
        onOpen,
      );
      (did ? changed : missing).push(id);
    });
  } catch (error) {
    // What wasn't kept isn't shown as if it were.
    void readWorksAgain().catch(() => {});
    throw error;
  } finally {
    infoKept(asked);
  }
  return { changed, missing };
}

/** Stars, 0 (none) to 5, on photos. */
export const ratePhotos = (ids: readonly string[], rating: number) =>
  changePhotoInfo(ids, { rating });

/** Picks or rejects photos; null takes the flag off. */
export const flagPhotos = (ids: readonly string[], flag: Flag | null) =>
  changePhotoInfo(ids, { flag });

/** Gives photos a color label; null takes it off. */
export const labelPhotos = (ids: readonly string[], label: ColorLabel | null) =>
  changePhotoInfo(ids, { label });

/**
 * Lightroom's Auto-Tag Photos: places photos by a GPX tracklog, each where
 * the track was when it was taken (its camera's clock `offset` minutes
 * ahead of UTC). Only photos `ids` says (all with none), and only those not
 * placed by the person already unless `replace`. Kept as what is said
 * about them (never in their files). Where each one went; null when the
 * file has no timed points.
 */
export async function geotagPhotos(
  gpx: string,
  offset = 0,
  { ids, replace = false }: { ids?: readonly string[]; replace?: boolean } = {},
): Promise<Map<string, GeoPoint> | null> {
  const track = readTrack(gpx);
  if (!track.length) return null;
  const items = (await libraryPhotos()).filter(
    (item) => !ids || ids.includes(item.id),
  );
  const placed = geotagItems(items, track, offset, replace);
  await changeEachInfo(
    new Map([...placed].map(([id, location]) => [id, { location }])),
  );
  return placed;
}

/**
 * Lightroom's Edit Capture Time on photos, in the order given: the first
 * set to a time and the others moved as much, all shifted (a time zone),
 * or the person's times taken off. Kept with the work as what is said
 * about it, never in the file. The new time by photo; null where taken off.
 */
export async function editCaptureTime(
  ids: readonly string[],
  change: CaptureTimeChange,
): Promise<Map<string, string | null>> {
  const all = new Map((await libraryPhotos()).map((item) => [item.id, item]));
  const items = ids.flatMap((id) => {
    const item = all.get(id);
    return item ? [item] : [];
  });
  const times = captureTimes(items, change);
  await changeEachInfo(
    new Map([...times].map(([id, taken]) => [id, { taken }])),
  );
  return times;
}

/**
 * What is said about a photo and what its file says about itself (its
 * camera, exposure, date, place, and the words written into it). Null when
 * there is no such photo.
 */
export async function photoMetadata(id: string): Promise<{
  name: string;
  info: PhotoInfo;
  file: FileMetadata | null;
} | null> {
  const photo = usePhotoStore.getState().photos[id];
  const record = await readWorkRecordOf(id).catch(() => null);
  if (photo) {
    return {
      name: photo.name,
      info: photo.info ?? record?.info ?? NO_INFO,
      file: record?.file ?? (await factsOf(photoOrigin(id))) ?? null,
    };
  }
  return record
    ? { name: record.name, info: record.info, file: record.file }
    : null;
}

/**
 * Bytes each work takes on this device beside its settings, by id: the
 * pixels no file has and what models answered. Those that take none are
 * left out.
 */
export async function worksSpace(): Promise<Map<string, number>> {
  const space = new Map<string, number>();
  await eachOf(await loadWorks(), 64, async ({ id, keeps }) => {
    let bytes = 0;
    for (const path of keeps) {
      bytes += await workFileSize(id, path).catch(() => 0);
    }
    if (bytes) space.set(id, bytes);
  });
  return space;
}

// Collections.

/** The collections, as kept. */
export const photoCollections = (): Promise<Collection[]> => loadCollections();

/**
 * Changes the collections from what was kept last, in their turn (doc's
 * collection edits make the change; null: nothing to change). The list
 * kept, or null.
 */
export const changePhotoCollections = (
  change: (collections: Collection[]) => Collection[] | null,
) => changeKeptCollections(change);

/** Changes the collections; false when the change had nothing to change. */
const changeCollections = async (
  change: (collections: Collection[]) => Collection[] | null,
): Promise<boolean> => (await changeKeptCollections(change)) !== null;

/**
 * Makes a collection: of these photos, smart (its photos are whichever its
 * filter finds), or a set of collections; in a set when `into` is one.
 * Returns its id.
 */
export async function createCollection(
  name: string,
  what: NewCollection,
  into: string | null = null,
): Promise<string> {
  let id = '';
  await changeKeptCollections((collections) => {
    const made = addCollection(collections, name, what, undefined, into);
    id = made.id;
    return made.collections;
  });
  return id;
}

export const renameCollection = (id: string, name: string) =>
  changeCollections((collections) => renameIn(collections, id, name));

/** Takes a collection away; its photos stay. */
export const removeCollection = (id: string) =>
  changeCollections((collections) => removeFrom(collections, id));

/** Puts a collection in a set, or at the top (null). */
export const putCollectionIn = (id: string, into: string | null) =>
  changeCollections((collections) => moveCollection(collections, id, into));

/** Puts a collection's photos before another of them, or last (null): its own order. */
export const orderInCollection = (
  id: string,
  ids: readonly string[],
  before: string | null,
) =>
  changeCollections((collections) => orderWorks(collections, id, ids, before));

/** Puts photos in a collection chosen by hand, or takes them out (`out`). */
export const collectPhotos = (
  id: string,
  ids: readonly string[],
  out = false,
) =>
  changeCollections((collections) => collectWorks(collections, id, ids, out));

/** Sets a smart collection's filter. */
export const setSmartCollection = (id: string, filter: PhotoFilter) =>
  changeCollections((collections) => setSmartFilter(collections, id, filter));

/** The photos in a collection, newest first; null when there is no such one. */
export async function collectionPhotos(
  id: string,
): Promise<LibraryPhoto[] | null> {
  const all = await loadCollections();
  const collection = all.find((each) => each.id === id);
  if (!collection) return null;
  return collectionItems(collection, await libraryPhotos(), Date.now(), all);
}

// Virtual copies.

/**
 * A virtual copy, as Lightroom's: a second work on the same photo with its
 * own layers, never a copy of the file. An open photo opens its copy (as
 * Duplicate does); a kept one gets a new work with its settings, its kept
 * pixels and what was said about it, found in Recent. Returns the copy's id.
 */
export async function virtualCopy(id: string): Promise<string> {
  return usePhotoStore.getState().photos[id]
    ? duplicatePhoto(id)
    : copyWork(id);
}

/** Virtual copies put in Recent alone, as Home makes them: none of them opens. Returns their ids. */
export async function copyInRecent(ids: readonly string[]): Promise<string[]> {
  // An open one's as it is now.
  await worksWritten();
  const copies: string[] = [];
  for (const id of ids) copies.push(await copyWork(id));
  return copies;
}

/** What a copy of a work is from the start, where it isn't what the work is. */
export type CopyAs = {
  name: string;
  document: PhotoDocument;
  thumb: WorkThumb;
};

/** A kept work made again, in Recent alone: on the same file, no pixel of it copied. Returns its id. */
export async function copyWork(id: string, as?: CopyAs): Promise<string> {
  const record = await readWorkRecordOf(id);
  if (!record) throw new Error(`There is no photo ${id}.`);
  const document = as
    ? savedDocument(as.document)
    : ((await readWorkDocument(id)) as SavedDocument | null);
  if (!document) throw new Error('Its settings are damaged.');
  const { answers, history, ...told } = record;
  // What was done to it stays its own (as Lightroom's): the copy begins anew.
  const past = new Set(history?.past.assets);
  const its = (asset: string) => !past.has(asset);
  const assets = new Map<string, Blob>();
  for (const asset of record.assets.filter(its)) {
    const blob = await readWorkAsset(id, asset);
    if (blob) assets.set(asset, blob);
  }
  const thumb =
    as?.thumb.blob ?? (record.thumb ? await readWorkThumb(id) : null);
  const now = Date.now();
  // What its file came with is the copy's too; no snapshot taken is.
  const opened = openedAlone(await readWorkSnapshots(id).catch(() => []));
  // What models drew for its layers goes with them.
  const drawn = answers && { ...NO_ANSWERS, document: answers.document };
  const copy: WorkRecord = {
    ...told,
    assets: record.assets.filter(its),
    linked: Object.fromEntries(
      Object.entries(record.linked).filter(([asset]) => its(asset)),
    ),
    ...(drawn
      ? { answers: { ...drawn, files: answerKeys(drawn), of: answers.of } }
      : {}),
    id: crypto.randomUUID(),
    name: as?.name ?? copyName(record.name),
    ...(as
      ? {
          edited: as.document.steps.length > 0,
          thumb: {
            type: as.thumb.blob.type,
            width: as.thumb.width,
            height: as.thumb.height,
          },
        }
      : {}),
    createdAt: now,
    updatedAt: now,
  };
  await writeWork({
    record: copy,
    document,
    ...(opened.length ? { snapshots: savedSnapshots(opened) } : {}),
    thumb: thumb ?? undefined,
    assets,
    kept: [],
  });
  for (const key of copy.answers?.files ?? []) {
    const file = await readWorkAnswer(id, key).catch(() => null);
    // One there is no room for is drawn again when the copy opens.
    if (file) await writeWorkAnswer(copy.id, key, file).catch(() => {});
  }
  putWork(copy, thumb ?? undefined);
  return copy.id;
}
