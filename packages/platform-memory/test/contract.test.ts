import {
  agentHostContract,
  documentFilesContract,
  fileStoreContract,
  openedFilesContract,
  photoSourcesContract,
  settingsContract,
} from '@photo/platform/contract';

import {
  createMemoryAgentHost,
  createMemoryDocumentFiles,
  createMemoryFileStore,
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
