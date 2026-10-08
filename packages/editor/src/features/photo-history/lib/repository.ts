import {
  addAsset,
  assetBlob,
  type Photo,
  type Selection,
  type Step,
  type StepGroup,
  stepAssets,
} from '../../../entities/photo';
import { createImageAsset, type ImageAsset } from '../../../shared/lib/image';
import { files } from '../../../shared/platform';

/*
 * Layout in the device's file store (the platform's FileStore):
 *   history/settings.json
 *   history/photos/<id>/{meta.json, source, source-thumb, output, output-thumb}
 *   history/photos/<id>/assets/<asset id>   pixels its layers draw (merged…)
 * Only the source, the final output, the step recipe and the assets the
 * steps use are kept; steps rerun from the source when a photo is opened
 * again. Assets the steps no longer use go when the photo is saved.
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
  /** Added later without a version bump: the assets kept with it. */
  assets?: string[];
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
  const file = await files().read(SETTINGS);
  if (!file) return false;
  try {
    return JSON.parse(await file.text()).enabled === true;
  } catch {
    return false;
  }
}

export async function writeHistoryEnabled(enabled: boolean): Promise<void> {
  if (enabled) await files().write(SETTINGS, JSON.stringify({ enabled: true }));
  else await files().remove(ROOT);
}

/** Assets in each saved photo's folder, as last written or read. */
const keptAssets = new Map<string, Set<string>>();

export async function savePhoto(
  photo: Photo,
  output: ImageAsset | null,
  { withSource }: { withSource: boolean },
): Promise<void> {
  const dir = `${PHOTOS}/${photo.id}`;
  if (withSource) {
    await files().write(`${dir}/source`, photo.source.blob);
    await files().write(`${dir}/source-thumb`, photo.source.thumbBlob);
  }
  if (output) {
    await files().write(`${dir}/output`, output.blob);
    await files().write(`${dir}/output-thumb`, output.thumbBlob);
  } else {
    await files().remove(`${dir}/output`);
    await files().remove(`${dir}/output-thumb`);
  }
  const kept = keptAssets.get(photo.id) ?? new Set<string>();
  const used = stepAssets(photo.steps).filter((id) => assetBlob(id));
  for (const id of used) {
    const blob = assetBlob(id);
    if (blob && !kept.has(id)) await files().write(`${dir}/assets/${id}`, blob);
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
    assets: used,
  };
  // Written last, so a photo only counts as saved once its files are in place.
  await files().write(`${dir}/meta.json`, JSON.stringify(meta));
  // Pixels no layer draws any more go, now that the meta no longer names them.
  for (const id of kept) {
    if (!used.includes(id)) await files().remove(`${dir}/assets/${id}`);
  }
  keptAssets.set(photo.id, new Set(used));
}

export const deleteSavedPhoto = (photoId: string) => {
  keptAssets.delete(photoId);
  return files().remove(`${PHOTOS}/${photoId}`);
};

export const listSavedPhotoIds = () => files().folders(PHOTOS);

async function readAsset(
  dir: string,
  name: string,
  info: StoredImage,
): Promise<ImageAsset | null> {
  const [file, thumb] = await Promise.all([
    files().read(`${dir}/${name}`),
    files().read(`${dir}/${name}-thumb`),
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
      const metaFile = await files().read(`${PHOTOS}/${id}/meta.json`);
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
    const metaFile = await files().read(`${dir}/meta.json`);
    if (!metaFile) return null;
    const meta = migrate(JSON.parse(await metaFile.text()));
    const source = await readAsset(dir, 'source', meta.source);
    if (!source) return null;
    const savedOutput = meta.output
      ? ((await readAsset(dir, 'output', meta.output)) ?? undefined)
      : undefined;
    // The pixels its layers draw, before its steps run again.
    const assets = meta.assets ?? [];
    for (const id of assets) {
      if (assetBlob(id)) continue;
      const file = await files().read(`${dir}/assets/${id}`);
      if (file) addAsset(new Blob([file], { type: 'image/png' }), id);
    }
    keptAssets.set(meta.id, new Set(assets));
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
