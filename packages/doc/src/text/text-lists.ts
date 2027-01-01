import {
  DEEPEST_LIST,
  LIST_KEYS,
  type ListKind,
  type Size,
  styleAt,
  styleRuns,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import {
  atItsSize,
  paragraphRanges,
  runsOf,
  styleParagraphs,
} from './text-style';

/*
 * Bulleted and numbered lists: paragraphs with a mark before each, and what
 * Enter, Tab and Backspace do in one. Numbers are counted as the text is
 * laid out, so they are never in it.
 */

/** Nothing of a list. */
const NO_LIST = Object.fromEntries(LIST_KEYS.map((key) => [key, null]));

/** The item of a list a place in a text is in; null when it is in none. */
export type ListItem = {
  kind: 'bullet' | 'number';
  level: number;
  /** Which paragraph it is, and its letters without the break after them. */
  paragraph: number;
  start: number;
  end: number;
};

const lettersOf = (step: Step) => Array.from(String(step.values.text ?? ''));

/** The letter a paragraph's settings are on: its first, or the break before the last one when it has none. */
const holderOf = ({ start, end }: { start: number; end: number }) =>
  end > start ? start : start - 1;

export function listItemAt(step: Step, index: number): ListItem | null {
  const letters = lettersOf(step);
  const all = paragraphRanges(letters);
  const paragraph = all.findLastIndex(({ start }) => start <= index);
  const own = all[paragraph];
  if (!own) return null;
  const { list, listLevel = 0 } = styleAt(runsOf(step), holderOf(own));
  if (list !== 'bullet' && list !== 'number') return null;
  return {
    kind: list,
    level: listLevel,
    paragraph,
    start: own.start,
    end:
      own.end > own.start && letters[own.end - 1] === '\n'
        ? own.end - 1
        : own.end,
  };
}

/**
 * Paragraphs of a text (by number; all when empty) made a list of `kind`,
 * each mark as `mark` says (its level's own when not), or out of any list.
 * Null when the step is no text, or nothing changes.
 */
export function makeList(
  photo: PhotoDocument,
  stepId: string,
  paragraphs: number[],
  kind: ListKind,
  frame: Size,
  mark?: string,
): Edit<true> | null {
  const made = styleParagraphs(
    photo,
    stepId,
    paragraphs,
    kind === 'none'
      ? NO_LIST
      : { list: kind, listMark: mark ?? null, listFrom: null },
  );
  return atItsSize(photo, stepId, made && { ...made, label: 'List' }, frame);
}

/**
 * A list's item at letter `index` further in by `by` levels, or further
 * out; past the first level out of the list. Null when it is in none, or
 * as deep as it goes.
 */
export function indentItem(
  photo: PhotoDocument,
  stepId: string,
  index: number,
  by: number,
  frame: Size,
): Edit<true> | null {
  const step = photo.steps.find(({ id }) => id === stepId);
  const item = step && listItemAt(step, index);
  if (!item) return null;
  const level = item.level + by;
  if (level > DEEPEST_LIST) return null;
  const letters = lettersOf(step);
  const own = paragraphRanges(letters)[item.paragraph];
  const from = holderOf(own);
  const runs = styleRuns(
    runsOf(step),
    from,
    Math.max(own.end, from + 1),
    level < 0 ? NO_LIST : { listLevel: level || null },
  );
  return atItsSize(
    photo,
    stepId,
    {
      label: 'List',
      steps: photo.steps.map((each) =>
        each.id === stepId
          ? { ...each, values: { ...each.values, runs } }
          : each,
      ),
      selection: photo.selection,
      result: true,
    },
    frame,
  );
}
