import {
  answerKeys,
  documentAssets,
  mapSnapshotSteps,
  type PhotoDocument,
  type PhotoInfo,
  photosRead,
  retargetAnswers,
  retargetAssets,
  retargetPhotos,
  retargetStep,
  type Step,
  snapshotAssets,
  snapshotSteps,
  stepAssets,
} from '@photo/doc';
import { areaAssets, renderEngine } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import type { DocumentPlace } from '@photo/platform';

import { fileWithoutPlace } from '../../../shared/lib/file-place';
import { answersOf, openWithAnswers } from '../model/answers';
import { addAsset, assetBlob, setAssetOrigin } from '../model/assets';
import { setPhotoOrigin } from '../model/origins';
import { usePhotoStore } from '../model/store';
import type { FirstLook, Photo } from '../model/types';
import { createPhoto } from './create-photo';
import { roomForFiles } from './machine';
import {
  type ProjectPhoto,
  packProject,
  projectName,
  unpackProject,
} from './project-format';

/** Where each open photo's project file was saved or opened, for ⌘S. */
const places = new Map<string, DocumentPlace>();

/** Where the photo's project file is, when it was saved or opened as one. */
export const projectPlace = (photoId: string) => places.get(photoId) ?? null;

export function rememberProjectPlace(photoId: string, place: DocumentPlace) {
  places.set(photoId, place);
}

/** The layers' names (a layer's, else its kind's) of the steps `which` picks. */
const layerNames = (photo: PhotoDocument, which: (step: Step) => boolean) =>
  photo.steps.filter(which).map((step) => {
    const group = step.groupId ? photo.groups[step.groupId] : undefined;
    return group?.board
      ? group.name
      : (getTool(step.toolId)?.name ?? step.toolId);
  });

/**
 * What draws an asset, by the name the person knows it by: the layers
 * whose pixels or font it is, else the saved selection or font file that
 * holds it, else a snapshot.
 */
function assetNames(photo: PhotoDocument, asset: string): string[] {
  const layers = layerNames(photo, (step) =>
    stepAssets([step]).includes(asset),
  );
  if (layers.length) return layers;
  const channel = photo.channels?.find((each) =>
    areaAssets(each.area).includes(asset),
  );
  if (channel) return [channel.name];
  const font = photo.library?.fonts?.find((each) => each.id === asset);
  return [font?.name ?? 'Snapshot'];
}

const withoutLocation = ({ location: _, ...info }: PhotoInfo): PhotoInfo =>
  info;

/**
 * A photo of the store as a project file keeps it; without `place`, with
 * nothing of where it was taken (what is said of it, its file's GPS).
 */
async function projectPhoto(
  photo: Photo,
  place: boolean,
): Promise<ProjectPhoto> {
  return {
    name: photo.name,
    createdAt: photo.createdAt,
    updatedAt: photo.updatedAt,
    otherSince: photo.otherSince,
    source: {
      blob: place
        ? photo.source.blob
        : await fileWithoutPlace(photo.source.blob),
      width: photo.source.width,
      height: photo.source.height,
      ...(photo.sourceBits ? { bits: photo.sourceBits } : {}),
    },
    document: photo,
    info: place ? photo.info : photo.info && withoutLocation(photo.info),
    snapshots: photo.snapshots,
    answers: answersOf(photo),
  };
}

/** What models drew for the photos, each as a file, those that are all here. */
async function drawnFor(photos: readonly Photo[]) {
  const drawn = new Map<string, Blob>();
  const all = photos.flatMap((photo) => answerKeys(answersOf(photo)));
  for (const key of new Set(all)) {
    const file = await renderEngine.pictureFile(key).catch(() => null);
    if (file instanceof Blob) drawn.set(key, file);
  }
  return drawn;
}

/** The photos a photo's layers and snapshots read, hidden ones' too. */
const readBy = (photo: Photo) =>
  photosRead([...photo.steps, ...snapshotSteps(photo.snapshots ?? [])]);

/**
 * A photo as a project file (.toollyst), with every layer kept editable,
 * and the open photos its layers read (and theirs read), with their layers:
 * the person chose this copy (Export › Project). Pixels that aren't here (a
 * file not found when its work opened) and photos read that aren't open
 * are left out: `missing` names what drew them. With `place` false (for an
 * AI the person keeps it from) nothing in it says where they were taken.
 * What models drew for the layers goes in too, so it opens as it is here;
 * with `answers` false (for an agent, which is handed no more than 20 MB)
 * it doesn't, and is drawn again when it opens.
 */
export async function projectFile(
  photoId: string,
  { place = true, answers = true }: { place?: boolean; answers?: boolean } = {},
): Promise<{ blob: Blob; name: string; missing: string[] }> {
  const { photos } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) throw new Error(`There is no photo ${photoId}.`);
  const missing = new Set<string>();
  const others = new Map<string, Photo>();
  const queue: [Photo, string][] = readBy(photo).map((id) => [photo, id]);
  while (queue.length) {
    const [by, id] = queue.shift() as [Photo, string];
    if (id === photoId || others.has(id)) continue;
    const other = photos[id];
    if (!other) {
      const names = layerNames(by, (step) => photosRead([step]).includes(id));
      for (const name of names) missing.add(name);
      continue;
    }
    others.set(id, other);
    for (const next of readBy(other)) queue.push([other, next]);
  }
  const assets = new Map<string, Blob>();
  for (const each of [photo, ...others.values()]) {
    for (const id of new Set([
      ...documentAssets(each),
      ...snapshotAssets(each.snapshots ?? []),
    ])) {
      const blob = assetBlob(id);
      if (blob) assets.set(id, place ? blob : await fileWithoutPlace(blob));
      else for (const name of assetNames(each, id)) missing.add(name);
    }
  }
  const otherPhotos = await Promise.all(
    [...others].map(
      async ([id, other]) => [id, await projectPhoto(other, place)] as const,
    ),
  );
  const blob = await packProject({
    ...(await projectPhoto(photo, place)),
    id: photoId,
    assets,
    ...(answers ? { drawn: await drawnFor([photo, ...others.values()]) } : {}),
    ...(otherPhotos.length ? { photos: Object.fromEntries(otherPhotos) } : {}),
  });
  return { blob, name: projectName(photo.name), missing: [...missing] };
}

/** Whether two files hold the same bytes. */
async function sameBytes(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
  const left = new Uint8Array(x);
  const right = new Uint8Array(y);
  return left.every((byte, i) => byte === right[i]);
}

/**
 * Opens a project file as a photo with its layers, and shows it, with the
 * photos its layers read (open, not shown) and the layers reading them.
 * Returns the photo's id; throws saying why when the file doesn't open.
 * `firstLook` shows until its layers are calculated. `from`: the person's
 * file it is, where its work (and the other photos' works) find the
 * layers' pixels and pictures again.
 */
export async function openProject(
  file: Blob,
  { firstLook, from }: { firstLook?: FirstLook; from?: File } = {},
): Promise<string> {
  const project = await unpackProject(file, await roomForFiles());
  // The pixels first: the layers draw them as soon as the photo runs. An id
  // the window holds already keeps its pixels: the file's, when they differ,
  // come in under an id of their own, its layers naming it (RT-168).
  const renamed: Record<string, string> = {};
  for (const [id, blob] of project.assets) {
    const here = assetBlob(id);
    if (here && (await sameBytes(here, blob))) continue;
    const own = here ? crypto.randomUUID() : id;
    if (own !== id) renamed[id] = own;
    addAsset(blob, own);
    if (from)
      setAssetOrigin(own, { file: from, part: { kind: 'project', id } });
  }
  // Each photo opens under an id of its own; the layers read them by it.
  const opened: [string, ProjectPhoto, Photo][] = [];
  for (const [id, other] of Object.entries(project.photos ?? {})) {
    const made = await createPhoto(other.source.blob, other.name, undefined, {
      bits: other.source.bits,
    });
    opened.push([id, other, made.photo]);
  }
  const { photo } = await createPhoto(
    project.source.blob,
    project.name,
    undefined,
    { bits: project.source.bits },
  );
  const to: Record<string, string> = Object.fromEntries(
    opened.map(([id, , made]) => [id, made.id]),
  );
  if (project.id) to[project.id] = photo.id;
  const placed = (made: Photo, kept: ProjectPhoto): Photo => {
    const { document, snapshots } = retargetAssets(
      { document: kept.document, snapshots: kept.snapshots },
      renamed,
    );
    return {
      ...made,
      ...retargetPhotos(document, to),
      createdAt: kept.createdAt,
      updatedAt: kept.updatedAt,
      otherSince: kept.otherSince,
      info: kept.info,
      snapshots:
        snapshots &&
        mapSnapshotSteps(snapshots, (step) => retargetStep(step, to)),
    };
  };
  const photos = [
    ...opened.map(([, kept, made]) => [placed(made, kept), kept] as const),
    [{ ...placed(photo, project), firstLook }, project] as const,
  ];
  // What models answered, before any is drawn: it is as it was left.
  for (const [made, { answers }] of photos) {
    if (!answers) continue;
    const files = answerKeys(answers).flatMap((key) => {
      const file = project.drawn?.get(key);
      return file ? [[key, file]] : [];
    });
    openWithAnswers(
      made.id,
      retargetAnswers(answers, to),
      Object.fromEntries(files),
      made,
    );
  }
  if (from) {
    for (const [id, , made] of opened) {
      setPhotoOrigin(made.id, { kind: 'file', file: from, inProject: id });
    }
  }
  usePhotoStore.getState().addPhotos(
    photos.map(([made]) => made),
    { open: false },
  );
  usePhotoStore.getState().openPhoto(photo.id);
  return photo.id;
}
