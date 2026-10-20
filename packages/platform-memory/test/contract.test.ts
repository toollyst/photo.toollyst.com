import {
  agentHostContract,
  clipboardContract,
  documentFilesContract,
  fileStoreContract,
  localFontsContract,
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
