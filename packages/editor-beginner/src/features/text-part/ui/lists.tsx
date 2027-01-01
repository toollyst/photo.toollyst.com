'use client';

import { listItemAt, type Step } from '@photo/doc';
import { msg, type Photo, useT } from '@photo/editor';
import {
  BULLETS,
  DEEPEST_LIST,
  isCursive,
  type ListKind,
  NUMBERS,
  readsFromRight,
} from '@photo/engine';
import { NumberInput } from '@photo/ui-fields';
import {
  IndentDecreaseIcon,
  IndentIncreaseIcon,
  ListIcon,
  ListOrderedIcon,
  PilcrowLeftIcon,
  PilcrowRightIcon,
  StretchHorizontalIcon,
} from 'lucide-react';

import {
  moveItem,
  putList,
  putParagraph,
  shownParagraph,
} from '../../../shared/model/tools/letters';
import { type Typing, wordsOf } from '../../../shared/model/tools/typing';
import { BarChip } from '../../../shared/ui/glass';
import { Tile } from './tile';

/** What may stand before each: bullets, and how the first number is written. */
const MARKS: Readonly<Record<Exclude<ListKind, 'none'>, readonly string[]>> = {
  bullet: ['•', '–', '·', '→', '✓'],
  number: ['1.', '1)', '(1)', '01', 'a.', 'A.', 'i.', 'I.', '가.', '①'],
};
/** A list starts at most here. */
const MOST_NUMBER = 99_999;
const OWN = { bullet: BULLETS, number: NUMBERS } as const;

/** Whether which way a text runs is asked here: some of it is written from the right, or it was told. */
export const saysWay = (step: Step) =>
  (step.values.direction ?? 'auto') !== 'auto' ||
  (Array.isArray(step.values.runs) &&
    step.values.runs.some(({ direction }) => direction)) ||
  readsFromRight(wordsOf(step));

/**
 * A text's paragraphs as a list, and which way they run: the marks when
 * they are one, the way when some of it is written from the right.
 */
export function Lists({
  photo,
  step,
  typing,
}: {
  photo: Photo;
  step: Step;
  typing: Typing | null;
}) {
  const t = useT();
  const kind = shownParagraph(step, typing, 'list');
  const mark = shownParagraph(step, typing, 'listMark');
  const level = shownParagraph(step, typing, 'listLevel').value;
  const from = shownParagraph(step, typing, 'listFrom');
  const list = kind.mixed || kind.value === 'none' ? null : kind.value;
  const item = typing && listItemAt(step, typing.start);
  const words = wordsOf(step);
  const way = shownParagraph(step, typing, 'direction');
  const turns = saysWay(step);
  const kashida = shownParagraph(step, typing, 'kashida').value;
  const lists: readonly [Exclude<ListKind, 'none'>, string, typeof ListIcon][] =
    [
      ['bullet', msg('Bulleted list'), ListIcon],
      ['number', msg('Numbered list'), ListOrderedIcon],
    ];
  const ways: readonly ['ltr' | 'rtl', string, typeof ListIcon][] = [
    ['ltr', msg('From the left'), PilcrowRightIcon],
    ['rtl', msg('From the right'), PilcrowLeftIcon],
  ];
  return (
    <section
      aria-label={t('Lists')}
      data-text-lists
      className="grid grid-cols-1 gap-1.5"
    >
      <div className="flex flex-wrap items-center gap-0.5">
        {lists.map(([each, name, Icon]) => (
          <Tile
            key={each}
            label={t(name)}
            pressed={list === each}
            icon={<Icon />}
            onClick={() =>
              putList(photo.id, step.id, list === each ? 'none' : each)
            }
          />
        ))}
        {item && typing ? (
          <>
            <Tile
              label={t('Further out')}
              icon={<IndentDecreaseIcon />}
              onClick={() => moveItem(typing, -1)}
            />
            <Tile
              label={t('Further in')}
              disabled={item.level >= DEEPEST_LIST}
              icon={<IndentIncreaseIcon />}
              onClick={() => moveItem(typing, 1)}
            />
          </>
        ) : null}
        {turns
          ? ways.map(([each, name, Icon]) => (
              <Tile
                key={each}
                label={t(name)}
                pressed={!way.mixed && way.value === each}
                icon={<Icon />}
                onClick={() =>
                  putParagraph(
                    photo.id,
                    step.id,
                    'direction',
                    way.value === each ? 'auto' : each,
                  )
                }
              />
            ))
          : null}
        {isCursive(words) ? (
          <Tile
            label={t('Kashida')}
            pressed={kashida}
            icon={<StretchHorizontalIcon />}
            onClick={() => putParagraph(photo.id, step.id, 'kashida', !kashida)}
          />
        ) : null}
      </div>
      {list ? (
        <div
          role="toolbar"
          aria-label={t('What is before each')}
          className="flex flex-wrap items-center gap-1"
        >
          {MARKS[list].map((each) => (
            <BarChip
              key={each}
              pressed={
                !mark.mixed &&
                (mark.value || OWN[list][level % OWN[list].length]) === each
              }
              onClick={() => putList(photo.id, step.id, list, each)}
              className="min-w-9 tabular-nums"
            >
              {each}
            </BarChip>
          ))}
          {list === 'number' ? (
            <label
              htmlFor="list-from"
              className="ml-auto flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground"
            >
              {t('First number')}
              <NumberInput
                id="list-from"
                value={from.value}
                min={0}
                max={MOST_NUMBER}
                step={1}
                onChange={(value) =>
                  putParagraph(photo.id, step.id, 'listFrom', value)
                }
                className="w-16"
              />
            </label>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
