// Platform interfaces (docs/ai-and-platform.md §3). The editor and the
// distributions use only these; each distribution builds the implementations
// and hands them in. Nothing here knows about a browser or Electron.

export type {
  AgentEndpoint,
  AgentFileData,
  AgentFolder,
  AgentHost,
  AgentMode,
  AgentSessions,
  ClaudeDesktopCheck,
  PairedAgent,
} from './agent-host';
export type {
  AppCommand,
  AppMenu,
  AppMenuItem,
  AppMenuSection,
  MenuItemWithKey,
} from './app-menu';
export type {
  DocumentFiles,
  DocumentPlace,
} from './document-files';
export type { Clipboard, FileSaver } from './file-saver';
export type { FileStore } from './file-store';
export {
  droppedEntries,
  withFolderPath,
} from './folder-files';
export type { InstalledFont, LocalFonts } from './local-fonts';
export { type Machine, roomOnDisk } from './machine';
export { NotSaved, type NotSavedWhy } from './not-saved';
export { OPENABLE_EXTENSIONS, OPENABLE_TYPES } from './openable';
export { type OpenedFiles, openedFilesQueue } from './opened-files';
export type {
  PhotoRef,
  PhotoSources,
  PhotoStamp,
} from './photo-sources';
export { byPath, inPickedFolder, movedRoots } from './photo-sources';
export type { Printer } from './printer';
export { type SaveFolder, type SaveFolders, savePath } from './save-folders';
export type { Settings } from './settings';
export type { SidecarName, Sidecars } from './sidecars';
export {
  endsInNothing,
  WATCHED_TAIL,
  type WatchedFile,
  type WatchedFolders,
} from './watched-folders';
export type { WindowCapture, WindowPicture } from './window-capture';
export type { Closing, WindowClosing } from './window-closing';

/** Every service a distribution hands the editor. */
export type Platform = {
  settings: import('./settings').Settings;
  files: import('./file-store').FileStore;
  saver: import('./file-saver').FileSaver;
  /** Folders the person picks for many files to go in: only where they can be written in. */
  folders?: import('./save-folders').SaveFolders;
  /** Folders the app looks in for photos that come there: only where it can list them again. */
  watched?: import('./watched-folders').WatchedFolders;
  /** The `.xmp` beside each photo: only where it can be written there. */
  sidecars?: import('./sidecars').Sidecars;
  /** The system's print dialog: only where the page can be printed. */
  printer?: import('./printer').Printer;
  clipboard: import('./file-saver').Clipboard;
  opened: import('./opened-files').OpenedFiles;
  /** Documents (project files) kept where the person picks, saved there again. */
  documents: import('./document-files').DocumentFiles;
  /** Where the person's photos are, to open a work's photo again without a copy. */
  photos: import('./photo-sources').PhotoSources;
  /** The device's memory and free disk, and the engine's scratch folder. */
  machine: import('./machine').Machine;
  /** Outside agents over MCP: only a distribution that connects them has one. */
  agents?: import('./agent-host').AgentHost;
  /** The app's own menu bar: only an app that has one (the desktop app). */
  menu?: import('./app-menu').AppMenu;
  /** The fonts installed on the device: only where the device can tell. */
  fonts?: import('./local-fonts').LocalFonts;
  /** A picture of the app's window: only an app that owns its window has one. */
  windowCapture?: import('./window-capture').WindowCapture;
  /** Asks the editor before the window closes: only an app that owns its window. */
  closing?: import('./window-closing').WindowClosing;
};
