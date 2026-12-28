import type { WorkSource } from '../../../entities/work';

/** A file as an import tells it from others: its name, size and time. */
export type FileFacts = { name: string; size: number; lastModified: number };

const factsKey = (name: string, size: number | null, modified: number | null) =>
  `${size}\0${modified}\0${name}`;

/**
 * Tells the files a work refers to already (Lightroom's Don't Import
 * Suspected Duplicates): the same name, size and time of change. One added
 * is one of them from then on.
 */
export function duplicateFinder(sources: Iterable<WorkSource>) {
  const keys = new Set<string>();
  for (const source of sources) {
    if (source.kind !== 'file' || source.project) continue;
    keys.add(factsKey(source.name, source.size, source.modified));
  }
  const keyOf = ({ name, size, lastModified }: FileFacts) =>
    factsKey(name, size, lastModified || null);
  return {
    has: (file: FileFacts) => keys.has(keyOf(file)),
    add: (file: FileFacts) => keys.add(keyOf(file)),
  };
}
