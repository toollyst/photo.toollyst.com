import {
  answerKeys,
  documentAssets,
  type History,
  type HistoryEntry,
  jobsOf,
  type KeptHistory,
  layersDigest,
  photosRead,
  readDocument,
  type SavedDocument,
  snapshotAssets,
} from '@photo/doc';
import { renderEngine, type Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  type AssetOrigin,
  addAsset,
  assetBlob,
  assetOrigin,
  caughtUp,
  createPhoto,
  discardPhoto,
  holdAssets,
  isProjectFile,
  letAssetsGo,
  noteDrawnWith,
  openClosedWith,
  openWithAnswers,
  openWithPast,
  type Photo,
  type PhotoOrigin,
  refOf,
  rememberDrawn,
  roomToOpen,
  setAssetOrigin,
  setPhotoOrigin,
  stampOf,
  unpackProject,
  usePhotoStore,
} from '../../../entities/photo';
import {
  type AssetLink,
  inWorkTurn,
  loadSmall,
  type MovedPhotos,
  madeAsset,
  photosMoved,
  readWorkAnswer,
  readWorkAsset,
  readWorkDocument,
  readWorkHistory,
  readWorkRecordOf,
  readWorkSmall,
  readWorkSnapshots,
  readWorkThumb,
  useWorksStore,
  type WorkRecord,
  type WorkSource,
} from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { shortenMiddle } from '../../../shared/lib/format';
import {
  isAvif,
  isHeic,
  isRaw,
  releaseImageAsset,
} from '../../../shared/lib/image';
import { rawToPng } from '../../../shared/lib/raw';
import { photoSources } from '../../../shared/platform';
import { decodedToPng, isDecodedHere } from '../lib/decoded-file';
import { heifToPicture } from '../lib/heic';
import { readLinkedParts } from '../lib/linked-parts';
import { versionProblem } from '../lib/version-problem';
import { blankCanvas } from './new-canvas';
import { pickPhotoFiles } from './open-photos';

/*
 * Opening a work again (Home's Recent, an agent's open_recent): its photo is
 * found where it is (docs/release-plan.md §5a), its layers go back on. When
 * the device can't find the photo (it moved, or was pasted, or the browser
 * keeps no file handles) the person picks it again. The pixels its layers
 * read from the person's files (a picture put on it, a Photoshop file's
 * layers) are read there again; a file that isn't where it was is asked
 * for before the work opens, and can be left out.
 */

/**
 * Why a work's photo has to be picked again: it isn't where it was, the
 * device kept no way to find it, or the browser wants the person to allow
 * reading it again (a click does: opening a work's address asks no one).
 */
export type PickReason = 'missing' | 'not-kept' | 'permission';

/** A file of the person's a work's layers read, not found where it was. */
export type MissingFile = {
  name: string;
  links: [string, AssetLink][];
};

/**
 * A work waiting for files its layers read: asked one at a time (`missing`,
 * the first is asked now); `finish` opens the work with what was found.
 */
export type WaitingWork = {
  id: string;
  name: string;
  missing: MissingFile[];
  found: Map<string, Found>;
  finish: (found: Map<string, Found>) => Promise<void>;
};

/** An asset's pixels read from a file again, and the file. */
type Found = { blob: Blob; origin: AssetOrigin };

/** The work whose photo the person is asked to pick again, if any. */
export const usePickAgainStore = create<{
  work: { id: string; name: string; reason: PickReason } | null;
  /** The work waiting for a file its layers read, if any. */
  waiting: WaitingWork | null;
}>()(() => ({ work: null, waiting: null }));

/** What opening a work came to. */
export type WorkOpening =
  | { opened: string }
  | { pick: PickReason | 'pictures' }
  | { problem: string };

/** The file typed as it was when opened, when the device didn't say. */
const typed = (file: File, record: WorkRecord) =>
  !file.type && record.source.kind === 'file' && record.source.type
    ? new File([file], file.name, {
        type: record.source.type,
        lastModified: file.lastModified,
      })
    : file;

/** Which of the other photos in its project file the work's photo is, if one. */
const inProjectOf = (record: WorkRecord) =>
  record.source.kind === 'file' ? record.source.inProject : undefined;

/** Where the work's photo came from: that file, or a photo in it. */
const originIn = (
  record: WorkRecord,
  file: File,
  ref?: string | null,
): PhotoOrigin => {
  const inProject = inProjectOf(record);
  return { kind: 'file', file, ref, ...(inProject ? { inProject } : {}) };
};

/**
 * What a converted picture's file was: its own size when the conversion
 * drew it smaller (a HEIC larger than this device's canvas: the photo
 * opened smaller, and says so, `createPhoto`'s `original`), and its bits
 * a sample when it was read deeper than the 8 the picture has (a 16-bit
 * TIFF: the photo keeps them).
 */
const convertedFrom = new WeakMap<Blob, { original?: Size; bits?: number }>();

/** A converted picture, what its file was noted. */
function converted({
  blob,
  original,
  bits,
}: {
  blob: Blob;
  original?: Size;
  bits?: number;
}) {
  if (original || bits) convertedFrom.set(blob, { original, bits });
  return blob;
}

/**
 * The picture to open: a project file's photo (or the other photo in it
 * `inProject` names), a HEIC photo as JPEG, a deep HEIC or AVIF at its depth.
 */
export async function pictureOf(file: File, inProject?: string): Promise<Blob> {
  if (isProjectFile(file)) {
    const project = await unpackProject(file, ...(await roomToOpen()));
    if (!inProject) return project.source.blob;
    const other = project.photos?.[inProject];
    if (!other) throw new Error('The photo isn’t in that project file.');
    return other.source.blob;
  }
  if (isHeic(file) || isAvif(file)) {
    return converted(await heifToPicture(file));
  }
  if (isRaw(file)) return converted(await rawToPng(file));
  if (isDecodedHere(file)) return converted(await decodedToPng(file));
  return file;
}

/** Says when the photo isn't quite the one the work was made on. */
function tellDifferences(
  record: WorkRecord,
  size: { width: number; height: number },
  file: File | null,
) {
  // Its size was never more than about right: nothing was made on it yet.
  if (record.unopened) return;
  const name = shortenMiddle(record.name);
  const shape = (each: { width: number; height: number }) =>
    each.width / each.height;
  if (Math.abs(shape(size) / shape(record) - 1) > 0.01) {
    toast.add({
      type: 'warning',
      title: translate('This photo has a different shape'),
      description: translate(
        '{name} was edited on a photo of another shape, so its layers may sit differently.',
        { name },
      ),
      timeout: 8000,
    });
    return;
  }
  if (size.width !== record.width || size.height !== record.height) {
    toast.add({
      type: 'info',
      title: translate('This photo is a different size'),
      description: translate(
        '{name} was edited on a photo of another size. Its layers keep their places on it.',
        { name },
      ),
    });
    return;
  }
  const source = record.source;
  if (
    file &&
    source.kind === 'file' &&
    source.size !== null &&
    (file.size !== source.size ||
      (source.modified !== null && file.lastModified !== source.modified))
  ) {
    toast.add({
      type: 'info',
      title: translate('The photo changed'),
      description: translate(
        '{name} was saved again since you edited it. Your layers are on it as it is now.',
        { name },
      ),
    });
  }
}

/**
 * Whether a file is the very one that `was` read: found where it was, as it
 * was. One picked again may be another, and says nothing of when it was made.
 */
const isSameFile = (
  was: Pick<AssetLink, 'size' | 'modified'> & { ref: string | null },
  origin: Pick<AssetOrigin, 'file' | 'ref' | 'now'>,
) => {
  const { size, modified } = stampOf(origin);
  return (
    !!origin.ref &&
    origin.ref === was.ref &&
    size === was.size &&
    modified === was.modified
  );
};

/**
 * Whether the photo is on the very files the work's settings were last on:
 * its own, and those its layers read, which are here by now.
 */
function isOnSameFiles(
  { source, linked, history }: WorkRecord,
  origin: PhotoOrigin,
): boolean {
  const isSamePhoto =
    source.kind === 'file' && origin.kind === 'file'
      ? isSameFile(source, origin)
      : source.kind === origin.kind;
  return (
    isSamePhoto &&
    Object.entries(linked).every(([id, link]) => {
      if (history?.past.assets.includes(id)) return true;
      const from = assetOrigin(id);
      return !!from && isSameFile(link, from);
    })
  );
}

/** A file the device finds again, as it is now; null when it can't. */
async function fileAt(ref: string): Promise<File | null> {
  let found = await photoSources().open(ref);
  if (found === 'needs-permission') {
    const allowed = await photoSources()
      .request(ref)
      .catch(() => false);
    if (allowed) found = await photoSources().open(ref);
  }
  return found instanceof File ? found : null;
}

/** What stands in for a work's file while it is away: the small copy kept of it. */
type StandIn = {
  origin: PhotoOrigin & { kind: 'file' };
  picture: () => Promise<Blob>;
};

/** The small copy of a work's photo, or of another work's on the same file; null when none was kept. */
async function standInOf(record: WorkRecord): Promise<StandIn | null> {
  const { source } = record;
  if (source.kind !== 'file' || source.project) return null;
  const small = await loadSmall().catch(() => null);
  if (!small) return null;
  const of = small[record.id]
    ? record.id
    : source.ref &&
      useWorksStore
        .getState()
        .works?.find(
          (each) =>
            small[each.id] &&
            each.source.kind === 'file' &&
            each.source.ref === source.ref,
        )?.id;
  const kept = of ? await readWorkSmall(of).catch(() => null) : null;
  if (!of || !kept) return null;
  const { name, type, ref } = source;
  const now = {
    size: source.size ?? kept.size,
    modified: source.modified ?? 0,
  };
  const file = new File([kept], name, { type, lastModified: now.modified });
  return {
    origin: { kind: 'file', file, ref, now, small: small[of].side },
    // As large as the photo is: every size and place on it is the same.
    picture: async () =>
      isRaw(file)
        ? converted(await rawToPng(file))
        : renderEngine.smallPicture(
            kept,
            record.width,
            record.height,
            smallAs(type, 0.95),
          ),
  };
}

/**
 * The file a photo is kept small as, and large again for its pixels: one
 * that may be see-through stays so.
 */
export const smallAs = (type: string, quality: number) => ({
  type: /png|webp|avif|gif|tiff/.test(type) ? 'image/webp' : 'image/jpeg',
  quality,
});

/** Says that a photo's file is away, and what is worked on instead. */
function tellStandIn(name: string, side: number) {
  toast.add({
    type: 'info',
    title: translate('{name} is on its small copy', {
      name: shortenMiddle(name),
    }),
    description: translate(
      'Its file isn’t here now, so it shows {side} px a side. Your edits go on the photo itself once it is back.',
      { side },
    ),
    timeout: 8000,
  });
}

/**
 * The pixels of the work's linked assets, read from the person's files
 * again, and the files that aren't where they were (or no longer have the
 * part). Assets here already (another open photo uses them) are skipped,
 * and those only its history draws: they are read when it is gone back to.
 */
async function findLinked(record: WorkRecord, standIn?: StandIn | null) {
  const byFile = new Map<string, [string, AssetLink][]>();
  const past = new Set(record.history?.past.assets);
  for (const [id, link] of Object.entries(record.linked)) {
    if (assetBlob(id) || past.has(id)) continue;
    byFile.set(link.ref, [...(byFile.get(link.ref) ?? []), [id, link]]);
  }
  const found = new Map<string, Found>();
  const missing: MissingFile[] = [];
  for (const [ref, links] of byFile) {
    const own = standIn?.origin.ref === ref ? standIn.origin : null;
    const file = own?.file ?? (await fileAt(ref).catch(() => null));
    const read = file
      ? await readLinkedParts(file, links).catch(() => new Map<string, Blob>())
      : new Map<string, Blob>();
    for (const [id, link] of links) {
      const blob = read.get(id);
      if (file && blob) {
        found.set(id, {
          blob,
          origin: {
            file,
            part: link.part,
            ref,
            ...(own?.now ? { now: own.now } : {}),
          },
        });
      }
    }
    const left = links.filter(([id]) => !read.has(id));
    if (left.length) missing.push({ name: links[0][1].name, links: left });
  }
  return { found, missing };
}

/** Reads the pixels of a file of the person's again, for whoever draws them (`holdAssets`); whether they are here. */
export async function readLinkedAsset(
  id: string,
  link: AssetLink,
): Promise<boolean> {
  if (assetBlob(id)) return true;
  const file = await fileAt(link.ref).catch(() => null);
  const blob =
    file &&
    (await readLinkedParts(file, [[id, link]]).catch(() => null))?.get(id);
  if (!file || !blob) return false;
  addAsset(blob, id);
  setAssetOrigin(id, { file, part: link.part, ref: link.ref });
  return true;
}

/**
 * A work's photo, with its layers and their pixels, ready to be added. Its
 * pixels come in first: the layers draw them as soon as the photo runs.
 * `quiet`: one that had to open smaller says nothing of it.
 */
async function photoOf(
  record: WorkRecord,
  picture: Blob,
  origin: PhotoOrigin,
  found: Map<string, Found>,
  { quiet = false }: { quiet?: boolean } = {},
): Promise<Photo> {
  const written = await readWorkDocument(record.id);
  const document = readDocument(written);
  // Snapshots another version of the app wrote stay as they are, unread.
  const snapshots = await readWorkSnapshots(record.id).catch(() => undefined);
  for (const [id, { blob, origin: from }] of found) {
    addAsset(blob, id);
    setAssetOrigin(id, from);
  }
  // The photo's own pixels are no layer's; what only its history draws waits.
  const others = [
    ...madeAsset(record.source),
    ...(record.history?.past.assets ?? []),
  ];
  // The record is written after the layers: one a save cut short left behind
  // doesn't name yet what they draw (or names it as its history's).
  const named = new Set([
    ...record.assets.filter((id) => !others.includes(id)),
    ...documentAssets(document),
    ...snapshotAssets(snapshots ?? []),
  ]);
  for (const id of named) {
    if (assetBlob(id)) continue;
    const blob = await readWorkAsset(record.id, id);
    if (blob) addAsset(blob, id);
  }
  // One larger than this device edits opens smaller, and says so.
  const was = convertedFrom.get(picture);
  const { photo } = await createPhoto(picture, record.name, record.id, {
    original: was?.original,
    // A canvas made again keeps the bits of the file its layers came from.
    bits: was?.bits ?? (origin.kind === 'canvas' ? record.bits : undefined),
    quiet,
  });
  setPhotoOrigin(photo.id, origin);
  // As it was left: its files, and the layers its answers were kept with.
  const small = (await loadSmall().catch(() => null))?.[record.id];
  const same =
    isOnSameFiles(record, origin) &&
    // What was drawn on its small copy is not the photo's own.
    !(small?.used && origin.kind === 'file' && !origin.small) &&
    (!record.answers ||
      record.answers.of === layersDigest(written as SavedDocument));
  // What models answered for it: none is asked again.
  if (record.answers) {
    const read = answerKeys(record.answers).map(
      async (key) =>
        [key, await readWorkAnswer(record.id, key).catch(() => null)] as const,
    );
    const files = (await Promise.all(read)).flatMap(([key, file]) =>
      file ? [[key, file] as const] : [],
    );
    openWithAnswers(
      photo.id,
      record.answers,
      Object.fromEntries(files),
      document,
      same,
    );
  }
  return {
    ...photo,
    ...document,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    otherSince: same ? record.otherSince : Date.now(),
    info: record.info,
    snapshots,
  };
}

/** The pixels the app made that a work's photo is, as they were kept. */
async function madePicture(
  record: WorkRecord,
  source: WorkSource & { kind: 'made' },
): Promise<{ picture: Blob; origin: PhotoOrigin }> {
  const picture = await readWorkAsset(record.id, source.asset);
  if (!picture) throw new Error('Its pixels are gone.');
  return { picture, origin: { ...source, file: record.file } };
}

/**
 * A work's photo found where it is, asking the person nothing; null when it
 * isn't there, or they would have to be asked.
 */
async function foundPhoto(id: string): Promise<Photo | null> {
  const record = await inWorkTurn(id, () => readWorkRecordOf(id));
  if (!record) return null;
  const { source } = record;
  const kept =
    source.kind === 'file' && source.ref
      ? await photoSources().open(source.ref)
      : null;
  const standIn =
    source.kind === 'file' && !(kept instanceof File)
      ? await standInOf(record)
      : null;
  const { found } = await findLinked(record, standIn);
  if (source.kind === 'canvas') {
    const picture = await blankCanvas(
      record.width,
      record.height,
      source.background ?? 'transparent',
    );
    return photoOf(record, picture, source, found, { quiet: true });
  }
  if (source.kind === 'made') {
    const { picture, origin } = await madePicture(record, source);
    return photoOf(record, picture, origin, found, { quiet: true });
  }
  if (standIn) {
    const picture = await standIn.picture();
    return photoOf(record, picture, standIn.origin, found, { quiet: true });
  }
  if (!(kept instanceof File)) return null;
  const file = typed(kept, record);
  const picture = await pictureOf(file, inProjectOf(record));
  const origin = originIn(record, file, source.ref);
  return photoOf(record, picture, origin, found, { quiet: true });
}

/**
 * The photos a work's layers read (one put on it, those of a collage, what
 * its colors match), and those they read in turn, that aren't open: their
 * works opened with it, so it is as it was. Each once, whichever reads
 * which, after those it reads itself; one that can't be found is left
 * out, and the layer says so.
 */
async function referencesOf(id: string): Promise<Photo[]> {
  const document = readDocument(await readWorkDocument(id));
  const seen = new Set([id]);
  const found = new Map<string, Photo>();
  let next = photosRead(document.steps);
  while (next.length) {
    const asked = next.filter((each) => !seen.has(each));
    next = [];
    for (const each of asked) seen.add(each);
    await eachOf(asked, 4, async (each) => {
      const here = usePhotoStore.getState().photos[each];
      const photo = here ?? (await foundPhoto(each).catch(() => null));
      if (!photo) return;
      if (!here) found.set(each, photo);
      next.push(...photosRead(photo.steps));
    });
  }
  // Each after what it reads itself, as they are drawn.
  const references: Photo[] = [];
  const put = (each: string) => {
    const photo = found.get(each);
    if (!photo) return;
    found.delete(each);
    photosRead(photo.steps).forEach(put);
    references.push(photo);
  };
  for (const each of [...found.keys()]) put(each);
  return references;
}

type Closed = { photo: Photo; close: () => void };

/** A work's photo and those its layers read, made for whoever draws it apart. */
async function madeClosed(id: string): Promise<Closed | null> {
  // Its pixels are its own until it is let go of: another may be drawn with
  // the same, and be done sooner.
  const own = await readWorkDocument(id)
    .then((kept) => documentAssets(readDocument(kept)))
    .catch(() => []);
  const letGo = holdAssets(own);
  const photo = await foundPhoto(id).catch((error) => {
    letGo();
    throw error;
  });
  if (!photo) {
    letGo();
    return null;
  }
  const references = await referencesOf(id).catch(() => []);
  for (const each of references) {
    if (!each.steps.length) continue;
    void renderEngine
      .run(each.id, jobsOf(each), { onStep: () => {}, onOutput: () => {} })
      .catch(() => {});
  }
  return {
    photo,
    close() {
      const { photos } = usePhotoStore.getState();
      for (const each of [photo, ...references]) {
        // One opened meanwhile is the person's: only what was made here goes.
        if (photos[each.id]) releaseImageAsset(each.source);
        else discardPhoto(each);
      }
      letGo();
      letAssetsGo([...own, ...references.flatMap(documentAssets)]);
    },
  };
}

/** The works drawn apart now, each made once however many look at it. */
const apart = new Map<string, { uses: number; made: Promise<Closed | null> }>();
let looks = 0;

/**
 * A work's photo with its layers, to be drawn apart: it is not among the
 * open ones, nor are the photos its layers read, which are drawn already.
 * `key` is what it is drawn under in the engine: its id, or a name of its own
 * where something else draws it already. Whoever asked lets go of them
 * (`close`). Null when its file isn't there, or would have to be asked for.
 */
export async function closedPhoto(
  id: string,
): Promise<(Closed & { key: string }) | null> {
  const first = !apart.has(id);
  const here = apart.get(id) ?? { uses: 0, made: madeClosed(id) };
  apart.set(id, here);
  here.uses++;
  let isLetGo = false;
  const letGo = () => {
    if (isLetGo) return;
    isLetGo = true;
    here.uses--;
    if (here.uses) return;
    if (apart.get(id) === here) apart.delete(id);
    void here.made.then(
      (made) => made?.close(),
      () => {},
    );
  };
  try {
    const made = await here.made;
    if (!made) {
      letGo();
      return null;
    }
    if (first) return { photo: made.photo, key: id, close: letGo };
    // Its layers may have changed since it was made for the other.
    const document = readDocument(await readWorkDocument(id));
    const assets = documentAssets(document);
    const drop = holdAssets(assets);
    for (const asset of assets) {
      const blob = assetBlob(asset) ? null : await readWorkAsset(id, asset);
      if (blob) addAsset(blob, asset);
    }
    const key = `apart:${id}:${++looks}`;
    void renderEngine.open(key, made.photo.source.blob);
    return {
      photo: { ...made.photo, ...document },
      key,
      close() {
        renderEngine.close(key);
        drop();
        letAssetsGo(assets);
        letGo();
      },
    };
  } catch (error) {
    letGo();
    throw error;
  }
}

/** How a work opens. */
type OpenHow = {
  /** Whether the person is asked for files that aren't found. */
  ask?: boolean;
  /** Among the open photos, the one shown staying in front. */
  behind?: boolean;
};

/**
 * Opens the work on `picture` once the files its layers read are found.
 * When one isn't, asks for it first (`ask`), or opens without it.
 */
async function openOn(
  record: WorkRecord,
  picture: Blob,
  origin: PhotoOrigin,
  { ask = true, behind = false }: OpenHow = {},
  standIn: StandIn | null = null,
): Promise<WorkOpening> {
  const { found, missing } = await findLinked(record, standIn);
  if (!missing.length || !ask) {
    return { opened: await putOn(record, picture, origin, found, behind) };
  }
  usePickAgainStore.setState({
    waiting: {
      id: record.id,
      name: record.name,
      missing,
      found,
      finish: async (all) => {
        await putOn(record, picture, origin, all).catch((error) =>
          failed(record, error),
        );
      },
    },
  });
  return { pick: 'pictures' };
}

/**
 * Puts the work on `picture`, with its layers and their pixels: in the
 * work's turn, as it is written then (a photo that just closed, what was
 * said about it while it was opening), and in the store before anything
 * else may write it. The photos it takes from go in with it, not
 * among the open ones, so it is never drawn without them.
 */
async function putOn(
  asked: WorkRecord,
  picture: Blob,
  origin: PhotoOrigin,
  found: Map<string, Found>,
  behind = false,
): Promise<string> {
  // Before its turn: each of theirs is a turn of its own.
  const references = await referencesOf(asked.id).catch(() => []);
  return inWorkTurn(asked.id, async () => {
    if (usePhotoStore.getState().photos[asked.id]) {
      for (const each of references) releaseImageAsset(each.source);
      if (!behind) usePhotoStore.getState().openPhoto(asked.id);
      return asked.id;
    }
    const record = (await readWorkRecordOf(asked.id)) ?? asked;
    return putRecordOn(record, picture, origin, found, references, behind);
  });
}

/** What was done to a work's photo, read as its picture is. */
type Before = { record: WorkRecord; kept: KeptHistory<HistoryEntry> | null };

async function beforeOf(record: WorkRecord | null): Promise<Before | null> {
  if (!record) return null;
  return { record, kept: await readWorkHistory(record).catch(() => null) };
}

/**
 * The photo's history goes on from there: which it is, given to the store
 * with it. What only the history draws is read once a layer asks.
 */
function goOn(
  photo: Photo,
  { record, kept }: Before,
): History<HistoryEntry> | null {
  if (!kept) return null;
  const { past = { assets: [], answers: [] } } = record.history ?? {};
  for (const [document, drawn] of kept.drawn) noteDrawnWith(document, drawn);
  rememberDrawn(photo.id, kept.drawn.values());
  openWithPast(photo.id, past, {
    async asset(id) {
      const link = record.linked[id];
      if (link) return readLinkedAsset(id, link);
      const blob = await readWorkAsset(record.id, id);
      if (blob) addAsset(blob, id);
    },
    answer: (key) => readWorkAnswer(record.id, key),
  });
  return caughtUp(kept.history, photo);
}

const historiesOf = (
  photos: readonly Photo[],
  befores: readonly (Before | null)[],
) =>
  new Map(
    photos.flatMap((each) => {
      const before = befores.find((of) => of?.record.id === each.id);
      const history = before && goOn(each, before);
      return history ? [[each.id, history] as const] : [];
    }),
  );

/** Puts photos others read in the store, not among the open ones; one opened meanwhile is as the person has it. */
function putUnseen(
  references: readonly Photo[],
  befores: readonly (Before | null)[],
) {
  const { photos, addPhotos } = usePhotoStore.getState();
  const more = references.filter((each) => {
    const isHere = !!photos[each.id];
    if (isHere) releaseImageAsset(each.source);
    return !isHere;
  });
  addPhotos(more, { open: false, histories: historiesOf(more, befores) });
}

const readBefore = async (id: string) =>
  beforeOf(await readWorkRecordOf(id).catch(() => null));

/** Opens a work out of sight, with those its layers read, for a photo that reads it: found where it is, nobody asked. */
async function openUnseen(id: string) {
  const photo = await foundPhoto(id);
  if (!photo) return;
  const all = [...(await referencesOf(id).catch(() => [])), photo];
  putUnseen(all, await Promise.all(all.map((each) => readBefore(each.id))));
}

/** Photos an edit of a history shows open as it is gone back to. Returns how to stop. */
export function startOpeningUnseen(): () => void {
  openClosedWith(openUnseen);
  return () => openClosedWith(null);
}

async function putRecordOn(
  record: WorkRecord,
  picture: Blob,
  origin: PhotoOrigin,
  found: Map<string, Found>,
  references: readonly Photo[],
  behind: boolean,
): Promise<string> {
  // Read while its picture is.
  const reading = [
    beforeOf(record),
    ...references.map(({ id }) => readBefore(id)),
  ];
  const photo = await photoOf(record, picture, origin, found, {
    quiet: behind,
  });
  const befores = await Promise.all(reading);
  // Its thumbnail shows until its layers are calculated, never step by step.
  const thumb = record.thumb ? await readWorkThumb(record.id) : null;
  putUnseen(references, befores);
  const histories = historiesOf([photo], befores);
  usePhotoStore.getState().addPhotos(
    [
      {
        ...photo,
        firstLook:
          thumb && record.thumb
            ? {
                url: URL.createObjectURL(thumb),
                width: record.thumb.width,
                height: record.thumb.height,
                owned: true,
              }
            : undefined,
      },
    ],
    { open: behind ? 'behind' : false, histories },
  );
  if (!behind) usePhotoStore.getState().openPhoto(photo.id);
  return photo.id;
}

const failed = (record: { name: string } | null, error: unknown) => {
  const problem =
    versionProblem(error) ?? translate('Its settings are damaged.');
  toast.add({
    type: 'error',
    title: translate("Couldn't open {name}", {
      name: shortenMiddle(record?.name ?? ''),
    }),
    description: problem,
  });
  return { problem };
};

/**
 * Opens a work: shows it when it is open already, else finds its photo and
 * puts its layers back on. Call it on a click: a browser may ask to read
 * the photo again. When the photo can't be found, asks the person to pick
 * it (the Pick again dialog) unless `ask` is false.
 */
export async function openWork(
  id: string,
  { ask = true, behind = false }: OpenHow = {},
): Promise<WorkOpening> {
  if (usePhotoStore.getState().photos[id]) {
    if (!behind) usePhotoStore.getState().openPhoto(id);
    return { opened: id };
  }
  // After what waits to be written of it (it just closed).
  const record = await inWorkTurn(id, () => readWorkRecordOf(id));
  if (!record) {
    return failed(null, new Error('gone'));
  }
  const { source } = record;
  try {
    if (source.kind === 'canvas') {
      const picture = await blankCanvas(
        record.width,
        record.height,
        source.background ?? 'transparent',
      );
      return await openOn(record, picture, source, { ask, behind });
    }
    if (source.kind === 'made') {
      const { picture, origin } = await madePicture(record, source);
      return await openOn(record, picture, origin, { ask, behind });
    }
    let found = source.ref ? await photoSources().open(source.ref) : 'missing';
    if (found === 'needs-permission' && source.ref) {
      // Without a click (a work's address opening) the browser won't ask.
      const allowed = await photoSources()
        .request(source.ref)
        .catch(() => false);
      found = allowed
        ? await photoSources().open(source.ref)
        : 'needs-permission';
    }
    if (found instanceof File) {
      const file = typed(found, record);
      const opening = await openOn(
        record,
        await pictureOf(file, inProjectOf(record)),
        originIn(record, file, source.ref),
        { ask, behind },
      );
      if ('opened' in opening) {
        const photo = usePhotoStore.getState().photos[opening.opened];
        if (photo && !behind) tellDifferences(record, photo.source, file);
      }
      return opening;
    }
    const standIn = await standInOf(record);
    if (standIn) {
      const { origin } = standIn;
      const opening = await openOn(
        record,
        await standIn.picture(),
        origin,
        { ask, behind },
        standIn,
      );
      if ('opened' in opening && !behind) {
        tellStandIn(record.name, origin.small ?? 0);
      }
      return opening;
    }
    const reason: PickReason =
      found === 'needs-permission'
        ? 'permission'
        : source.ref
          ? 'missing'
          : 'not-kept';
    if (ask) {
      usePickAgainStore.setState({
        work: { id, name: source.name, reason },
      });
    }
    return { pick: reason };
  } catch (error) {
    return failed(record, error);
  }
}

/** Shows a photo: an open one, or its work opened. */
export function showPhoto(id: string) {
  void openWork(id);
}

/**
 * Opens several works together, the first shown and the rest beside it in
 * the strip as each is read. Those whose files aren't found are named at
 * the end, never asked for one after another.
 */
export async function openWorks(ids: readonly string[]): Promise<void> {
  const [first, ...rest] = ids;
  if (first === undefined) return;
  await openWork(first);
  const missing: string[] = [];
  for (const id of rest) {
    const opening = await openWork(id, { ask: false, behind: true });
    if ('pick' in opening) missing.push(id);
  }
  if (!missing.length) return;
  toast.add({
    type: 'warning',
    title:
      missing.length === 1
        ? translate('1 photo isn’t where it was')
        : translate('{count} photos aren’t where they were', {
            count: missing.length,
          }),
    description: translate('Open each on its own to find its file.'),
  });
}

/**
 * Opens a work on a photo the person picked again: its layers go on it, and
 * they are told when it isn't the same shape or size.
 */
async function openWorkOn(id: string, file: File): Promise<WorkOpening> {
  const record = await readWorkRecordOf(id);
  if (!record) return failed(null, new Error('gone'));
  try {
    const opening = await openOn(
      record,
      await pictureOf(file, inProjectOf(record)),
      originIn(record, file),
    );
    if ('opened' in opening) {
      const photo = usePhotoStore.getState().photos[opening.opened];
      if (photo) tellDifferences(record, photo.source, null);
    }
    return opening;
  } catch (error) {
    return failed(record, error);
  }
}

/** The picker for the work being asked about; opens it on what is picked. */
export async function pickWorkPhoto(id: string): Promise<WorkOpening | null> {
  const [file] = await pickPhotoFiles({ multiple: false });
  if (!file) return null;
  usePickAgainStore.setState({ work: null });
  const record = await inWorkTurn(id, () => readWorkRecordOf(id));
  if (record?.source.kind === 'file') {
    await findBeside(id, record.source.ref, file);
  }
  return openWorkOn(id, file);
}

/**
 * The person found a file again (`file`, `was` before): the photos gone
 * from beside where it was, that are beside it now, are found too, and
 * they are told how many. Each one that moved, by its old reference.
 */
async function findBeside(
  id: string,
  was: string | null,
  file: File,
): Promise<MovedPhotos> {
  const to = await refOf({ file });
  if (!was || !to) return {};
  const moved: MovedPhotos = await photoSources()
    .moved(was, to)
    .catch(() => ({}));
  if (!Object.keys(moved).length) return moved;
  const count = await photosMoved(moved, id);
  if (!count) return moved;
  toast.add({
    type: 'success',
    title:
      count === 1
        ? translate('1 more photo found')
        : translate('{count} more photos found', { count }),
    description: translate('They were in the folder that moved.'),
  });
  return moved;
}

/** The waiting work goes on to its next missing file, or opens. */
async function next(waiting: WaitingWork, missing: MissingFile[]) {
  if (missing.length) {
    usePickAgainStore.setState({ waiting: { ...waiting, missing } });
    return;
  }
  usePickAgainStore.setState({ waiting: null });
  await waiting.finish(waiting.found);
}

/**
 * Asks for the file the waiting work is asking about; its layers read it
 * from there on. False when the picked file isn't one with what they read.
 */
export async function findWaitingFile(): Promise<boolean | null> {
  const waiting = usePickAgainStore.getState().waiting;
  const [asked, ...rest] = waiting?.missing ?? [];
  if (!waiting || !asked) return null;
  const [file] = await pickPhotoFiles({ multiple: false, projects: true });
  if (!file) return null;
  const read = await readLinkedParts(file, asked.links).catch(
    () => new Map<string, Blob>(),
  );
  if (read.size < asked.links.length) return false;
  for (const [id, link] of asked.links) {
    const blob = read.get(id);
    if (blob)
      waiting.found.set(id, { blob, origin: { file, part: link.part } });
  }
  // Others it asks for may have moved with that one.
  const moved = await findBeside(waiting.id, asked.links[0][1].ref, file);
  const left: MissingFile[] = [];
  for (const each of rest) {
    const ref = moved[each.links[0][1].ref];
    const there = ref ? await fileAt(ref).catch(() => null) : null;
    const parts =
      there && (await readLinkedParts(there, each.links).catch(() => null));
    if (!there || !parts || parts.size < each.links.length) {
      left.push(each);
      continue;
    }
    for (const [id, { part }] of each.links) {
      const blob = parts.get(id);
      if (blob)
        waiting.found.set(id, { blob, origin: { file: there, part, ref } });
    }
  }
  await next(waiting, left);
  return true;
}

/** Opens the waiting work without the file it is asking about. */
export async function skipWaitingFile() {
  const waiting = usePickAgainStore.getState().waiting;
  if (waiting) await next(waiting, waiting.missing.slice(1));
}
