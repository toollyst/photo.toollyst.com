import {
  documentAssets,
  type PhotoDocument,
  snapshotAssets,
  stepAssets,
} from '@photo/doc';
import { areaAssets } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { DocumentPlace } from '@photo/platform';

import { addAsset, assetBlob, setAssetOrigin } from '../model/assets';
import { usePhotoStore } from '../model/store';
import type { FirstLook } from '../model/types';
import { createPhoto } from './create-photo';
import { packProject, projectName, unpackProject } from './project-format';

/** Where each open photo's project file was saved or opened, for ⌘S. */
const places = new Map<string, DocumentPlace>();

/** Where the photo's project file is, when it was saved or opened as one. */
export const projectPlace = (photoId: string) => places.get(photoId) ?? null;

export function rememberProjectPlace(photoId: string, place: DocumentPlace) {
  places.set(photoId, place);
}

/**
 * What draws an asset, by the name the person knows it by: the layers
 * whose pixels or font it is, else the saved selection or font file that
 * holds it, else a snapshot.
 */
function namesOf(photo: PhotoDocument, asset: string): string[] {
  const layers = photo.steps
    .filter((step) => stepAssets([step]).includes(asset))
    .map((step) => {
      const group = step.groupId ? photo.groups[step.groupId] : undefined;
      return group?.board
        ? group.name
        : (getTool(step.toolId)?.name ?? step.toolId);
    });
  if (layers.length) return layers;
  const channel = photo.channels?.find((each) =>
    areaAssets(each.area).includes(asset),
  );
  if (channel) return [channel.name];
  const font = photo.library?.fonts?.find((each) => each.id === asset);
  return [font?.name ?? 'Snapshot'];
}

/**
 * A photo as a project file (.toollyst), with every layer kept editable.
 * Pixels that aren't here (a file not found when its work opened) are left
 * out: `missing` names what drew them.
 */
export async function projectFile(
  photoId: string,
): Promise<{ blob: Blob; name: string; missing: string[] }> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const assets = new Map<string, Blob>();
  const missing = new Set<string>();
  for (const id of new Set([
    ...documentAssets(photo),
    ...snapshotAssets(photo.snapshots ?? []),
  ])) {
    const blob = assetBlob(id);
    if (blob) assets.set(id, blob);
    else for (const name of namesOf(photo, id)) missing.add(name);
  }
  const blob = await packProject({
    name: photo.name,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
    source: {
      blob: photo.source.blob,
      width: photo.source.width,
      height: photo.source.height,
    },
    document: photo,
    assets,
    info: photo.info,
    snapshots: photo.snapshots,
  });
  return { blob, name: projectName(photo.name), missing: [...missing] };
}

/**
 * Opens a project file as a photo with its layers, and shows it. Returns
 * the photo's id; throws saying why when the file doesn't open. `firstLook`
 * shows until its layers are calculated. `from`: the person's file it is,
 * where its work finds the layers' pixels again.
 */
export async function openProject(
  file: Blob,
  { firstLook, from }: { firstLook?: FirstLook; from?: File } = {},
): Promise<string> {
  const project = await unpackProject(file);
  // The pixels first: the layers draw them as soon as the photo runs.
  for (const [id, blob] of project.assets) {
    addAsset(blob, id);
    if (from) setAssetOrigin(id, { file: from, part: { kind: 'project', id } });
  }
  const { photo } = await createPhoto(project.source.blob, project.name);
  const store = usePhotoStore.getState();
  store.addPhotos(
    [
      {
        ...photo,
        ...project.document,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        firstLook,
        info: project.info,
        snapshots: project.snapshots,
      },
    ],
    { open: false },
  );
  usePhotoStore.getState().openPhoto(photo.id);
  return photo.id;
}
