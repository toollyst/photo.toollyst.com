import { cleanKeyword, isObject, isString, uniqueKeywords } from './library';

/*
 * Lightroom's keyword sets: a few keywords at hand together, each on a key,
 * for one kind of photos (a wedding, birds). Pure: the editor keeps them.
 */

export type KeywordSet = { name: string; keywords: string[] };

/** As many as have a key. */
export const KEYWORD_SET_SIZE = 9;

const cleaned = (
  name: string,
  keywords: readonly string[],
): KeywordSet | null => {
  const words = uniqueKeywords([...keywords]).slice(0, KEYWORD_SET_SIZE);
  const called = cleanKeyword(name);
  return called && words.length ? { name: called, keywords: words } : null;
};

/** Sets as kept, read back; damaged ones are left out. */
export const readKeywordSets = (raw: unknown): KeywordSet[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  return raw.flatMap((each) => {
    if (!isObject(each) || !isString(each.name)) return [];
    if (!Array.isArray(each.keywords)) return [];
    const set = cleaned(each.name, each.keywords.filter(isString));
    if (!set || seen.has(set.name.toLowerCase())) return [];
    seen.add(set.name.toLowerCase());
    return [set];
  });
};

/** Keeps a set, in place of the one by its name; taken away when it has no keyword. */
export function keepKeywordSet(
  sets: readonly KeywordSet[],
  name: string,
  keywords: readonly string[],
): KeywordSet[] {
  const set = cleaned(name, keywords);
  const key = cleanKeyword(name).toLowerCase();
  const at = sets.findIndex((each) => each.name.toLowerCase() === key);
  if (!set) return sets.filter((_, i) => i !== at);
  return at < 0 ? [...sets, set] : sets.toSpliced(at, 1, set);
}
