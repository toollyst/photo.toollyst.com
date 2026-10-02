import type { WorkspaceDeps } from '@photo/director-providers';
import {
  isPaneShown,
  leaveSamples,
  showCanvas,
  showSamples,
  useAppViewStore,
  useLayoutStore,
  usePhotoStore,
  useSamplesStore,
  windowPanels,
} from '@photo/editor';
import { windowCapture } from '@photo/editor/platform';

import { base64OfBytes } from '../lib/render';

/**
 * What the window gives the workspace provider: what shows and the windows,
 * moved with the same calls as the tabs, the Layers rows and the Windows
 * menu.
 */
export function workspaceDeps(photos: WorkspaceDeps['photos']): WorkspaceDeps {
  const capture = windowCapture();
  return {
    photos,
    workspace() {
      const { activeId, tabs } = usePhotoStore.getState();
      const { panes } = useLayoutStore.getState();
      return {
        view: useAppViewStore.getState().view,
        showing: activeId
          ? { kind: 'photo', photoId: activeId }
          : { kind: useSamplesStore.getState().open ? 'samples' : 'start' },
        tabs,
        windows: windowPanels().map(({ id, title, side }) => ({
          id,
          title,
          side,
          shown: isPaneShown(panes, id),
        })),
      };
    },
    show(_context, target) {
      const store = usePhotoStore.getState();
      if (target.kind === 'photo') {
        store.openPhoto(target.photoId);
        showCanvas();
      } else if (target.kind === 'samples') {
        showSamples();
      } else {
        leaveSamples();
        store.showStart();
      }
    },
    select(_context, photoId, selection) {
      const store = usePhotoStore.getState();
      store.select(photoId, selection);
      store.openPhoto(photoId);
      showCanvas();
    },
    setWindow(_context, windowId, shown) {
      const layout = useLayoutStore.getState();
      if (shown) layout.showPane(windowId);
      else if (isPaneShown(layout.panes, windowId)) layout.togglePane(windowId);
    },
    close(_context, photoId) {
      usePhotoStore.getState().removePhoto(photoId);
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
