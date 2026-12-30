import {
  applyComp,
  applyDataSet,
  type Edit,
  type PhotoDocument,
  settle,
} from '@photo/doc';

import { stripExtension } from '../../../shared/lib/format';
import { sheetPicture } from '../model/sheet-pictures';
import { usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/*
 * A version of an open photo, as its layer comp or a row of its sheet has
 * it: another document of the same photo, never kept. What makes files of
 * photos takes one by an id of its own, as it takes a photo.
 */

export type Version = { kind: 'comp' | 'row'; id: string };

const MARK = '#';

export const versionId = (photoId: string, { kind, id }: Version) =>
  [photoId, kind, id].join(MARK);

/** The photo a version's id is of, and which; null for a photo's own id. */
export function versionIn(id: string): (Version & { photoId: string }) | null {
  const [photoId, kind, of] = id.split(MARK);
  return of && (kind === 'comp' || kind === 'row')
    ? { photoId, kind, id: of }
    : null;
}

/** The photo's document with an edit made and never kept; as it is where there is nothing to do. */
const as = (photo: Photo, edit: Edit<unknown> | null): PhotoDocument =>
  edit ? settle(photo, edit) : photo;

/** The layers as a comp has them. */
export const compDocument = (photo: Photo, id: string): PhotoDocument =>
  as(photo, applyComp(photo, id));

/** The layers as a row of its sheet has them, its pictures from the files beside it or the open photos. */
export const rowDocument = (photo: Photo, id: string): PhotoDocument =>
  as(
    photo,
    applyDataSet(photo, id, (word) => sheetPicture(photo.id, word)),
  );

/** Steps that make a file of the photo of their own: a version is a picture. */
const FILES = new Set(['layer:pdf', 'layer:animation', 'layer:timeline']);

const picture = (document: PhotoDocument): PhotoDocument =>
  document.steps.some(({ toolId }) => FILES.has(toolId))
    ? {
        ...document,
        steps: document.steps.filter(({ toolId }) => !FILES.has(toolId)),
      }
    : document;

/** A version by its id: its photo, and what it is called, with an ending as a photo is; null when the photo is closed, or it is gone. */
export function versionNamed(
  id: string,
): (Version & { photo: Photo; name: string }) | null {
  const version = versionIn(id);
  const photo = version && usePhotoStore.getState().photos[version.photoId];
  if (!photo) return null;
  const { comps, variables } = photo;
  const base = stripExtension(photo.name);
  const ending = photo.name.slice(base.length) || '.png';
  const list = version.kind === 'comp' ? comps : variables?.sets;
  const at = list?.findIndex((each) => each.id === version.id) ?? -1;
  const one = list?.[at];
  if (!one) return null;
  const name =
    version.kind === 'comp'
      ? `${base}-${one.name}`
      : variables?.named
        ? one.name
        : `${base}-${at + 1}`;
  return { kind: version.kind, id: version.id, photo, name: name + ending };
}

/** The same with its layers. */
export function versionOf(
  id: string,
): { photo: Photo; name: string; document: PhotoDocument } | null {
  const version = versionNamed(id);
  if (!version) return null;
  const { photo, name, kind } = version;
  const of = kind === 'comp' ? compDocument : rowDocument;
  return { photo, name, document: picture(of(photo, version.id)) };
}
