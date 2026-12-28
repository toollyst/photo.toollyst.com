'use client';

import { keywordsLike, type PeopleIndex } from '@photo/doc';
import { useT } from '@photo/editor';

import { SuggestInput } from '../../../shared/ui/suggest-input';

/** Names offered while one is written. */
const LIKE = 5;

/** Who some faces are, written or taken from the names there are. */
export function WhoInput({
  people,
  onSay,
}: {
  people: PeopleIndex;
  onSay: (name: string) => void;
}) {
  const t = useT();
  const names = people.people.map(({ name }) => name);
  return (
    <SuggestInput
      label={t('Who is it?')}
      hideLabel
      placeholder={t('Who is it?')}
      offers={t('People')}
      likeOf={(typed) => keywordsLike(names, typed, [], LIKE)}
      onTake={(typed, offer) => onSay(offer ?? typed.trim())}
    />
  );
}
