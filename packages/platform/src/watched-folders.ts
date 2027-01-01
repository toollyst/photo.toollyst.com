import type { PhotoStamp } from './photo-sources';
import type { SaveFolder } from './save-folders';

/** A photo in a watched folder: its path in it ("day 2/beach.jpg"), and which file it is now. */
export type WatchedFile = PhotoStamp & { path: string };

/**
 * Folders the person picks for the app to look in again and again, for the
 * photos that come there (Lightroom's Auto Import). They are only read: what
 * is in them stays there, and nothing else on the device can be named.
 */
export interface WatchedFolders {
  /** Asks the person for a folder; null when they cancel. Call it on a click. */
  pick(): Promise<SaveFolder | null>;
  /** Whether one picked before can be read now: a disk may be out, a browser may want the person to allow it again. */
  state(id: string): Promise<'here' | 'missing' | 'needs-permission'>;
  /** Asks the person to let it be read again. Call it on a click. True when it may be. */
  allow(id: string): Promise<boolean>;
  /**
   * The photos in it now, those whose names end in one of `extensions`, in
   * its folders too when `subfolders`, by their paths. Null when it can't
   * be read.
   */
  files(
    id: string,
    options: { extensions: string[]; subfolders: boolean },
  ): Promise<WatchedFile[] | null>;
  /**
   * One of its photos, found again later as a picked one is
   * (`PhotoSources.remember`). Null when it is gone, or when whoever puts it
   * there hasn't finished.
   */
  open(id: string, path: string): Promise<File | null>;
  /** Says when something in it may have changed, until stopped. */
  watch(id: string, changed: () => void): () => void;
  /** Lets go of one; its photos stay where they are, and found. */
  forget(id: string): Promise<void>;
}

/** How much of a file's end is looked at, to tell whether it is all there. */
export const WATCHED_TAIL = 512;

/**
 * Whether a file ends in nothing at all: some programs make a file as large
 * as it will be first, and fill it in after.
 */
export const endsInNothing = (tail: Uint8Array) =>
  tail.length >= 16 && tail.every((byte) => byte === 0);
