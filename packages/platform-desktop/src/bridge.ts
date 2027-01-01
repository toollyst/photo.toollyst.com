import type {
  AgentFileData,
  AgentHost,
  AppCommand,
  AppMenuSection,
  Closing,
  MenuItemWithKey,
  PhotoStamp,
  SidecarName,
  WatchedFile,
  WindowPicture,
} from '@photo/platform';

/** The app's data folder, by path with `/` between folders. */
export type DesktopFiles = {
  /** The file as it is now, its first part with it; null when there is none. */
  open(path: string): Promise<DiskFile | null>;
  /** The next part of it, from byte `at`; null when it is no longer the file opened (`modified`). */
  read(path: string, at: number, modified: number): Promise<Uint8Array | null>;
  /** Bytes it takes, none of it read; null when there is none. */
  size(path: string): Promise<number | null>;
  /** Writes the whole file, making its folders. */
  write(path: string, data: Uint8Array | string): Promise<void>;
  /**
   * Starts writing a file larger than a part; its parts go by `parts`. The
   * file it replaces stays until they are all in.
   */
  startWrite(path: string): Promise<number>;
  /** Removes a file or a folder with everything in it; fine when missing. */
  remove(path: string): Promise<void>;
  folders(path: string): Promise<string[]>;
  /** Bytes everything in the folder takes. */
  usage(): Promise<number>;
};

/**
 * The most bytes that cross between the window and the app at once. The
 * window can't draw while they cross: 23–33 ms for this many, 39–47 for
 * twice as many, both within a run of the same length
 * (docs/build/items/S-13.md, "4. 개발").
 */
export const PART = 8 * 1024 * 1024;

/** Parts of a file the app writes, sent in order. */
export type DesktopPartWrites = {
  write(id: number, part: Uint8Array): Promise<void>;
  /** On the disk, in place of the file it replaces. */
  finish(id: number): Promise<void>;
  /** Stopped: the file it would replace stays as it was. */
  abort(id: number): Promise<void>;
};

/** The machine as the app's main process reads it. */
export type DesktopMachine = {
  /** Bytes of RAM. */
  memory(): Promise<number>;
  /** Bytes free on the disk that holds the app's data folder. */
  freeDisk(): Promise<number>;
};

/**
 * What the desktop app's preload script puts on `window.photoDesktop`: the
 * few things the window may ask of the app, each one an IPC call. The
 * window never gets Node or Electron itself.
 */
export type DesktopBridge = {
  files: DesktopFiles;
  machine: DesktopMachine;
  /**
   * Opens the save dialog and starts writing the file there; its parts go
   * by `parts`. The write's id, or null when canceled.
   */
  saveFile(fileName: string): Promise<number | null>;
  /**
   * Opens the system's print dialog on what the window shows when it is
   * printed, `paper` in points; false when canceled, why when it couldn't.
   */
  print(paper: { width: number; height: number }): Promise<boolean | string>;
  /**
   * A file the app started writing for the window, sent a part at a time:
   * an Export can be larger than one buffer of the window holds (a PSB
   * past 2 GB, RT-188). The file it replaces stays until `finish`.
   */
  parts: DesktopPartWrites;
  /**
   * Starts writing a document (a project file) at `path` when the person
   * picked or opened it there, else where they pick in the save dialog; its
   * parts go by `parts`. The write's id and path, or null when they cancel.
   */
  saveDocument(
    fileName: string,
    path: string | null,
  ): Promise<{ id: number; path: string } | null>;
  /** Folders the person picks for an export's files. */
  folders: DesktopFolders;
  /** Folders the person picked for the app to watch. */
  watched: DesktopWatched;
  writeClipboard(text: string): Promise<void>;
  /** Puts a PNG picture on the system clipboard. */
  writeClipboardImage(png: Uint8Array): Promise<void>;
  /** A JPEG of the app's window, the longer side at most `longestSide`. */
  captureWindow(longestSide: number): Promise<WindowPicture>;
  /** The agent host, its files read in the main process as data. */
  agents: Omit<AgentHost, 'openFile' | 'saveFile'> & {
    openFile(agentId: string, path: string): Promise<AgentFileData>;
    /** Starts writing a file for an agent; its parts go by `parts`. */
    saveFile(
      agentId: string,
      path: string,
    ): Promise<{ id: number; path: string }>;
  };
  /** Where the person's photos are on disk, to open them again. */
  photos: DesktopPhotos;
  /**
   * Files the app was asked to open (File › Open, Finder, the Dock). The
   * app keeps them until the window listens.
   */
  onOpenFiles(listener: (files: OpenedFile[]) => void): () => void;
  /** Commands from the app's menu bar. */
  onMenuCommand(listener: (command: AppCommand) => void): () => void;
  /** The keys the menu bar's items show and answer, as the person bound them. */
  setMenuKeys(keys: Partial<Record<MenuItemWithKey, string | null>>): void;
  /** What the editor's menus hold, and what of it can be done now. */
  setMenuItems(sections: readonly AppMenuSection[]): void;
  /** Who the app asks before its window closes or it quits (one at a time). */
  onClosing(asker: (closing: Closing) => Promise<boolean>): () => void;
};

/** Folders the person picked for files to go in, by their paths: the app writes in no other. */
export type DesktopFolders = {
  /** Asks with the system's folder dialog; its path, or null when canceled. */
  pick(): Promise<string | null>;
  /** Whether it was picked, and is there. */
  has(folder: string): Promise<boolean>;
  names(folder: string, inside: string | null): Promise<string[]>;
  stamp(folder: string, path: string): Promise<PhotoStamp | null>;
  /** Starts writing a file in it, its folder made; its parts go by `parts`. */
  startWrite(folder: string, path: string): Promise<number>;
  show(folder: string, path: string | null): Promise<void>;
};

/** Folders the person picked to be watched, by their paths: the app lists and reads in no other. */
export type DesktopWatched = {
  /** Asks with the system's folder dialog; its path, or null when canceled. */
  pick(): Promise<string | null>;
  has(folder: string): Promise<boolean>;
  files(
    folder: string,
    options: { extensions: string[]; subfolders: boolean },
  ): Promise<WatchedFile[] | null>;
  /** Where a photo of it is once it is all there, remembered (`photos`); null until then. */
  ready(folder: string, path: string): Promise<string | null>;
  watch(folder: string, changed: () => void): () => void;
  forget(folder: string): Promise<void>;
};

/** A file as it crosses from the app to the window. */
export type OpenedFile = {
  name: string;
  type: string;
  data: Uint8Array;
  /** Where it is on disk: a photo's, to open it again. */
  path?: string;
  /** A document (a project file): it may be saved back at `path`. */
  document?: boolean;
};

/**
 * A file on disk as the app opened it: its size and its first part. The
 * rest is read a part at a time (`DesktopFiles.read`, `DesktopPhotos.read`).
 */
export type DiskFile = {
  name: string;
  size: number;
  modified: number;
  data: Uint8Array;
};

/**
 * Photos on disk the window may open again. It names a photo by its path
 * only after the app gave it out: read by the preload script from a file
 * the person dropped or picked, or a file the app was asked to open.
 */
export type DesktopPhotos = {
  /**
   * Remembers where `file` is: the path the preload script reads from a
   * dropped or picked file, else `openedPath` (an OpenedFile's path).
   * Returns the path, or null when it has none the app may read.
   */
  remember(file: File, openedPath: string | null): Promise<string | null>;
  /** The photo as it is now; null when it is gone or not remembered. */
  open(path: string): Promise<DiskFile | null>;
  /**
   * The next part of it, from byte `at`; null when it is no longer the file
   * opened (`modified`).
   */
  read(path: string, at: number, modified: number): Promise<Uint8Array | null>;
  /** Whether it is still there; false when it was never remembered. */
  has(path: string): Promise<boolean>;
  /** Which file is there now; null when it is gone or not remembered. */
  stamp(path: string): Promise<PhotoStamp | null>;
  /** The remembered ones gone from where the one at `from` was and there now beside `to` (PhotoSources.moved). */
  moved(from: string, to: string): Promise<Record<string, string>>;
  forget(path: string): Promise<void>;
  /** The `.xmp` beside it; null when there is none. */
  readBeside(path: string, name: SidecarName): Promise<string | null>;
  writeBeside(path: string, name: SidecarName, text: string): Promise<void>;
};

declare global {
  interface Window {
    photoDesktop?: DesktopBridge;
  }
}
