import type { FileStore } from '@photo/platform';

import {
  estimateStorageUsage,
  isOpfsAvailable,
  listOpfsDirectories,
  readOpfsFile,
  removeOpfsEntry,
  requestPersistentStorage,
  writeOpfsFile,
} from './opfs';

/** Files in this browser's origin private file system (OPFS). */
export function createOpfsFileStore(): FileStore {
  return {
    available: isOpfsAvailable,
    persist: requestPersistentStorage,
    read: readOpfsFile,
    write: writeOpfsFile,
    remove: removeOpfsEntry,
    folders: listOpfsDirectories,
    usage: estimateStorageUsage,
  };
}
