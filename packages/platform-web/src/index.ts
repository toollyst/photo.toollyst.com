// The browser implementations of the platform interfaces: settings in
// localStorage, files in the origin private file system, downloads through a
// link, the system share sheet and clipboard, and photos the OS opens with
// the installed app. The web distribution hands them to the editor.

import type { Platform } from '@photo/platform';

import { createWebClipboard, createWebFileSaver } from './file-saver';
import { createOpfsFileStore } from './file-store';
import { createWebOpenedFiles } from './opened-files';
import { createWebSettings } from './settings';

export {
  createOpfsFileStore,
  createWebClipboard,
  createWebFileSaver,
  createWebOpenedFiles,
  createWebSettings,
};

/** Every service, as the browser provides it. */
export function createWebPlatform(): Platform {
  return {
    settings: createWebSettings(),
    files: createOpfsFileStore(),
    saver: createWebFileSaver(),
    clipboard: createWebClipboard(),
    opened: createWebOpenedFiles(),
  };
}
