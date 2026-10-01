import type { AgentHost } from '@photo/platform';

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
  writeClipboard(text: string): Promise<void>;
  agents: AgentHost;
};

declare global {
  interface Window {
    photoDesktop?: DesktopBridge;
  }
}
