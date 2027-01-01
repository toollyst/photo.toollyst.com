'use client';

import {
  keywordsAtHand,
  loadKeywordSets,
  setKeywordSet,
  takeKeywordSet,
  useKeyLabels,
  useKeywordSets,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { IconButton, inputClass } from '@photo/ui-fields';
import { BookmarkPlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { toggleKeyword } from '../../../shared/model/hand-keywords';
import { HAND_KEYS } from '../../../shared/model/marks';

/** The set at hand while none is: those used last. */
const LAST = '';

/**
 * Nine keywords at hand, each on a key: a set the person keeps, or those
 * used last. A press puts one on the photos, or takes it off when all have
 * it; the photos' own are kept as a set.
 */
export function HandWords({
  ids,
  whole,
}: {
  ids: readonly string[];
  /** The keywords every one of them has. */
  whole: readonly string[];
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const kept = useKeywordSets();
  const [naming, setNaming] = useState<string | null>(null);
  useEffect(loadKeywordSets, []);
  const words = keywordsAtHand(kept);
  const has = new Set(whole.map((each) => each.toLowerCase()));
  if (!words.length && !kept.sets.length && !whole.length) return null;
  return (
    <fieldset
      aria-label={t('Keywords at hand')}
      data-hand-words
      className="m-0 grid min-w-0 grid-cols-1 gap-1 border-0 p-0"
    >
      <div className="flex items-center gap-1">
        {kept.sets.length ? (
          <NativeSelect
            aria-label={t('Keyword set')}
            value={kept.at ?? LAST}
            onChange={(event) => takeKeywordSet(event.target.value || null)}
            className="h-7 w-full min-w-0 text-xs pointer-coarse:h-11"
          >
            <NativeSelectOption value={LAST}>
              {t('Used last')}
            </NativeSelectOption>
            {kept.sets.map(({ name }) => (
              <NativeSelectOption key={name} value={name}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <span className="text-2xs whitespace-nowrap text-faint">
            {t('Used last')}
          </span>
        )}
        <span className="flex-1" />
        <IconButton
          label={t('Keep these photos’ keywords as a set')}
          icon={<BookmarkPlusIcon />}
          disabled={!whole.length}
          onClick={() => setNaming(naming === null ? '' : null)}
          className="pointer-coarse:size-11"
        />
        <IconButton
          label={t('Delete the set')}
          icon={<Trash2Icon />}
          disabled={!kept.at}
          onClick={() => kept.at && setKeywordSet(kept.at, [])}
          className="pointer-coarse:size-11"
        />
      </div>
      {naming === null ? null : (
        <form
          className="flex gap-1"
          onSubmit={(event) => {
            event.preventDefault();
            if (!naming.trim()) return;
            setKeywordSet(naming, whole);
            setNaming(null);
          }}
        >
          <input
            // biome-ignore lint/a11y/noAutofocus: asked for by the press that shows it
            autoFocus
            aria-label={t('Name of the set')}
            placeholder={t('Name of the set')}
            value={naming}
            onChange={(event) => setNaming(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.stopPropagation();
              setNaming(null);
            }}
            className={`${inputClass} h-7 min-w-0 flex-1 text-xs pointer-coarse:h-11`}
          />
          <Button
            type="submit"
            size="sm"
            disabled={!naming.trim()}
            className="h-7 pointer-coarse:h-11"
          >
            {t('Save')}
          </Button>
        </form>
      )}
      <div className="flex flex-wrap gap-1">
        {words.map((name, i) => {
          const isOn = has.has(name.toLowerCase());
          return (
            <button
              key={name}
              type="button"
              aria-pressed={isOn}
              onClick={() => void toggleKeyword(ids, name)}
              className="flex max-w-full items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-left text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-accent-foreground pointer-coarse:min-h-11 pointer-coarse:px-3"
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
              <span
                aria-hidden
                className="text-2xs text-faint pointer-coarse:hidden"
              >
                {keyOf(HAND_KEYS[i].id)}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
