/**
 * Why a file couldn't be saved: the disk is full (or a file too large for
 * memory couldn't be kept on it while it was made), the place can't be
 * written to, or anything else.
 */
export type NotSavedWhy = 'no-room' | 'not-allowed' | 'unwritten';

/** A file that wasn't saved, and why. Whatever it was to replace is as it was. */
export class FileNotSaved extends Error {
  readonly why: NotSavedWhy;
  constructor(why: NotSavedWhy, cause?: unknown) {
    super(cause instanceof Error ? cause.message : 'The file was not saved.');
    this.why = why;
  }
}

/** Hands a finished file to the person: the browser's download, or a save dialog. */
export interface FileSaver {
  /**
   * Saves the file: true once it is all written (on the web, once the
   * browser has it: its own list says what comes after), false when the
   * person cancels the dialog. Rejects with `FileNotSaved` when it can't.
   */
  save(data: Blob, fileName: string): Promise<boolean>;
  /** Whether these files can go to the system share sheet. */
  canShare(files: File[]): boolean;
  /** Opens the system share sheet. Rejects when the person cancels. */
  share(files: File[]): Promise<void>;
}

/** Puts text, or a picture, on the system clipboard. */
export interface Clipboard {
  writeText(text: string): Promise<void>;
  /** A picture, as a PNG (the type every system clipboard takes). */
  writeImage(png: Blob): Promise<void>;
}
