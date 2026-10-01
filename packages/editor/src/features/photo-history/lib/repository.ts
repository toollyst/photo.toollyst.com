import type {
  Photo,
  Selection,
  Step,
  StepGroup,
} from '../../../entities/photo';
import { createImageAsset, type ImageAsset } from '../../../shared/lib/image';
import {
  listOpfsDirectories,
  readOpfsFile,
  removeOpfsEntry,
  writeOpfsFile,
} from '../../../shared/lib/opfs';

/*
 * Layout in the Origin Private File System:
 *   history/settings.json
 *   history/photos/<id>/{meta.json, source, source-thumb, output, output-thumb}
 * Only the source, the final output and the step recipe are kept; steps
 * rerun from the source when a photo is opened again.
 */

const ROOT = 'history';
const SETTINGS = `${ROOT}/settings.json`;
const PHOTOS = `${ROOT}/photos`;

type StoredImage = { type: string; width: number; height: number };

type StoredMeta = {
  version: 2;
  id: string;
  name: string;
  steps: Step[];
  /** Added later without a version bump: missing means no groups. */
  groups?: Record<string, StepGroup>;
  selection: Selection;
  createdAt: number;
  updatedAt: number;
  source: StoredImage;
  output: StoredImage | null;
};

/** Version 1 stored tool settings as `params`; version 2 calls them `values`. */
type StoredStepV1 = {
  id: string;
  toolId: string;
  params: Record<string, unknown>;
  enabled: boolean;
};

function migrate(
  meta:
    | StoredMeta
    | (Omit<StoredMeta, 'version' | 'steps'> & {
        version: 1;
        steps: StoredStepV1[];
      }),
): StoredMeta {
  if (meta.version === 2) return meta;
  return {
    ...meta,
    version: 2,
    steps: meta.steps.map(({ params, ...step }) => ({
      ...step,
      values: params,
    })),
  };
}

const describe = (asset: ImageAsset): StoredImage => ({
  type: asset.type,
  width: asset.width,
  height: asset.height,
});

export async function readHistoryEnabled(): Promise<boolean> {
  const file = await readOpfsFile(SETTINGS);
  if (!file) return false;
  try {
    return JSON.parse(await file.text()).enabled === true;
  } catch {
    return false;
  }
}

export async function writeHistoryEnabled(enabled: boolean): Promise<void> {
  if (enabled) await writeOpfsFile(SETTINGS, JSON.stringify({ enabled: true }));
  else await removeOpfsEntry(ROOT);
}

export async function savePhoto(
  photo: Photo,
  output: ImageAsset | null,
  { withSource }: { withSource: boolean },
): Promise<void> {
  const dir = `${PHOTOS}/${photo.id}`;
  if (withSource) {
    await writeOpfsFile(`${dir}/source`, photo.source.blob);
    await writeOpfsFile(`${dir}/source-thumb`, photo.source.thumbBlob);
  }
  if (output) {
    await writeOpfsFile(`${dir}/output`, output.blob);
    await writeOpfsFile(`${dir}/output-thumb`, output.thumbBlob);
  } else {
    await removeOpfsEntry(`${dir}/output`);
    await removeOpfsEntry(`${dir}/output-thumb`);
  }
  const meta: StoredMeta = {
    version: 2,
    id: photo.id,
    name: photo.name,
    steps: photo.steps,
    groups: photo.groups,
    selection: photo.selection,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
    source: describe(photo.source),
    output: output ? describe(output) : null,
  };
  // Written last, so a photo only counts as saved once its files are in place.
  await writeOpfsFile(`${dir}/meta.json`, JSON.stringify(meta));
}

export const deleteSavedPhoto = (photoId: string) =>
  removeOpfsEntry(`${PHOTOS}/${photoId}`);

export const listSavedPhotoIds = () => listOpfsDirectories(PHOTOS);

async function readAsset(
  dir: string,
  name: string,
  info: StoredImage,
): Promise<ImageAsset | null> {
  const [file, thumb] = await Promise.all([
    readOpfsFile(`${dir}/${name}`),
    readOpfsFile(`${dir}/${name}-thumb`),
  ]);
  if (!file) return null;
  const blob = new Blob([file], { type: info.type });
  return createImageAsset(blob, {
    width: info.width,
    height: info.height,
    thumbBlob: thumb ?? undefined,
  });
}

/** Each saved photo's id and when it last changed, read without its images. */
export async function listSavedVersions(): Promise<Map<string, number>> {
  const versions = new Map<string, number>();
  for (const id of await listSavedPhotoIds()) {
    try {
      const metaFile = await readOpfsFile(`${PHOTOS}/${id}/meta.json`);
      if (!metaFile) continue;
      const meta = JSON.parse(await metaFile.text()) as { updatedAt: number };
      versions.set(id, meta.updatedAt);
    } catch {
      // Skip entries we cannot read.
    }
  }
  return versions;
}

/** Restores one saved photo, or null when it is gone or broken. */
export async function loadSavedPhoto(id: string): Promise<Photo | null> {
  const dir = `${PHOTOS}/${id}`;
  try {
    const metaFile = await readOpfsFile(`${dir}/meta.json`);
    if (!metaFile) return null;
    const meta = migrate(JSON.parse(await metaFile.text()));
    const source = await readAsset(dir, 'source', meta.source);
    if (!source) return null;
    const savedOutput = meta.output
      ? ((await readAsset(dir, 'output', meta.output)) ?? undefined)
      : undefined;
    return {
      id: meta.id,
      name: meta.name,
      source,
      steps: meta.steps,
      groups: meta.groups ?? {},
      selection: meta.selection,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
      savedOutput,
    };
  } catch {
    return null;
  }
}

/** Restores every saved photo. Broken entries are skipped. */
export async function loadSavedPhotos(): Promise<Photo[]> {
  const photos: Photo[] = [];
  for (const id of await listSavedPhotoIds()) {
    const photo = await loadSavedPhoto(id);
    if (photo) photos.push(photo);
  }
  return photos.sort((a, b) => a.createdAt - b.createdAt);
}
