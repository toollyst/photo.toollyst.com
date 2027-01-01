import { artboardsOf } from '@photo/doc';
import {
  copyArea,
  copyLayers,
  msg,
  type PastePlace,
  type Photo,
  pasteLayers,
  runLayerAction,
  selectedLayerIds,
  useHeldLayers,
  usePhotoStore,
} from '@photo/editor';
import { say } from '../lib/say';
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
export async function pasteHere(photoId: string, place?: PastePlace) {
  if (await pasteLayers(photoId, place)) showColumnForLayer();
}

/** Why what is copied can't go to a place on the photo now, in English. */
export function whyNotPaste(
  photo: Photo,
  place: PastePlace,
): string | undefined {
  if (!useHeldLayers.getState()) return msg('Copy a layer first.');
  switch (place) {
    case 'inside':
    case 'outside':
      return photo.area ? undefined : msg('Select a part of the photo first.');
    case 'under':
      return selectedLayerIds(photo).length
        ? undefined
        : msg('Select a layer first.');
    case 'pages':
      return (artboardsOf(photo)?.boards.length ?? 0) > 1
        ? undefined
        : msg('This photo has one page.');
    default:
      return undefined;
  }
}

/** The same for its key: why not is said. */
export function pasteKeyed(photoId: string, place: PastePlace) {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return;
  const why = whyNotPaste(photo, place);
  if (why) return say(why);
  return pasteHere(photoId, place);
}
