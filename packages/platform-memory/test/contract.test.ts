import {
  agentHostContract,
  clipboardContract,
  documentFilesContract,
  fileStoreContract,
  localFontsContract,
  machineContract,
  openedFilesContract,
  photoSourcesContract,
  settingsContract,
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
  createMemorySettings,
} from '../src';

settingsContract('memory', createMemorySettings);
fileStoreContract('memory', createMemoryFileStore);
agentHostContract('memory', createMemoryAgentHost);
openedFilesContract('memory', createMemoryOpenedFiles);
documentFilesContract('memory', createMemoryDocumentFiles);
photoSourcesContract('memory', createMemoryPhotoSources);
clipboardContract('memory', createMemoryClipboard);
localFontsContract('memory', createMemoryLocalFonts);
machineContract('memory', () =>
  createMemoryMachine({ memory: 16 * 1024 ** 3, freeDisk: 200 * 1024 ** 3 }),
);
machineContract('memory, telling nothing', () => createMemoryMachine());
