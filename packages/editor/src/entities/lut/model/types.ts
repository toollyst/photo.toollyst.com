import type { PhotoRef } from '@photo/platform';

/**
 * A LUT the person keeps on this device: where its `.cube` file is, never a
 * copy of it, and what it is found by. The small table it is looked at by
 * is a file of the app's (`lib/repository.ts`).
 */
export type KeptLut = {
  id: string;
  /** The file's name, without `.cube`: what it shows as, and the step it becomes. */
  name: string;
  /** The file's TITLE, to be found by; most say nothing of the look. */
  title?: string;
  /** The folders it was in, from the one picked down ("V-Log / Film"); empty for a file on its own. */
  path: string;
  /** Which folder of that path, when more than one was put in: 2, 3 …; unset for the first. */
  copy?: number;
  /** Its table's asset id: files with the same table have the same. */
  table: string;
  /** Where its file is; null when the device can't find it again (a pasted one): its table is kept whole then. */
  ref: PhotoRef | null;
  star?: true;
  /** When it was last put on a photo. */
  usedAt?: number;
  /** Its place among the others: larger is later. */
  at: number;
};

/** A group of the library: a folder that was put in, or the files on their own (`path` empty). */
export type LutGroup = { path: string; copy?: number };
