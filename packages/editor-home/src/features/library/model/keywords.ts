import type { KeywordChange } from '@photo/doc';
import {
  removeLibraryKeyword,
  setLibraryKeyword,
  translate,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { noticeName } from '../../../shared/lib/narrow';
import { kept } from '../../../shared/model/marks';
import { goToPlace, useLibrary } from './library';

/** The keyword being changed; `name` null: a new one, under `parent`. */
export type KeywordAsk = { name: string | null; parent?: string };

export const useKeywordAsk = create<{ ask: KeywordAsk | null }>()(() => ({
  ask: null,
}));

export const askKeyword = (ask: KeywordAsk | null) =>
  useKeywordAsk.setState({ ask });

/**
 * Changes a keyword, on the photos that have it too when it is renamed.
 * False when it can't be: another has the name, or it would be under itself.
 */
export async function changeKeyword(
  name: string,
  change: KeywordChange,
): Promise<boolean> {
  let did = false;
  await kept(
    setLibraryKeyword(name, change).then((list) => {
      did = list !== null;
    }),
  );
  const { place } = useLibrary.getState();
  if (
    did &&
    change.rename &&
    place.kind === 'keyword' &&
    place.name.toLowerCase() === name.toLowerCase()
  ) {
    goToPlace({ kind: 'keyword', name: change.rename });
  }
  return did;
}

/** Takes a keyword out of the list; the photos keep the word. */
export function dropKeyword(name: string) {
  void kept(
    removeLibraryKeyword(name).then((list) => {
      if (!list) return;
      toast.add({
        title: translate('{name} is out of the list', {
          name: noticeName(name),
        }),
        description: translate('Photos tagged with it keep the word.'),
      });
    }),
  );
}
