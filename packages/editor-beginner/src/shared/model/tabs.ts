import { type PhotoDocument, type Step, setTabStops } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import {
  parseTabStops,
  styleAt,
  type TabAlign,
  type TabStop,
  type TextRun,
} from '@photo/engine';
import { create } from 'zustand';

import { type Typing, wordsOf } from './tools/typing';

/*
 * The tab ruler over a text that is typed in: whether it is there, and the
 * stop on it that is picked, by where it is.
 */

type Tabs = { on: boolean; picked: number | null; align: TabAlign };

export const useTabs = create<Tabs>(() => ({
  on: false,
  picked: null,
  align: 'left',
}));

/** The paragraphs a caret is in, or what is picked is, by number; every one of a text nobody types in. */
export function paragraphsPicked(step: Step, typing: Typing | null) {
  const letters = Array.from(wordsOf(step));
  const breaks = (until: number) =>
    letters.slice(0, until).filter((letter) => letter === '\n').length;
  if (!typing || typing.stepId !== step.id) {
    return Array.from({ length: breaks(letters.length) + 1 }, (_, i) => i);
  }
  const first = breaks(typing.start);
  const last = breaks(Math.max(typing.start, typing.end - 1));
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** Where a paragraph starts, in letters. */
export function startOfParagraph(step: Step, paragraph: number): number {
  const letters = Array.from(wordsOf(step));
  let at = 0;
  for (let i = 0; i < paragraph; i++) at = letters.indexOf('\n', at) + 1;
  return at;
}

/** The stops of the first paragraph picked: the ruler's. */
export function stopsOf(step: Step, typing: Typing | null): TabStop[] {
  const runs = Array.isArray(step.values.runs)
    ? (step.values.runs as TextRun[])
    : [];
  const [first] = paragraphsPicked(step, typing);
  const own = styleAt(runs, startOfParagraph(step, first)).tabStops;
  return parseTabStops(own ?? step.values.tabStops);
}

/** Puts these stops on the paragraphs picked. */
export function putStops(
  photo: Photo,
  step: Step,
  typing: Typing | null,
  stops: TabStop[],
  key?: string,
) {
  const all = Array.from(wordsOf(step)).filter((letter) => letter === '\n');
  const picked = paragraphsPicked(step, typing);
  // On every one of them, it is the text's own.
  const some = picked.length <= all.length ? picked : undefined;
  usePhotoStore.getState().edit(photo.id, (now: PhotoDocument) => {
    const edit = setTabStops(now, step.id, stops, some);
    return edit && { ...edit, ...(key ? { key, live: true } : {}) };
  });
}

/** The stops with one of them another way, or gone; in order along the line. */
export const withStop = (
  stops: readonly TabStop[],
  at: number,
  how: Partial<TabStop> | null,
): TabStop[] =>
  stops
    .flatMap((stop) =>
      stop.at !== at ? [stop] : how ? [{ ...stop, ...how }] : [],
    )
    .sort((a, b) => a.at - b.at);
