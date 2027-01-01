'use client';

import type { Step } from '@photo/doc';
import { type Photo, useT } from '@photo/editor';
import {
  ensureFont,
  fontFamilyOf,
  fontLetters,
  letterForms,
  onFonts,
} from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Skeleton } from '@photo/ui/components/skeleton';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useLettersKept } from '../../../shared/model/letters-kept';
import { putStyle, shownStyle } from '../../../shared/model/tools/letters';
import { type Typing, wordsOf } from '../../../shared/model/tools/typing';
import {
  COMMON,
  LETTER_KINDS,
  type LetterKind,
  NAMED,
  ofKind,
} from '../lib/letter-kinds';
import { putLetter } from '../model/put-letter';

/** A letter's square, at least: a finger's is larger. */
const CELL = 36;
const FINGER = 44;
const ROWS = 6;

const codeOf = (letter: string) =>
  `U+${(letter.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;

/** What a letter is called in a list read aloud: itself and its code. */
const nameOf = (letter: string) => `${letter} ${codeOf(letter)}`;

const CELL_CLASS =
  'grid min-w-0 place-items-center rounded-md text-lg leading-none text-foreground hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-accent';

/** The letters of a font at a weight; undefined while they are read, null when they can't be. */
function useFontLetters(font: string, weight: number) {
  const [read, setRead] = useState<{
    of: string;
    letters: readonly string[] | null;
  } | null>(null);
  const of = `${font}|${weight}`;
  useEffect(() => {
    let wanted = true;
    void fontLetters(font, weight).then((codes) => {
      if (!wanted) return;
      const letters = codes?.map((code) => String.fromCodePoint(code)) ?? null;
      setRead({ of, letters });
    });
    return () => {
      wanted = false;
    };
  }, [font, weight, of]);
  return read?.of === of ? read.letters : undefined;
}

/** How many other forms of the one letter picked its font has. */
function useForms(font: string, weight: number, letter: string | null) {
  const [forms, setForms] = useState({ of: '', count: 0 });
  const of = `${font}|${weight}|${letter}`;
  useEffect(() => {
    if (!letter) return;
    let wanted = true;
    void letterForms(font, weight, letter).then((count) => {
      if (wanted) setForms({ of, count });
    });
    return () => {
      wanted = false;
    };
  }, [font, weight, letter, of]);
  return letter && forms.of === of ? forms.count : 0;
}

/**
 * The letters of a text's font to put in it (Illustrator's Glyphs panel):
 * all it has, by kind, those put in last first; the other forms of the
 * letter picked; and the letters with nothing to see, by their names.
 */
export function LetterPicker({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const recent = useLettersKept((s) => s.recent);
  const [kind, setKind] = useState<LetterKind>('all');
  const scroller = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(7);
  const [tall, setTall] = useState(CELL);
  const font = String(shownStyle(step, typing, 'font').value);
  const weight = Number(shownStyle(step, typing, 'weight').value) || 400;
  const read = useFontLetters(font, weight);
  const letters = ofKind(read ?? COMMON, kind);
  const rows = Math.ceil(letters.length / columns);
  const one =
    typing && typing.end - typing.start === 1
      ? Array.from(wordsOf(step))[typing.start]
      : null;
  const forms = useForms(font, weight, one);
  const form = Number(shownStyle(step, typing, 'alternate').value ?? 0);
  const [, drawn] = useState(0);
  useEffect(() => onFonts(() => drawn((count) => count + 1)), []);

  useLayoutEffect(() => {
    const own = scroller.current;
    if (!own) return;
    const measure = () => {
      const least = window.matchMedia('(pointer: coarse)').matches
        ? FINGER
        : CELL;
      const count = Math.max(1, Math.floor(own.clientWidth / least));
      setColumns(count);
      setTall(Math.max(least, Math.floor(own.clientWidth / count)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(own);
    return () => observer.disconnect();
  }, []);

  const virtualizer = useVirtualizer({
    count: rows,
    getScrollElement: () => scroller.current,
    estimateSize: () => tall,
    overscan: 3,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: as tall as they are now
  useLayoutEffect(() => virtualizer.measure(), [tall, columns]);
  const items = virtualizer.getVirtualItems();
  const seen = items
    .map(({ index }) =>
      letters.slice(index * columns, (index + 1) * columns).join(''),
    )
    .join('');
  // A font of many files loads those of the letters in sight.
  useEffect(() => {
    void ensureFont(font, weight, seen);
  }, [font, weight, seen]);

  const style = { fontFamily: fontFamilyOf(font), fontWeight: weight };
  const put = (letter: string) => putLetter(photo.id, step.id, letter);
  const cell = (letter: string) => (
    <button
      key={letter}
      type="button"
      aria-label={nameOf(letter)}
      title={codeOf(letter)}
      onClick={() => put(letter)}
      className={CELL_CLASS}
      style={{ height: tall }}
    >
      <span aria-hidden="true" style={style}>
        {letter}
      </span>
    </button>
  );
  const grid = { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` };
  return (
    <section
      aria-label={t('Letters of the font')}
      data-letter-picker
      className="grid grid-cols-1 gap-2"
    >
      {forms > 0 ? (
        <div className="grid grid-cols-1 gap-1">
          <span className="text-xs whitespace-nowrap text-muted-foreground">
            {t('Other forms of this letter')}
          </span>
          <div
            role="toolbar"
            aria-label={t('Other forms of this letter')}
            className="grid"
            style={grid}
          >
            {Array.from({ length: forms + 1 }, (_, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: a form is its number
                key={i}
                type="button"
                aria-label={
                  i ? t('Form {number}', { number: i }) : t('As it is')
                }
                aria-pressed={form === i}
                onClick={() =>
                  putStyle(photo.id, step.id, { alternate: i || null })
                }
                className={CELL_CLASS}
                style={{ height: tall }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    ...style,
                    ...(i ? { fontFeatureSettings: `"aalt" ${i}` } : {}),
                  }}
                >
                  {one}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {recent.length ? (
        <div
          role="toolbar"
          aria-label={t('Put in last')}
          className="grid border-b pb-1"
          style={grid}
        >
          {recent
            .filter((each) => !NAMED.some(({ letter }) => letter === each))
            .slice(0, columns)
            .map(cell)}
        </div>
      ) : null}
      <NativeSelect
        size="sm"
        aria-label={t('Which letters')}
        value={kind}
        onChange={({ target }) => {
          setKind(target.value as LetterKind);
          scroller.current?.scrollTo({ top: 0 });
        }}
        className="w-full"
      >
        {LETTER_KINDS.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {t(name)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <div
        ref={scroller}
        data-font-letters={read === undefined ? 'reading' : letters.length}
        aria-busy={read === undefined}
        className="overflow-y-auto overscroll-contain scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
        style={{ height: tall * ROWS }}
      >
        {read === undefined ? (
          <Skeleton className="h-full w-full" />
        ) : letters.length ? (
          <div
            className="relative"
            style={{ height: virtualizer.getTotalSize() }}
          >
            {items.map(({ index, start }) => (
              <div
                key={index}
                className="absolute inset-x-0 top-0 grid"
                style={{ ...grid, transform: `translateY(${start}px)` }}
              >
                {letters
                  .slice(index * columns, (index + 1) * columns)
                  .map(cell)}
              </div>
            ))}
          </div>
        ) : (
          <p className="m-0 p-2 text-xs text-muted-foreground">
            {t('This font has none of these.')}
          </p>
        )}
      </div>
      <NativeSelect
        size="sm"
        aria-label={t('Spaces and breaks')}
        value=""
        onChange={({ target }) => put(target.value)}
        className="w-full"
      >
        <NativeSelectOption value="" disabled>
          {t('Spaces and breaks')}
        </NativeSelectOption>
        {NAMED.map(({ letter, name }) => (
          <NativeSelectOption key={letter} value={letter}>
            {t(name)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </section>
  );
}
