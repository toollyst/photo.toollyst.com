import type { WorkspaceDeps } from '@photo/director-tools';
import { isReference, usePhotoStore, usePicked } from '@photo/editor';
import { windowCapture } from '@photo/editor/platform';

import { base64OfBytes } from '../lib/render';

/**
 * What the window gives the workspace provider: what shows, moved with the
 * same calls as Home's Recent and the layer stack.
 */
export function workspaceDeps(photos: WorkspaceDeps['photos']): WorkspaceDeps {
  const capture = windowCapture();
  return {
    photos,
    workspace() {
      const { activeId, tabs } = usePhotoStore.getState();
      return {
        showing: activeId
          ? { kind: 'photo', photoId: activeId }
          : { kind: 'home' },
        open: tabs,
      };
    },
    show(_context, target) {
      const store = usePhotoStore.getState();
      if (target.kind === 'photo') store.openPhoto(target.photoId);
      else store.showStart();
    },
    select(_context, photoId, selection, picked) {
      const store = usePhotoStore.getState();
      store.select(photoId, selection);
      if (picked) usePicked.getState().pick(photoId, picked);
      store.openPhoto(photoId);
    },
    close(_context, photoId) {
      const { closeTab, removePhoto } = usePhotoStore.getState();
      // Another open photo takes its colors: it stays for that one, out of
      // sight, as a person's close leaves it.
      if (isReference(photoId)) closeTab(photoId);
      else removePhoto(photoId);
    },
    ...(capture
      ? {
          async capture() {
            const picture = await capture.capture(1600);
            return {
              data: base64OfBytes(picture.data),
              mimeType:
                picture.type === 'image/png' ? 'image/png' : 'image/jpeg',
              width: picture.width,
              height: picture.height,
            };
          },
        }
      : {}),
  };
}
