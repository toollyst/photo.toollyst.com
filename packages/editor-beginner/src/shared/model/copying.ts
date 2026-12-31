import {
  copyArea,
  copyLayers,
  pasteLayers,
  runLayerAction,
  selectedLayerIds,
  usePhotoStore,
} from '@photo/editor';
import { showColumnForLayer } from './column';
import { isOnArea, pressErase } from './tools/area-work';

/* Copying and pasting, for the keys, the menus and the finder alike. */

/** What ⌘C takes: what is selected of the photo, else the layers; false when there is neither. */
export function copyHere(photoId: string): boolean | Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return false;
  if (isOnArea(photoId)) return copyArea(photoId);
  const ids = selectedLayerIds(photo);
  return ids.length > 0 && copyLayers(photoId, ids);
}

/** ⌘X: the same, then gone from where it was. */
export async function cutHere(photoId: string) {
  const area = isOnArea(photoId);
  if (!(await copyHere(photoId))) return;
  if (area) await pressErase(photoId);
  else runLayerAction(photoId, 'delete');
}

/** The layers copied, on this photo. */
export async function pasteHere(photoId: string) {
  if (await pasteLayers(photoId)) showColumnForLayer();
}
