import {
  agentHostContract,
  clipboardContract,
  documentFilesContract,
  fileSaverContract,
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
  createMemoryFileSaver,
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
fileSaverContract('memory', () => {
  const saver = createMemoryFileSaver();
  return {
    saver,
    saved: async (name) =>
      saver.saved.findLast((file) => file.name === name)?.data ?? null,
    cancel: () => {
      saver.next = 'cancel';
    },
    fill: () => {
      saver.next = 'full';
    },
  };
});
localFontsContract('memory', createMemoryLocalFonts);
machineContract('memory', () =>
  createMemoryMachine({ memory: 16 * 1024 ** 3, freeDisk: 200 * 1024 ** 3 }),
);
machineContract('memory, telling nothing', () => createMemoryMachine());
