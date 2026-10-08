// The browser implementations of the platform interfaces: settings in
// localStorage, files in the origin private file system, downloads through a
// link (documents too), the system share sheet and clipboard, and photos the
// OS opens with the installed app. The web distribution hands them to the editor.

import type { Platform } from '@photo/platform';

import { createWebDocumentFiles } from './document-files';
import { createWebClipboard, createWebFileSaver } from './file-saver';
import { createOpfsFileStore } from './file-store';
import { createWebOpenedFiles } from './opened-files';
import { createWebSettings } from './settings';

export {
  createOpfsFileStore,
  createWebClipboard,
  createWebDocumentFiles,
  createWebFileSaver,
  createWebOpenedFiles,
  createWebSettings,
};

/** Every service, as the browser provides it. */
export function createWebPlatform(): Platform {
  const saver = createWebFileSaver();
  return {
    settings: createWebSettings(),
    files: createOpfsFileStore(),
    saver,
    clipboard: createWebClipboard(),
    opened: createWebOpenedFiles(),
    documents: createWebDocumentFiles(saver),
  };
}
