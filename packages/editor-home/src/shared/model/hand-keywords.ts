import {
  keywordsAtHand,
  noteKeywords,
  useKeywordSets,
  useWorksStore,
} from '@photo/editor';

import { changedWords, say } from './say';

/** Puts a keyword on photos, or takes it off when all of them have it. */
export function toggleKeyword(ids: readonly string[], keyword: string) {
  const of = new Set(ids);
  const key = keyword.toLowerCase();
  const photos = (useWorksStore.getState().works ?? []).filter(({ id }) =>
    of.has(id),
  );
  const isOn =
    photos.length > 0 &&
    photos.every(({ info }) =>
      info.keywords.some((each) => each.toLowerCase() === key),
    );
  if (!isOn) noteKeywords([keyword]);
  return say(
    ids,
    isOn ? { removeKeywords: [keyword] } : { addKeywords: [keyword] },
    ids.length > 1 ? changedWords(ids.length) : undefined,
  );
}

/** The key of the keyword at this place of those at hand. */
export function pressKeywordAtHand(ids: readonly string[], place: number) {
  const keyword = keywordsAtHand(useKeywordSets.getState())[place];
  if (keyword && ids.length) void toggleKeyword(ids, keyword);
}
