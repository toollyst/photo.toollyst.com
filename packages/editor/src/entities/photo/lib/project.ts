import { type Making, makingAssets, stepAssets } from '@photo/engine-director';
import type { DocumentPlace } from '@photo/platform';

import { addAsset, assetBlob, setAssetOrigin } from '../model/assets';
import { setPhotoOrigin } from '../model/origins';
import { usePhotoStore } from '../model/store';
import type { FirstLook } from '../model/types';
import { createPhoto } from './create-photo';
import { packProject, projectName, unpackProject } from './project-format';

/** Where each open photo's project file was saved or opened, for ⌘S. */
const places = new Map<string, DocumentPlace>();

/** How the photo was made, when it opened from a sample that keeps it. */
export const projectMaking = (photoId: string): Making | null =>
  usePhotoStore.getState().makings[photoId] ?? null;

/** Where the photo's project file is, when it was saved or opened as one. */
export const projectPlace = (photoId: string) => places.get(photoId) ?? null;

export function rememberProjectPlace(photoId: string, place: DocumentPlace) {
  places.set(photoId, place);
}

/**
 * A photo as a project file (.toollyst), with every layer kept editable. A
 * sample also keeps how it was made (`making`).
 */
export async function projectFile(
  photoId: string,
  { making }: { making?: Making } = {},
): Promise<{ blob: Blob; name: string }> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const assets = new Map<string, Blob>();
  const used = [
    ...stepAssets(photo.steps),
    ...(making ? makingAssets(making) : []),
  ];
  for (const id of used) {
    const blob = assetBlob(id);
    if (blob) assets.set(id, blob);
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
    making,
  });
  return { blob, name: projectName(photo.name) };
}

/**
 * Opens a project file as a photo with its layers, and shows it. Returns
 * the photo's id; throws saying why when the file doesn't open. `firstLook`
 * shows until its layers are calculated (a sample's picture). `sample`: it
 * is that sample's file, so the photo comes from the sample (its origin),
 * from before it shows. `from`: the person's file it is, where its work
 * finds the layers' pixels again.
 */
export async function openProject(
  file: Blob,
  {
    firstLook,
    sample,
    from,
  }: { firstLook?: FirstLook; sample?: string; from?: File } = {},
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
      },
    ],
    // Not as a new photo: a tool waiting for one (a tool page) stays off it.
    { open: false },
  );
  if (project.making) store.keepMaking(photo.id, project.making);
  if (sample) {
    setPhotoOrigin(photo.id, {
      kind: 'sample',
      id: sample,
      asOpened: project.updatedAt,
    });
  }
  usePhotoStore.getState().openPhoto(photo.id);
  return photo.id;
}
