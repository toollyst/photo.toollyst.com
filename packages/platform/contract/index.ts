// The contracts every implementation of the platform interfaces passes. An
// implementation's tests call these with a factory; the memory implementation
// runs them in Node, the web one in the browser (end-to-end tests for now).

export { agentHostContract } from './agent-host';
export { clipboardContract } from './clipboard';
export {
  type DocumentFilesUnderTest,
  documentFilesContract,
} from './document-files';
export { fileStoreContract } from './file-store';
export { localFontsContract } from './local-fonts';
export { machineContract } from './machine';
export {
  type OpenedFilesUnderTest,
  openedFilesContract,
} from './opened-files';
export {
  type PhotoSourcesUnderTest,
  photoSourcesContract,
} from './photo-sources';
export {
  type SaveFoldersUnderTest,
  saveFoldersContract,
} from './save-folders';
export { settingsContract } from './settings';
export { type SidecarsUnderTest, sidecarsContract } from './sidecars';
export {
  type WatchedFoldersUnderTest,
  watchedFoldersContract,
} from './watched-folders';
