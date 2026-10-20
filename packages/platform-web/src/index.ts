// The browser implementations of the platform interfaces: settings in
// localStorage, files in the origin private file system, downloads through a
// link (documents too), the system share sheet and clipboard, photos the
// OS opens with the installed app, the photos' file handles to find them
// again, and the fonts installed on the device. The web distribution hands
// them to the editor.

import type { Platform } from '@photo/platform';

import { createWebDocumentFiles } from './document-files';
import { createWebClipboard, createWebFileSaver } from './file-saver';
import { createOpfsFileStore } from './file-store';
import { createWebLocalFonts } from './local-fonts';
import { createWebOpenedFiles } from './opened-files';
import { createWebPhotoSources } from './photo-sources';
import { createWebSettings } from './settings';

export {
  createOpfsFileStore,
  createWebClipboard,
  createWebDocumentFiles,
  createWebFileSaver,
  createWebLocalFonts,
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
    clipboard: createWebClipboard(),
    opened: createWebOpenedFiles(photos.hold),
    documents: createWebDocumentFiles(saver),
    photos,
    fonts: createWebLocalFonts(),
  };
}
