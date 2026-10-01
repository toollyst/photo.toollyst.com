import { fileStoreContract, settingsContract } from '@photo/platform/contract';

import { createMemoryFileStore, createMemorySettings } from '../src';

settingsContract('memory', createMemorySettings);
fileStoreContract('memory', createMemoryFileStore);
