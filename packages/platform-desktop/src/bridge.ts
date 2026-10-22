import type {
  AgentFileData,
  AgentHost,
  AppCommand,
  GenerateRequest,
  GeneratorModel,
  GeneratorState,
  MenuItemWithKey,
  WindowPicture,
} from '@photo/platform';

/** The app's data folder, by path with `/` between folders. */
export type DesktopFiles = {
  /** The file's bytes, or null when there is none. */
  read(path: string): Promise<Uint8Array | null>;
  /** Writes the whole file, making its folders. */
  write(path: string, data: Uint8Array | string): Promise<void>;
  /** Removes a file or a folder with everything in it; fine when missing. */
  remove(path: string): Promise<void>;
  folders(path: string): Promise<string[]>;
  /** Bytes everything in the folder takes. */
  usage(): Promise<number>;
};

/**
 * What the desktop app's preload script puts on `window.photoDesktop`: the
 * few things the window may ask of the app, each one an IPC call. The
 * window never gets Node or Electron itself.
 */
export type DesktopBridge = {
  files: DesktopFiles;
  /** Opens the save dialog and writes the file there; false when canceled. */
  saveFile(fileName: string, data: Uint8Array): Promise<boolean>;
  /**
   * Writes a document (a project file) to `path` when the person picked or
   * opened it there, else where they pick in the save dialog. Returns the
   * path written, or null when they cancel.
   */
  saveDocument(
    fileName: string,
    data: Uint8Array,
    path: string | null,
  ): Promise<string | null>;
  writeClipboard(text: string): Promise<void>;
  /** Puts a PNG picture on the system clipboard. */
  writeClipboardImage(png: Uint8Array): Promise<void>;
  /** A JPEG of the app's window, the longer side at most `longestSide`. */
  captureWindow(longestSide: number): Promise<WindowPicture>;
  /** The agent host, its files read in the main process as data. */
  agents: Omit<AgentHost, 'openFile'> & {
    openFile(agentId: string, path: string): Promise<AgentFileData>;
  };
  /** Where the person's photos are on disk, to open them again. */
  photos: DesktopPhotos;
  /** The picture generator the app runs (its downloads and its server). */
  generator: DesktopGenerator;
  /**
   * Files the app was asked to open (File › Open, Finder, the Dock). The
   * app keeps them until the window listens.
   */
  onOpenFiles(listener: (files: OpenedFile[]) => void): () => void;
  /** Commands from the app's menu bar. */
  onMenuCommand(listener: (command: AppCommand) => void): () => void;
  /** The keys the menu bar's items show and answer, as the person bound them. */
  setMenuKeys(keys: Partial<Record<MenuItemWithKey, string | null>>): void;
};

/**
 * The generator in the main process: each download or picture asked for
 * by a number (`task`) the window picks, its progress sent back by it and
 * stopped by it.
 */
export type DesktopGenerator = {
  isKept(model: GeneratorModel): Promise<boolean>;
  download(task: number, model: GeneratorModel): Promise<void>;
  remove(model: GeneratorModel): Promise<void>;
  generate(task: number, request: GenerateRequest): Promise<Uint8Array[]>;
  cancel(task: number): void;
  status(): Promise<GeneratorState>;
  keepFor(ms: number): Promise<void>;
  stop(): Promise<void>;
  onProgress(
    listener: (task: number, done: number, total: number) => void,
  ): () => void;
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

/** A photo as the app reads it from disk. */
export type DiskPhoto = { name: string; data: Uint8Array; modified: number };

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
  open(path: string): Promise<DiskPhoto | null>;
  forget(path: string): Promise<void>;
};

declare global {
  interface Window {
    photoDesktop?: DesktopBridge;
  }
}
