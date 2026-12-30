import {
  answerKeys,
  documentAssets,
  isEmptyInfo,
  isOtherVersion,
  NEWER_VERSION,
  OLDER_VERSION,
  type PhotoAnswers,
  type PhotoDocument,
  type PhotoInfo,
  readAnswers,
  readDocument,
  readInfo,
  readSnapshots,
  type SavedDocument,
  type SavedSnapshot,
  type Snapshot,
  savedDocument,
  savedSnapshots,
  snapshotAssets,
} from '@photo/doc';
import { FLOAT_TIFF_TYPE, isFloatTiff } from '@photo/engine';
import { extensionFor } from '../../../shared/lib/format';
import {
  createZip,
  listZip,
  readZip,
  type ZipListing,
} from '../../../shared/lib/zip';

/*
 * A project file (.toollyst): one photo with every layer kept editable, and
 * the other photos its layers read (an image placed from one, a collage's,
 * a PDF's pages …), each with its own layers. A ZIP of
 *   project.json        the manifest: format, version, the photo's id, name,
 *                       document, what the person said about it, its
 *                       snapshots; the other photos the same way, by id
 *   source.<ext>        the photo as it was opened
 *   photos/<n>.<ext>    each other photo as it was opened
 *   assets/<id>.<ext>   kept pixels the layers draw: the app's (merged,
 *                       rasterized …) as float TIFFs (.tif), as they are
 *   answers/<key>       what models drew for the layers, so opening it asks
 *                       no model again; without them it opens all the same
 * Files are stored, not compressed: the pictures are compressed already.
 * The manifest's `version` is the file's layout; each document inside keeps
 * its own (doc's DOCUMENT_VERSION). Only this version's of each reads:
 * nothing was released before it.
 */

export const PROJECT_EXTENSION = '.toollyst';
export const PROJECT_TYPE = 'application/vnd.toollyst.project+zip';

const FORMAT = 'toollyst-photo-project';
const MANIFEST = 'project.json';

/** The layout of a project file this version writes. 2: the photos its layers read go in. */
export const PROJECT_VERSION = 2;

/** A photo as the manifest keeps it; its picture is a file beside it. */
type PhotoEntry = {
  name: string;
  createdAt: number;
  updatedAt: number;
  /** `Photo.otherSince`; left out when it never did. */
  otherSince?: number;
  /** `bits`: the bits a sample of the file it opened from, when more than 8. */
  source: {
    file: string;
    type: string;
    width: number;
    height: number;
    bits?: number;
  };
  document: SavedDocument;
  /** What the person said about it (stars, keywords, title …); left out when nothing. */
  info?: PhotoInfo;
  /** Its snapshots; left out when none. */
  snapshots?: SavedSnapshot[];
  /** Which of what models drew (`drawn`) its layers and its snapshots' use; left out when none. */
  answers?: PhotoAnswers;
};

type Manifest = PhotoEntry & {
  format: typeof FORMAT;
  version: number;
  /** The photo's id when it was saved: what the other photos' layers name it by. */
  id?: string;
  /** By asset id: every photo's in the file. */
  assets: Record<string, { file: string; type: string }>;
  /** What models drew for the layers of every photo in the file, by key. */
  drawn?: Record<string, { file: string }>;
  /** The other photos its layers read, by their id when it was saved. */
  photos?: Record<string, PhotoEntry>;
};

/** One photo of a project file. */
export type ProjectPhoto = {
  name: string;
  createdAt: number;
  updatedAt: number;
  otherSince?: number;
  /** `bits`: the bits a sample of the file it opened from, when more than 8 (`Photo.sourceBits`). */
  source: { blob: Blob; width: number; height: number; bits?: number };
  document: PhotoDocument;
  info?: PhotoInfo;
  snapshots?: Snapshot[];
  answers?: PhotoAnswers;
};

/** A photo as a project file holds it, with the photos its layers read. */
export type Project = ProjectPhoto & {
  /** Its id when saved, when the other photos' layers may read it too. */
  id?: string;
  /** The pixels its and the other photos' layers and snapshots draw, by asset id. */
  assets: Map<string, Blob>;
  /** What models drew for them, by key; those that are here. */
  drawn?: Map<string, Blob>;
  /** The other photos its layers read (and theirs read), by their id when saved. */
  photos?: Record<string, ProjectPhoto>;
};

/** Whether a file is a project file, by its name (systems give it no type). */
export const isProjectFile = (file: File) =>
  file.name.toLowerCase().endsWith(PROJECT_EXTENSION);

/** "beach.jpg" → "beach.toollyst" */
export const projectName = (name: string) =>
  `${name.replace(/\.[^.]+$/, '') || 'photo'}${PROJECT_EXTENSION}`;

/** The assets a photo of the file draws, its snapshots' too. */
const drawnBy = (photo: ProjectPhoto) => [
  ...documentAssets(photo.document),
  ...snapshotAssets(photo.snapshots ?? []),
];

/** A photo's manifest entry, its picture at `file`. */
function entryOf(photo: ProjectPhoto, file: string): PhotoEntry {
  const snapshots = photo.snapshots ?? [];
  return {
    name: photo.name,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
    ...(photo.otherSince ? { otherSince: photo.otherSince } : {}),
    source: {
      file,
      type: photo.source.blob.type,
      width: photo.source.width,
      height: photo.source.height,
      ...(photo.source.bits ? { bits: photo.source.bits } : {}),
    },
    document: savedDocument(photo.document),
    ...(photo.info && !isEmptyInfo(photo.info) ? { info: photo.info } : {}),
    ...(snapshots.length ? { snapshots: savedSnapshots(snapshots) } : {}),
    ...(photo.answers && answerKeys(photo.answers).length
      ? { answers: photo.answers }
      : {}),
  };
}

/**
 * Writes a project file. Only the assets the documents and snapshots use go
 * in; one that isn't in `assets` (its file wasn't found when the work
 * opened) is left out, and its layers draw nothing until it is put back.
 */
export async function packProject(project: Project): Promise<Blob> {
  const sourceFile = `source.${extensionFor(project.source.blob.type)}`;
  const files: { name: string; blob: Blob }[] = [
    { name: sourceFile, blob: project.source.blob },
  ];
  const others = Object.entries(project.photos ?? {});
  const photos: Record<string, PhotoEntry> = {};
  others.forEach(([id, photo], n) => {
    const file = `photos/${n + 1}.${extensionFor(photo.source.blob.type)}`;
    photos[id] = entryOf(photo, file);
    files.push({ name: file, blob: photo.source.blob });
  });
  const assets: Manifest['assets'] = {};
  for (const id of new Set([
    ...drawnBy(project),
    ...others.flatMap(([, photo]) => drawnBy(photo)),
  ])) {
    const blob = project.assets.get(id);
    if (!blob) continue;
    // The bytes as they are; the pixels the app made are float TIFFs.
    const type = (await isFloatTiff(blob))
      ? FLOAT_TIFF_TYPE
      : blob.type || 'image/png';
    const file = `assets/${id}.${extensionFor(type)}`;
    assets[id] = { file, type };
    files.push({ name: file, blob });
  }
  const drawn: NonNullable<Manifest['drawn']> = {};
  for (const [key, blob] of project.drawn ?? []) {
    drawn[key] = { file: `answers/${key}` };
    files.push({ name: drawn[key].file, blob });
  }
  const manifest: Manifest = {
    format: FORMAT,
    version: PROJECT_VERSION,
    ...(project.id ? { id: project.id } : {}),
    ...entryOf(project, sourceFile),
    assets,
    ...(Object.keys(drawn).length ? { drawn } : {}),
    ...(others.length ? { photos } : {}),
  };
  // The manifest first, so a reader finds what it is right away.
  const zip = await createZip([
    {
      name: MANIFEST,
      blob: new Blob([JSON.stringify(manifest)], { type: 'application/json' }),
    },
    ...files,
  ]);
  return new Blob([zip], { type: PROJECT_TYPE });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const DAMAGED = 'It is not a project file, or it is damaged.';
/** Why a project didn't open: the disk has no room for what is in it. */
export const NO_ROOM = 'There isn’t room on the disk to open this project.';

/** The manifest, when it is this layout version's. */
function readManifest(raw: unknown): Manifest {
  if (!isObject(raw) || raw.format !== FORMAT) throw new Error(DAMAGED);
  const version = Number(raw.version);
  if (!Number.isInteger(version)) throw new Error(DAMAGED);
  if (version > PROJECT_VERSION) throw new Error(NEWER_VERSION);
  if (version < PROJECT_VERSION) throw new Error(OLDER_VERSION);
  if (
    !isObject(raw.assets) ||
    (raw.photos !== undefined && !isObject(raw.photos)) ||
    (raw.id !== undefined && typeof raw.id !== 'string')
  ) {
    throw new Error(DAMAGED);
  }
  return raw as unknown as Manifest;
}

/** A photo of the file as its entry says, its picture read from `files`. */
function readPhoto(raw: unknown, files: Map<string, Blob>): ProjectPhoto {
  if (!isObject(raw)) throw new Error(DAMAGED);
  const entry = raw as Partial<PhotoEntry>;
  const { source, name } = entry;
  if (
    !isObject(source) ||
    typeof source.file !== 'string' ||
    typeof name !== 'string'
  ) {
    throw new Error(DAMAGED);
  }
  let document: PhotoDocument;
  let snapshots: Snapshot[];
  try {
    document = readDocument(entry.document);
    snapshots = readSnapshots(entry.snapshots);
  } catch (error) {
    if (isOtherVersion(error)) throw error;
    throw new Error(DAMAGED);
  }
  const picture = files.get(source.file);
  if (!picture) throw new Error(DAMAGED);
  const now = Date.now();
  const bits = Number(source.bits);
  return {
    name: name || 'Untitled',
    createdAt: Number(entry.createdAt) || now,
    updatedAt: Number(entry.updatedAt) || now,
    ...(Number(entry.otherSince)
      ? { otherSince: Number(entry.otherSince) }
      : {}),
    source: {
      blob: new Blob([picture], { type: String(source.type ?? '') }),
      width: Number(source.width) || 0,
      height: Number(source.height) || 0,
      ...(bits > 8 && bits <= 32 ? { bits } : {}),
    },
    document,
    info: readInfo(entry.info),
    snapshots,
    ...(entry.answers ? { answers: readAnswers(entry.answers) } : {}),
  };
}

/** Every file a manifest, or a part of it, names (each `file` in it). */
function filesNamed(raw: unknown, named = new Set<string>()): Set<string> {
  if (Array.isArray(raw)) for (const item of raw) filesNamed(item, named);
  else if (isObject(raw)) {
    for (const [key, value] of Object.entries(raw)) {
      if (key === 'file' && typeof value === 'string') named.add(value);
      else filesNamed(value, named);
    }
  }
  return named;
}

/**
 * Reads a project file. Throws saying why when it can't, and when what it
 * says it unpacks to is more than `room` bytes (the disk's); of what models
 * answered the largest is left out where only that doesn't fit. `least`:
 * bytes what it can't do without may take even so.
 */
export async function unpackProject(
  file: Blob,
  room = Number.POSITIVE_INFINITY,
  least = 0,
): Promise<Project> {
  let files: Map<string, Blob>;
  let raw: unknown;
  // Only the files the manifest names are unpacked.
  let wanted: Set<string>;
  let needs = 0;
  let more: ZipListing[];
  try {
    const listed = await readZip(file, (name) => name === MANIFEST);
    raw = JSON.parse((await listed.get(MANIFEST)?.text()) ?? '');
    const { drawn, ...rest } = isObject(raw) ? raw : {};
    wanted = filesNamed(rest);
    const all = await listZip(file);
    for (const { name, unpacked } of all)
      if (wanted.has(name)) needs += unpacked;
    const pictures = filesNamed(drawn);
    more = all.filter(({ name }) => pictures.has(name) && !wanted.has(name));
  } catch {
    throw new Error(DAMAGED);
  }
  // What it says it unpacks to must fit before anything is unpacked.
  if (needs > Math.max(room, least)) throw new Error(NO_ROOM);
  // What models answered comes while there is room, the small ones first:
  // without it, the model is asked again.
  more.sort((a, b) => a.unpacked - b.unpacked);
  for (const { name, unpacked } of more) {
    if (needs + unpacked > room) continue;
    needs += unpacked;
    wanted.add(name);
  }
  try {
    files = await readZip(file, (name) => wanted.has(name));
  } catch {
    throw new Error(DAMAGED);
  }
  const manifest = readManifest(raw);
  const photo = readPhoto(manifest, files);
  const photos: Record<string, ProjectPhoto> = {};
  for (const [id, entry] of Object.entries(manifest.photos ?? {})) {
    if (id === manifest.id) throw new Error(DAMAGED);
    photos[id] = readPhoto(entry, files);
  }
  const assets = new Map<string, Blob>();
  for (const [id, entry] of Object.entries(manifest.assets)) {
    const blob = isObject(entry) ? files.get(String(entry.file)) : undefined;
    if (!blob) throw new Error(DAMAGED);
    assets.set(id, new Blob([blob], { type: String(entry.type ?? '') }));
  }
  const drawn = new Map<string, Blob>();
  for (const [key, entry] of Object.entries(manifest.drawn ?? {})) {
    const blob = isObject(entry) ? files.get(String(entry.file)) : undefined;
    // One that isn't there is drawn again.
    if (blob) drawn.set(key, blob);
  }
  return {
    ...photo,
    ...(drawn.size ? { drawn } : {}),
    ...(manifest.id ? { id: manifest.id } : {}),
    assets,
    ...(Object.keys(photos).length ? { photos } : {}),
  };
}
