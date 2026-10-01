import {
  agentHostContract,
  fileStoreContract,
  settingsContract,
} from '@photo/platform/contract';

import {
  createMemoryAgentHost,
  createMemoryFileStore,
  createMemorySettings,
} from '../src';

settingsContract('memory', createMemorySettings);
fileStoreContract('memory', createMemoryFileStore);
agentHostContract('memory', createMemoryAgentHost);
