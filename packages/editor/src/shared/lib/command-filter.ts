import { defaultFilter } from 'cmdk';

/**
 * A cmdk filter that shows only items holding every word typed (in their
 * text or keywords), ranked as cmdk ranks them. cmdk's own match is loose:
 * "bebas" would match anything with those letters in order.
 */
export function everyWord(value: string, search: string, keywords?: string[]) {
  const text = `${value} ${keywords?.join(' ') ?? ''}`.toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((word) => text.includes(word))) return 0;
  return defaultFilter(value, search, keywords);
}
