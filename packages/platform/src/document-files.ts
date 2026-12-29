import type { PhotoRef } from './photo-sources';

/**
 * Where a document lives on the device, to save it there again (⌘S). Only
 * the implementation that gave it out reads `id`.
 */
export type DocumentPlace = { name: string; id: string };

/** What a document is made from once the person said where it goes, when it depends on that. */
export type DocumentMaker = (place: DocumentPlace) => Promise<Blob>;

/**
 * Documents the person keeps on their device, such as project files: saved
 * where they pick, then saved there again without asking. The desktop app
 * writes the file it opened or saved last; a browser downloads a copy each
 * time.
 */
export interface DocumentFiles {
  /**
   * Asks where to save (the save dialog) and writes the document there.
   * Null when the person cancels: nothing was made then.
   */
  saveAs(
    data: Blob | DocumentMaker,
    fileName: string,
  ): Promise<DocumentPlace | null>;
  /** Writes over a document saved or opened before, without asking. */
  save(place: DocumentPlace, data: Blob): Promise<void>;
  /**
   * Where a file the system opened (OpenedFiles) lives, when it may be
   * written back there; null otherwise.
   */
  placeOf(file: File): DocumentPlace | null;
  /** Whether what `ref` finds again (PhotoSources) is the document at `place`: saving there replaces it. */
  isAt(place: DocumentPlace, ref: PhotoRef): boolean;
}
