import {
  agentHostContract,
  clipboardContract,
  documentFilesContract,
  fileStoreContract,
  imageGeneratorContract,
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
  createMemoryImageGenerator,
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
imageGeneratorContract('memory', () => ({
  generator: createMemoryImageGenerator(),
  model: {
    id: 'stand-in-1',
    files: [
      { name: 'a.gguf', url: 'https://example.com/a', sha256: '0', bytes: 10 },
      { name: 'b.gguf', url: 'https://example.com/b', sha256: '0', bytes: 5 },
    ],
  },
  // A PNG's start is all the contract looks at.
  picture: {
    png: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    width: 16,
    height: 16,
  },
}));
