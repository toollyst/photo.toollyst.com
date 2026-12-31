import {
  applyComp,
  type CompUses,
  changeComp,
  type Edit,
  type LayerComp,
  moveComp,
  type PhotoDocument,
  removeComp,
  saveComp,
} from '@photo/doc';
import {
  askExport,
  compDocument,
  type Photo,
  usePhotoStore,
  versionId,
} from '@photo/editor';

import {
  type Look,
  lookOver,
  pressLook,
} from '../../../shared/model/stage/looks';

/* What is done with a photo's layer comps: each one undo. */

const edit = <Result>(
  photoId: string,
  make: (now: PhotoDocument) => Edit<Result> | null,
) => usePhotoStore.getState().edit(photoId, make);

/** A comp of how the layers are now; its id. */
export const newComp = (photoId: string) =>
  edit(photoId, (now) => saveComp(now));

export const setComp = (
  photoId: string,
  id: string,
  change: {
    name?: string;
    comment?: string;
    uses?: Partial<CompUses>;
    update?: boolean;
  },
) => void edit(photoId, (now) => changeComp(now, id, change));

export const deleteComp = (photoId: string, id: string) =>
  void edit(photoId, (now) => removeComp(now, id));

export const putComp = (photoId: string, id: string, to: number) =>
  void edit(photoId, (now) => moveComp(now, id, to));

/** A comp made again keeps its id: each made is a look of its own. */
const stamps = new WeakMap<LayerComp, number>();
let last = 0;
function stampOf(comp: LayerComp) {
  const known = stamps.get(comp) ?? ++last;
  stamps.set(comp, known);
  return known;
}

const lookOf = (photoId: string, comp: LayerComp): Look => ({
  photoId,
  key: `comp ${stampOf(comp)}`,
  near: true,
  make: (photo: Photo) => compDocument(photo, comp.id),
});

/** Shows a comp on the photo as the mouse or the keys are on it; null: none. */
export const lookAt = (photoId: string, comp: LayerComp | null) =>
  lookOver(comp && lookOf(photoId, comp));

/** The layers as a comp has them, seen until the photo itself shows it. */
export const showComp = (photoId: string, comp: LayerComp) =>
  void pressLook(lookOf(photoId, comp), async () => {
    edit(photoId, (now) => applyComp(now, comp.id));
  });

/** Exports comps, each a file, by the settings asked for. */
export const exportComps = (photoId: string, comps: readonly LayerComp[]) =>
  askExport(comps.map(({ id }) => versionId(photoId, { kind: 'comp', id })));
