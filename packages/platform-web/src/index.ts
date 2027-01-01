// The browser implementations of the platform interfaces: settings in
// localStorage, files in the origin private file system, downloads through a
// link (documents too), the system share sheet and clipboard, photos the
// OS opens with the installed app, the photos' file handles to find them
// again, the fonts installed on the device, and its memory and free disk. The web distribution hands
// them to the editor.

import type { Platform } from '@photo/platform';

import { createWebDocumentFiles } from './document-files';
import { createWebClipboard, createWebFileSaver } from './file-saver';
import { createOpfsFileStore } from './file-store';
import { createWebLocalFonts } from './local-fonts';
import { createWebMachine } from './machine';
import { createWebOpenedFiles } from './opened-files';
import {
  createIndexedDbHandleStore,
  createWebPhotoSources,
} from './photo-sources';
import { createWebPrinter } from './printer';
import { createWebSaveFolders } from './save-folders';
import { createWebSettings } from './settings';
import {
  createWebWatchedFolders,
  type ReadHandleStore,
} from './watched-folders';

export {
  createOpfsFileStore,
  createWebClipboard,
  createWebDocumentFiles,
  createWebFileSaver,
  createWebLocalFonts,
  createWebMachine,
  createWebOpenedFiles,
  createWebPhotoSources,
  createWebSettings,
};

/** Every service, as the browser provides it. */
export function createWebPlatform(): Platform {
  const saver = createWebFileSaver();
  const photos = createWebPhotoSources();
  return {
    settings: createWebSettings(),
    files: createOpfsFileStore(),
    saver,
    folders: createWebSaveFolders(),
    watched: createWebWatchedFolders({
      // A folder's handle beside the photos', under a name none of them has.
      store: createIndexedDbHandleStore() as unknown as ReadHandleStore,
      hold: photos.hold,
    }),
    printer: createWebPrinter(),
    clipboard: createWebClipboard(),
    opened: createWebOpenedFiles(photos.hold),
    documents: createWebDocumentFiles(saver),
    photos,
    machine: createWebMachine(),
    fonts: createWebLocalFonts(),
  };
}
