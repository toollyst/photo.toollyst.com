import {
  documentAssets,
  isEmptyInfo,
  type PhotoDocument,
  type PhotoInfo,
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
import { extensionFor } from '../../../shared/lib/format';
import { createZip, readZip } from '../../../shared/lib/zip';

/*
 * A project file (.toollyst): one photo with every layer kept editable. A
 * ZIP of
 *   project.json      the manifest: format, version, name, the document,
 *                     what the person said about it, its snapshots
 *   source.<ext>      the photo as it was opened
 *   assets/<id>.png   kept pixels the layers draw (merged, rasterized)
 * Files are stored, not compressed: the pictures are compressed already.
 * The manifest's `version` is the file's layout; the document inside keeps
 * its own (doc's DOCUMENT_VERSION), and each is migrated on
 * reading.
 */

export const PROJECT_EXTENSION = '.toollyst';
export const PROJECT_TYPE = 'application/vnd.toollyst.project+zip';

const FORMAT = 'toollyst-photo-project';
const MANIFEST = 'project.json';

/** The layout of a project file this version writes. */
export const PROJECT_VERSION = 1;

type Manifest = {
  format: typeof FORMAT;
  version: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  source: { file: string; type: string; width: number; height: number };
  /** By asset id. */
  assets: Record<string, { file: string; type: string }>;
  document: SavedDocument;
  /** What the person said about it (stars, keywords, title …); left out when nothing. */
  info?: PhotoInfo;
  /** Its snapshots; left out when none. Readers before them skip both. */
  snapshots?: SavedSnapshot[];
};

/**
 * Brings a manifest from the layout version it is keyed by to the next. Add
 * one whenever the layout changes, and bump PROJECT_VERSION.
 */
const MANIFEST_MIGRATIONS: Record<
  number,
  (manifest: Record<string, unknown>) => Record<string, unknown>
> = {};

/** A photo as a project file holds it. */
export type Project = {
  name: string;
  createdAt: number;
  updatedAt: number;
  source: { blob: Blob; width: number; height: number };
  document: PhotoDocument;
  /** The pixels its layers and snapshots draw, by asset id. */
  assets: Map<string, Blob>;
  info?: PhotoInfo;
  snapshots?: Snapshot[];
};

/** Whether a file is a project file, by its name (systems give it no type). */
export const isProjectFile = (file: File) =>
  file.name.toLowerCase().endsWith(PROJECT_EXTENSION);

/** "beach.jpg" → "beach.toollyst" */
export const projectName = (name: string) =>
  `${name.replace(/\.[^.]+$/, '') || 'photo'}${PROJECT_EXTENSION}`;

/** Writes a project file. Only the assets the document and snapshots use go in. */
export async function packProject(project: Project): Promise<Blob> {
  const { source, document } = project;
  const sourceFile = `source.${extensionFor(source.blob.type)}`;
  const assets: Manifest['assets'] = {};
  const files: { name: string; blob: Blob }[] = [
    { name: sourceFile, blob: source.blob },
  ];
  const snapshots = project.snapshots ?? [];
  for (const id of new Set([
    ...documentAssets(document),
    ...snapshotAssets(snapshots),
  ])) {
    const blob = project.assets.get(id);
    if (!blob) throw new Error('Some of its pixels are missing.');
    const file = `assets/${id}.png`;
    assets[id] = { file, type: blob.type || 'image/png' };
    files.push({ name: file, blob });
  }
  const manifest: Manifest = {
    format: FORMAT,
    version: PROJECT_VERSION,
    name: project.name,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    source: {
      file: sourceFile,
      type: source.blob.type,
      width: source.width,
      height: source.height,
    },
    assets,
    document: savedDocument(document),
    ...(project.info && !isEmptyInfo(project.info)
      ? { info: project.info }
      : {}),
    ...(snapshots.length ? { snapshots: savedSnapshots(snapshots) } : {}),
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

/** The manifest brought up to this layout version. */
function migrateManifest(raw: unknown): Manifest {
  if (!isObject(raw) || raw.format !== FORMAT) throw new Error(DAMAGED);
  let manifest = raw;
  let version = Number(manifest.version);
  if (!Number.isInteger(version)) throw new Error(DAMAGED);
  if (version > PROJECT_VERSION) {
    throw new Error(
      'It was saved by a newer version of the app. Update the app to open it.',
    );
  }
  while (version < PROJECT_VERSION) {
    const migrate = MANIFEST_MIGRATIONS[version];
    if (!migrate) throw new Error(DAMAGED);
    manifest = migrate(manifest);
    version += 1;
  }
  const { source, assets, name } = manifest;
  if (
    !isObject(source) ||
    typeof source.file !== 'string' ||
    !isObject(assets) ||
    typeof name !== 'string'
  ) {
    throw new Error(DAMAGED);
  }
  return manifest as unknown as Manifest;
}

/** Reads a project file. Throws saying why when it can't. */
export async function unpackProject(file: Blob): Promise<Project> {
  let files: Map<string, Blob>;
  let raw: unknown;
  try {
    files = await readZip(file);
    raw = JSON.parse((await files.get(MANIFEST)?.text()) ?? '');
  } catch {
    throw new Error(DAMAGED);
  }
  const manifest = migrateManifest(raw);
  let document: PhotoDocument;
  let snapshots: Snapshot[];
  try {
    document = readDocument(manifest.document);
    snapshots = readSnapshots(manifest.snapshots);
  } catch (error) {
    if (error instanceof Error && /newer version/.test(error.message)) {
      throw error;
    }
    throw new Error(DAMAGED);
  }
  const source = files.get(manifest.source.file);
  if (!source) throw new Error(DAMAGED);
  const assets = new Map<string, Blob>();
  for (const [id, entry] of Object.entries(manifest.assets)) {
    const blob = files.get(entry.file);
    if (!blob) throw new Error(DAMAGED);
    assets.set(id, new Blob([blob], { type: entry.type }));
  }
  const now = Date.now();
  return {
    name: manifest.name.slice(0, 120) || 'Untitled',
    createdAt: Number(manifest.createdAt) || now,
    updatedAt: Number(manifest.updatedAt) || now,
    source: {
      blob: new Blob([source], { type: manifest.source.type }),
      width: Number(manifest.source.width) || 0,
      height: Number(manifest.source.height) || 0,
    },
    document,
    assets,
    info: readInfo(manifest.info),
    snapshots,
  };
}
