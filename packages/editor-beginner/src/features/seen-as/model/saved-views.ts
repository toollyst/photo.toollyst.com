import { removeView, renameView, type SavedView, saveView } from '@photo/doc';
import {
  layerFrame,
  type Photo,
  usePhotoStore,
  useStageView,
  viewOf,
} from '@photo/editor';

/** Keeps how the photo is looked at now. */
export function keepView(photo: Photo) {
  const { zoom, center, turn, flipped } = viewOf(photo.id);
  const { width, height } = layerFrame(photo);
  const { zooms } = useStageView.getState();
  usePhotoStore.getState().edit(photo.id, (now) =>
    saveView(now, {
      // Fitted, it is as close as it is now.
      zoom: zoom ?? (zooms[photo.id] ?? 1) / window.devicePixelRatio,
      x: center.x * width,
      y: center.y * height,
      ...(turn ? { turn } : {}),
      ...(flipped ? { flipped } : {}),
    }),
  );
}

/** Looks at the photo as it was kept. */
export function seeView(photo: Photo, view: SavedView) {
  const { width, height } = layerFrame(photo);
  useStageView.getState().set(photo.id, {
    zoom: view.zoom,
    center: { x: view.x / width, y: view.y / height },
    turn: view.turn ?? 0,
    flipped: view.flipped ?? false,
  });
}

export const nameView = (photoId: string, id: string, name: string) =>
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => renameView(photo, id, name));

export const dropView = (photoId: string, id: string) =>
  usePhotoStore.getState().edit(photoId, (photo) => removeView(photo, id));
