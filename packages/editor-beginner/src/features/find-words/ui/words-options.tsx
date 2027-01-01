'use client';

import { fontsInText, replacePlaces, type TextPlace } from '@photo/doc';
import {
  FontPicker,
  keepSpellingLanguage,
  layerFrame,
  learnWord,
  msg,
  type Photo,
  photoSpeller,
  putDown,
  replaceFontIn,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  ensureFont,
  localFontName,
  SPELLING_LANGUAGES,
  spellingLanguage,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { Input } from '@photo/ui/components/input';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  SearchIcon,
  SpellCheckIcon,
  TypeIcon,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';

import { wordsOf } from '../../../shared/model/tools/typing';
import { useWords, type WordsWay } from '../../../shared/model/words';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { Says, type WayOf, Ways } from '../../../shared/ui/ways';
import {
  goOn,
  readKept,
  tryAgain,
  useChecked,
  useFound,
  useSpelling,
} from '../model/found';
import { useMissingFonts } from '../model/missing';

const WAYS: readonly WayOf<WordsWay>[] = [
  { way: 'find', name: msg('Find'), icon: SearchIcon, says: '' },
  { way: 'spelling', name: msg('Spelling'), icon: SpellCheckIcon, says: '' },
  { way: 'fonts', name: msg('Fonts'), icon: TypeIcon, says: '' },
];

/** Korean and Greek words are known by their letters. */
const LANGUAGES = SPELLING_LANGUAGES.filter(
  ({ value }) => value !== 'ko' && value !== 'el',
);

/** So much of the text round a word is shown, in letters. */
const ROUND = 18;

/** Puts words where others are, the letters round them as they were. */
function put(photo: Photo, places: readonly TextPlace[], words: string) {
  const frame = layerFrame(photo);
  return usePhotoStore
    .getState()
    .edit(photo.id, (now) => replacePlaces(now, places, words, frame));
}

/** A word in the text it is in. */
function InText({ photo, place }: { photo: Photo; place: TextPlace }) {
  const step = photo.steps.find(({ id }) => id === place.stepId);
  const letters = Array.from(wordsOf(step));
  const [from, to] = [
    Math.max(0, place.start - ROUND),
    Math.min(letters.length, place.end + ROUND),
  ];
  return (
    <p
      data-word-in-text
      className="m-0 rounded-lg bg-muted px-2.5 py-2 text-xs [overflow-wrap:anywhere] text-muted-foreground"
    >
      {from > 0 ? '… ' : ''}
      {letters.slice(from, place.start).join('')}
      <mark className="bg-transparent font-semibold text-foreground">
        {letters.slice(place.start, place.end).join('')}
      </mark>
      {letters.slice(place.end, to).join('')}
      {to < letters.length ? ' …' : ''}
    </p>
  );
}

/** Which of how many, and the ones before and after it. */
function Going({ count, at }: { count: number; at: number }) {
  const t = useT();
  return (
    <div className="flex items-center">
      <span
        role="status"
        data-words-count
        className="mr-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums"
      >
        {count
          ? t('{index} of {count}', { index: at + 1, count })
          : t('Nothing found')}
      </span>
      <BarTile
        label={t('The one before')}
        disabled={count < 2}
        onClick={() => goOn(count, at, -1)}
        icon={<ChevronLeftIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
      <BarTile
        label={t('The next one')}
        disabled={count < 2}
        onClick={() => goOn(count, at, 1)}
        icon={<ChevronRightIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
    </div>
  );
}

const FIELD = 'h-8 pointer-coarse:h-11';

function Find({ photo }: { photo: Photo }) {
  const t = useT();
  const { find, replace, matchCase, wholeWord } = useWords();
  const { places, at } = useFound(photo);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, []);
  const place = places[at];
  return (
    <>
      <Input
        ref={field}
        type="search"
        aria-label={t('Find')}
        placeholder={t('Find')}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={find}
        onChange={(event) =>
          useWords.setState({ find: event.target.value, at: 0 })
        }
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          goOn(places.length, at, event.shiftKey ? -1 : 1);
        }}
        className={`${FIELD} [&::-webkit-search-cancel-button]:hidden`}
      />
      <div className="flex flex-wrap gap-1">
        <BarChip
          pressed={matchCase}
          onClick={() => useWords.setState({ matchCase: !matchCase, at: 0 })}
        >
          {t('Match case')}
        </BarChip>
        <BarChip
          pressed={wholeWord}
          onClick={() => useWords.setState({ wholeWord: !wholeWord, at: 0 })}
        >
          {t('Whole words')}
        </BarChip>
      </div>
      {find ? <Going count={places.length} at={at} /> : null}
      {place ? <InText photo={photo} place={place} /> : null}
      <Input
        aria-label={t('Replace with')}
        placeholder={t('Replace with')}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={replace}
        onChange={(event) => useWords.setState({ replace: event.target.value })}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (place) put(photo, [place], replace);
        }}
        className={FIELD}
      />
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="sm"
          variant="outline"
          disabled={!place}
          onClick={() => {
            if (place) put(photo, [place], replace);
          }}
          className="pointer-coarse:h-11"
        >
          {t('Replace')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!place}
          onClick={() => put(photo, places, replace)}
          className="pointer-coarse:h-11"
        >
          {t('Replace all')}
        </Button>
      </div>
    </>
  );
}

function Spelling({ photo }: { photo: Photo }) {
  const t = useT();
  const { state, language } = useChecked();
  const { places, at } = useFound(photo);
  const place = places[at];
  const word = place?.word ?? '';
  const asked = place?.language;
  const [might, setMight] = useState<{ of: string; words: string[] }>();
  useEffect(() => {
    if (!word || !asked) return;
    let live = true;
    photoSpeller
      .suggest(word.normalize('NFC'), asked)
      .catch(() => [])
      .then((words) => {
        if (live) setMight({ of: word, words: words.slice(0, 6) });
      });
    return () => {
      live = false;
    };
  }, [word, asked]);
  useEffect(readKept, []);
  const pass = () =>
    useWords.setState(({ passed }) => ({
      passed: [...passed, word.toLowerCase()],
    }));
  return (
    <>
      <NativeSelect
        aria-label={t('Language of the words')}
        value={language}
        onChange={(event) => {
          keepSpellingLanguage(spellingLanguage(event.target.value));
          readKept();
        }}
        className="w-full pointer-coarse:[&>select]:h-11"
      >
        {LANGUAGES.map(({ value, label }) => (
          <NativeSelectOption key={value} value={value}>
            {t(label)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {state === 'failed' ? (
        <div role="alert" className="grid grid-cols-1 gap-1.5">
          <Says>
            {t('The dictionary couldn’t be loaded. Check the connection.')}
          </Says>
          <Button
            size="sm"
            variant="outline"
            onClick={tryAgain}
            className="justify-self-start pointer-coarse:h-11"
          >
            {t('Try again')}
          </Button>
        </div>
      ) : state === 'checking' && !place ? (
        <p role="status" className="m-0 text-xs text-muted-foreground">
          {t('Checking the words…')}
        </p>
      ) : place ? (
        <>
          <Going count={places.length} at={at} />
          <InText photo={photo} place={place} />
          {place.repeated ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => put(photo, [place], '')}
              className="justify-self-start pointer-coarse:h-11"
            >
              {t('Said twice: take one away')}
            </Button>
          ) : (
            <section
              aria-label={t('What it might be')}
              data-suggestions
              className="flex min-h-[34px] flex-wrap content-start gap-1 pointer-coarse:min-h-11"
            >
              {might?.of === word && !might.words.length ? (
                <Says>{t('No word like it in the dictionary.')}</Says>
              ) : null}
              {might?.of === word
                ? might.words.map((each) => (
                    <BarChip
                      key={each}
                      onClick={() => put(photo, [place], each)}
                      className="bg-accent/60 text-foreground"
                    >
                      {each}
                    </BarChip>
                  ))
                : null}
            </section>
          )}
          {place.repeated ? null : (
            <div className="flex flex-wrap gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={pass}
                className="pointer-coarse:h-11"
              >
                {t('It is right here')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  learnWord(word);
                  readKept();
                }}
                className="pointer-coarse:h-11"
              >
                {t('Add to my words')}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p role="status" className="m-0 text-xs text-muted-foreground">
          {t('No wrong word found.')}
        </p>
      )}
      <Says>
        {t(
          'Each word is looked up by itself: spaces and how a sentence goes aren’t checked.',
        )}
      </Says>
    </>
  );
}

/** A row of the photo's fonts: which, on how many texts, and another for it. */
function Fonts({ photo }: { photo: Photo }) {
  const t = useT();
  const fonts = fontsInText(photo);
  const missing = useMissingFonts(photo);
  const change = async (from: string, to: string, ids: readonly string[]) => {
    // Here before the letters are set in it: they would be measured in another.
    await Promise.all(
      photo.steps
        .filter(({ id }) => ids.includes(id))
        .map((step) =>
          ensureFont(to, Number(step.values.weight ?? 700), wordsOf(step)),
        ),
    );
    replaceFontIn(photo.id, from, to);
  };
  return (
    <>
      <Says>{t('Pick another for one, and every text in it changes.')}</Says>
      <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
        {fonts.map(({ font, stepIds }) => (
          <li key={font} className="grid grid-cols-1 gap-1">
            <FontPicker
              label={t('Font')}
              value={font}
              sample={wordsOf(photo.steps.find(({ id }) => id === stepIds[0]))}
              onChange={(to) => void change(font, to, stepIds)}
            />
            {missing.includes(font) ? (
              <span data-font-missing className="text-2xs text-warning">
                {t('Not on this device: {name}', {
                  name: localFontName(font) ?? font,
                })}
              </span>
            ) : null}
            <span className="text-2xs text-muted-foreground tabular-nums">
              {stepIds.length === 1
                ? t('In one text')
                : t('In {count} texts', { count: stepIds.length })}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

const PARTS: Record<WordsWay, (props: { photo: Photo }) => ReactNode> = {
  find: Find,
  spelling: Spelling,
  fonts: Fonts,
};

/** Finding and replacing, the spelling and the fonts of the photo's texts. */
export function WordsOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const way = useWords((s) => s.way);
  useSpelling(photoId);
  if (!photo) return null;
  const Part = PARTS[way];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape is heard from its fields
    <div
      data-find-words={way}
      className="grid grid-cols-1 gap-2.5"
      onKeyDown={(event) => {
        // Typed in a field, it leaves the tool, not only the field.
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        if (!(event.target instanceof HTMLInputElement)) return;
        event.preventDefault();
        event.stopPropagation();
        putDown(photoId);
      }}
    >
      <div className="flex flex-wrap gap-1">
        <Ways
          ways={WAYS}
          now={way}
          onPick={(next) => useWords.setState({ way: next, at: 0 })}
        />
      </div>
      <Part photo={photo} />
    </div>
  );
}
