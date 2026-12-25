/**
 * Files this device keeps for the editor (open photos and their history),
 * by path with `/` between folders. The web keeps them in the origin's
 * private file system; a desktop app in its data folder. They never leave
 * the device.
 */
export interface FileStore {
  /** Whether files can be kept here at all (private windows may refuse). */
  available(): Promise<boolean>;
  /** Asks the device not to clear the files under storage pressure. */
  persist(): Promise<boolean>;
  read(path: string): Promise<File | null>;
  /** Bytes a file takes, none of it read; null when there is none there. */
  size(path: string): Promise<number | null>;
  /** Writes the whole file (text is UTF-8), making its folders. */
  write(path: string, data: Blob | string): Promise<void>;
  /** Removes a file or a folder with everything in it; fine when missing. */
  remove(path: string): Promise<void>;
  /** The names of the folders in a folder. */
  folders(path: string): Promise<string[]>;
  /** Bytes the kept files take on this device; null when it can't tell. */
  usage(): Promise<number | null>;
}
