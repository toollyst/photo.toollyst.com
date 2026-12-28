/** Hands a finished file to the person: the browser's download, or a save dialog. */
export interface FileSaver {
  /**
   * Resolves once it is with the person: written where they chose, or the
   * browser's download started. False when they chose no place. Rejects,
   * saying why, when it couldn't be written (a full disk).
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
