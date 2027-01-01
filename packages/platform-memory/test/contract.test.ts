import {
  agentHostContract,
  clipboardContract,
  documentFilesContract,
  fileStoreContract,
  localFontsContract,
  machineContract,
  openedFilesContract,
  photoSourcesContract,
  saveFoldersContract,
  settingsContract,
  watchedFoldersContract,
} from '@photo/platform/contract';

import {
  createMemoryAgentHost,
  createMemoryClipboard,
  createMemoryDocumentFiles,
  createMemoryFileStore,
  createMemoryLocalFonts,
  createMemoryMachine,
  createMemoryOpenedFiles,
  createMemoryPhotoSources,
  createMemorySaveFolders,
  createMemorySettings,
  createMemoryWatchedFolders,
} from '../src';

settingsContract('memory', createMemorySettings);
fileStoreContract('memory', createMemoryFileStore);
agentHostContract('memory', createMemoryAgentHost);
openedFilesContract('memory', createMemoryOpenedFiles);
documentFilesContract('memory', createMemoryDocumentFiles);
photoSourcesContract('memory', createMemoryPhotoSources);
saveFoldersContract('memory', createMemorySaveFolders);
watchedFoldersContract('memory', createMemoryWatchedFolders);
clipboardContract('memory', createMemoryClipboard);
localFontsContract('memory', createMemoryLocalFonts);
machineContract('memory', () =>
  createMemoryMachine({ memory: 16 * 1024 ** 3, freeDisk: 200 * 1024 ** 3 }),
);
machineContract('memory, telling nothing', () => createMemoryMachine());
