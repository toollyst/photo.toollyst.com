import type { WorkSource } from '../../../entities/work';

/** A file as an import tells it from others: its name, size and time. */
export type FileFacts = { name: string; size: number; lastModified: number };

/**
 * Whether a file is one a work refers to already (Lightroom's Don't Import
 * Suspected Duplicates): the same name, size and time of change.
 */
export const importedAlready = (
  sources: readonly WorkSource[],
  file: FileFacts,
) =>
  sources.some(
    (source) =>
      source.kind === 'file' &&
      !source.project &&
      source.name === file.name &&
      source.size === file.size &&
      source.modified === (file.lastModified || null),
  );
