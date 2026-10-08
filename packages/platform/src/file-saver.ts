/** Hands a finished file to the person: the browser's download, or a save dialog. */
export interface FileSaver {
  save(data: Blob, fileName: string): void;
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
