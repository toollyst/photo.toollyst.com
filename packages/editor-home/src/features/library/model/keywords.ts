import type { KeywordChange } from '@photo/doc';
import {
  bringKeywordFile,
  keywordFile,
  pickFiles,
  removeLibraryKeyword,
  setLibraryKeyword,
  translate,
} from '@photo/editor';
import { saver } from '@photo/editor/platform';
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

/** Puts a keyword file the person picks (Lightroom's) into the list. */
export async function bringKeywords() {
  const [file] = await pickFiles({
    accept: '.txt,text/plain',
    multiple: false,
  });
  if (!file) return;
  await kept(
    file
      .text()
      .then(bringKeywordFile)
      .then((read) => {
        if (!read) {
          toast.add({
            type: 'error',
            title: translate('There are no keywords in that file'),
          });
          return;
        }
        const { added, again } = read;
        toast.add({
          type: 'success',
          title:
            added === 1
              ? translate('1 keyword added to the list')
              : translate('{count} keywords added to the list', {
                  count: added,
                }),
          ...(again.length
            ? {
                description: translate(
                  'In two places in the file, in the first here: {names}',
                  {
                    names: again
                      .slice(0, 5)
                      .map((name) => noticeName(name))
                      .join(', '),
                  },
                ),
              }
            : {}),
        });
      }),
  );
}

/** Saves the list as a keyword file. */
export const saveKeywords = () =>
  kept(keywordFile().then((file) => saver().save(file, 'keywords.txt')));
