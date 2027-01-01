'use client';

import {
  keywordsLike,
  keywordsNearby,
  type SharedInfo,
  uniqueKeywords,
} from '@photo/doc';
import {
  cn,
  noteKeywords,
  useKeywordListStore,
  useT,
  type Work,
} from '@photo/editor';
import { PlusIcon, XIcon } from 'lucide-react';
import { useMemo } from 'react';
import { changedWords, say } from '../../../shared/model/say';
import { SuggestInput } from '../../../shared/ui/suggest-input';
import { HandWords } from './hand-words';

/** As many as are worth choosing among. */
const LIKE = 6;
const NEARBY = 8;

/**
 * The keywords of the photos chosen: those some of them have say how many,
 * and a press puts them on the rest. Typing goes on from the ones known; the
 * photos taken with these say what else may go on them.
 */
export function Keywords({
  chosen,
  all,
  shared,
}: {
  chosen: readonly Work[];
  all: readonly Work[];
  shared: SharedInfo['keywords'];
}) {
  const t = useT();
  const list = useKeywordListStore((s) => s.list);
  const ids = chosen.map((work) => work.id);
  const whole = shared
    .filter(({ count }) => count === chosen.length)
    .map(({ name }) => name);

  const known = useMemo(
    () =>
      uniqueKeywords([
        ...(list ?? []).map(({ name }) => name),
        ...all.flatMap(({ info, file }) => [
          ...info.keywords,
          ...(file?.keywords ?? []),
        ]),
      ]),
    [list, all],
  );
  const nearby = useMemo(
    () => keywordsNearby(chosen, all, NEARBY),
    [chosen, all],
  );

  const add = (names: readonly string[]) => {
    const keywords = names.map((name) => name.trim()).filter(Boolean);
    if (keywords.length) {
      noteKeywords(keywords);
      void say(ids, { addKeywords: keywords });
    }
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      <SuggestInput
        label={t('Keywords')}
        offers={t('Keywords there are')}
        placeholder={t('Add a keyword')}
        // Only what is after the last comma is still being typed.
        likeOf={(typed) =>
          keywordsLike(
            known,
            typed.slice(typed.lastIndexOf(',') + 1),
            whole,
            LIKE,
          )
        }
        onTake={(typed, offer) =>
          add(
            offer === null
              ? typed.split(',')
              : [...typed.split(',').slice(0, -1), offer],
          )
        }
        // Left typed, it goes on: nothing typed is lost.
        takesOnLeave
      />
      {shared.length ? (
        <ul
          aria-label={t('Keywords')}
          className="m-0 flex list-none flex-wrap gap-1 p-0"
        >
          {shared.map(({ name, count }) => {
            const isWhole = count === chosen.length;
            return (
              <li
                key={name}
                className={cn(
                  'flex max-w-full items-center rounded-full bg-muted pl-2.5 text-xs',
                  !isWhole &&
                    'border border-dashed border-border bg-transparent',
                )}
              >
                {isWhole ? (
                  <span className="min-w-0 py-1 [overflow-wrap:anywhere]">
                    {name}
                  </span>
                ) : (
                  <button
                    type="button"
                    title={t('Put it on all {count}', { count: chosen.length })}
                    aria-label={t('{name}, on {some} of {count}', {
                      name,
                      some: count,
                      count: chosen.length,
                    })}
                    onClick={() => add([name])}
                    className="min-w-0 rounded-md py-1 text-left text-muted-foreground outline-none [overflow-wrap:anywhere] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2.5"
                  >
                    {name}{' '}
                    <span className="text-2xs tabular-nums">
                      {count}/{chosen.length}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  aria-label={t('Take {name} off', { name })}
                  onClick={() =>
                    void say(
                      ids,
                      { removeKeywords: [name] },
                      // Which of many had it is not to be told again by hand.
                      count > 1 ? changedWords(count) : undefined,
                    )
                  }
                  className="grid size-6 shrink-0 place-items-center rounded-full text-faint outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-9"
                >
                  <XIcon aria-hidden className="size-3" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <HandWords ids={ids} whole={whole} />
      {nearby.length ? (
        // biome-ignore lint/a11y/useSemanticElements: buttons beside each other, not a form's
        <div
          role="group"
          aria-label={t('On photos taken with these')}
          className="flex flex-wrap items-center gap-1"
        >
          <span className="w-full text-2xs text-faint">
            {t('On photos taken with these')}
          </span>
          {nearby.map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => add([name])}
              className="flex max-w-full items-center gap-1 rounded-full border border-border px-2 py-0.5 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-9 pointer-coarse:px-3"
            >
              <PlusIcon aria-hidden className="size-3 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
