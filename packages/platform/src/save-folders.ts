import type { PhotoStamp } from './photo-sources';

/** A folder the person picked for files to go in; only the implementation that gave it out reads `id`, which is kept between visits. */
export type SaveFolder = { id: string; name: string };

/**
 * Folders the person picks for many files to go in, one after another (an
 * export's). Nothing is written anywhere else: a path is of the folder,
 * its name after the folders it is in. Only a device that can write there has them; a
 * page elsewhere downloads.
 */
export interface SaveFolders {
  /** Asks the person for a folder; null when they cancel. Call it on a click. */
  pick(): Promise<SaveFolder | null>;
  /**
   * One picked before, by its id, when it may be written in now; a browser
   * asks the person again, so call it on a click. Null when it is gone or
   * they say no.
   */
  again(id: string): Promise<SaveFolder | null>;
  /** The names of the files in it, or in a folder of it (none where there is no such folder). */
  names(folder: SaveFolder, inside?: string): Promise<string[]>;
  /** Which file is at a path of it now, to tell whether someone changed it since; null when none is. */
  stamp(folder: SaveFolder, path: string): Promise<PhotoStamp | null>;
  /**
   * Writes a whole file there, making its folder and taking the place of
   * one with that name: never a half one. Throws, saying why, when the
   * device can't.
   */
  write(folder: SaveFolder, path: string, data: Blob): Promise<void>;
  /** Shows the folder in the system's file manager, `path` picked in it; where there is one. */
  show?(folder: SaveFolder, path?: string): Promise<void>;
}

/** A folder in a folder is as deep as an export's files go (a web gallery's `Our trip/photos/001.html`). */
const DEEPEST = 3;

/** A path of a save folder in its parts: at most two folders and a name. Throws for any other. */
export function savePath(path: string): string[] {
  const parts = path.split('/');
  const isPart = (part: string) =>
    !!part && part !== '.' && part !== '..' && !/[\\\0]/.test(part);
  if (parts.length > DEEPEST || !parts.every(isPart)) {
    throw new Error(`Not a path of the folder: ${path}`);
  }
  return parts;
}
