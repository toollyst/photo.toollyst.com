import { stripExtension } from '../../../shared/lib/format';
import type { Photo } from '../model/types';

/**
 * The open photo a word names: its id, or its name with or without its
 * extension (ignoring case), the first in order; null when none does.
 */
export function photoNamed(
  photos: Record<string, Photo>,
  order: readonly string[],
  word: string,
): string | null {
  if (photos[word]) return word;
  const wanted = word.trim().toLowerCase();
  if (!wanted) return null;
  const found = order.find((id) => {
    const name = photos[id]?.name.toLowerCase();
    return name === wanted || (!!name && stripExtension(name) === wanted);
  });
  return found ?? null;
}
