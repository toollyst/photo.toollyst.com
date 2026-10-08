import type { AgentHost, AppCommand, WindowPicture } from '@photo/platform';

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
  /** A JPEG of the app's window, the longer side at most `longestSide`. */
  captureWindow(longestSide: number): Promise<WindowPicture>;
  agents: AgentHost;
  /**
   * Files the app was asked to open (File › Open, Finder, the Dock). The
   * app keeps them until the window listens.
   */
  onOpenFiles(listener: (files: OpenedFile[]) => void): () => void;
  /** Commands from the app's menu bar. */
  onMenuCommand(listener: (command: AppCommand) => void): () => void;
};

/** A file as it crosses from the app to the window. */
export type OpenedFile = {
  name: string;
  type: string;
  data: Uint8Array;
  /** Where a document (a project file) lives, to save it back there. */
  path?: string;
};

declare global {
  interface Window {
    photoDesktop?: DesktopBridge;
  }
}
