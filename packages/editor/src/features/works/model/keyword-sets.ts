import { type KeywordSet, keepKeywordSet, readKeywordSets } from '@photo/doc';
import { create } from 'zustand';

import { settings } from '../../../shared/platform';

/*
 * The person's keyword sets, kept on this device, and which is at hand.
 * With none at hand, the keywords put on photos last are.
 */

const KEY = 'toollyst:keyword-sets';
/** As many as have a key. */
const LAST = 9;

type Kept = { sets: KeywordSet[]; at: string | null; last: string[] };

export const useKeywordSets = create<Kept>()(() => ({
  sets: [],
  at: null,
  last: [],
}));

/** Reads them, once the page is there. */
export function loadKeywordSets() {
  try {
    const kept = JSON.parse(
      settings().get(KEY) ?? 'null',
    ) as Partial<Kept> | null;
    const sets = readKeywordSets(kept?.sets);
    useKeywordSets.setState({
      sets,
      at: sets.find(({ name }) => name === kept?.at)?.name ?? null,
      last: Array.isArray(kept?.last)
        ? kept.last.filter((each) => typeof each === 'string').slice(0, LAST)
        : [],
    });
  } catch {
    // Not kept, or not ours: none.
  }
}

function keep(change: Partial<Kept>) {
  useKeywordSets.setState(change);
  try {
    settings().set(KEY, JSON.stringify(useKeywordSets.getState()));
  } catch {
    // The device refuses to remember: they last until the window goes.
  }
}

/** Keeps a set by its name, and has it at hand; with no keyword, it goes. */
export function setKeywordSet(name: string, keywords: readonly string[]) {
  const sets = keepKeywordSet(useKeywordSets.getState().sets, name, keywords);
  const kept = sets.find(
    (each) => each.name.toLowerCase() === name.trim().toLowerCase(),
  );
  keep({ sets, at: kept?.name ?? null });
}

/** Has a set at hand; null: the keywords used last. */
export const takeKeywordSet = (name: string | null) => keep({ at: name });

/** Keywords just put on photos: the first at hand while no set is. */
export function noteKeywords(keywords: readonly string[]) {
  const { last } = useKeywordSets.getState();
  const now = new Set(keywords.map((each) => each.toLowerCase()));
  keep({
    last: [
      ...keywords,
      ...last.filter((each) => !now.has(each.toLowerCase())),
    ].slice(0, LAST),
  });
}

/** The keywords at hand, by their keys. */
export const keywordsAtHand = ({ sets, at, last }: Kept): readonly string[] =>
  sets.find(({ name }) => name === at)?.keywords ?? last;
