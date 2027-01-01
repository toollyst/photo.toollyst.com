import {
  CHARACTER_KEYS,
  PARAGRAPH_KEYS,
  type RunStyle,
  styleAt,
  type TextRun,
} from '@photo/engine';

import type { NamedStyle, PhotoDocument, Step } from '../document';
import { stepLayers } from '../step-layers';
import {
  asStyled,
  LINK,
  ownedBy,
  paragraphRanges,
  runsOf,
  sizeSaid,
  styleOnText,
  stylesOf,
  type TextSizes,
  type TextStyleKind,
} from './text-style';

/*
 * What of a text follows which named style, what is set there otherwise
 * (Photoshop's "+", said by name), and a style's settings read off letters.
 */

type Range = { start: number; end: number };
type Settings = Record<string, unknown>;

/** The runs a range is made of, its plain parts too, in order. */
function partsOf(runs: readonly TextRun[], { start, end }: Range) {
  const edges = [
    ...new Set([start, ...runs.flatMap((run) => [run.start, run.end]), end]),
  ]
    .filter((edge) => edge >= start && edge <= end)
    .sort((a, b) => a - b);
  return edges.slice(0, -1).map((from) => {
    const over = runs.find((run) => run.start <= from && run.end > from);
    return over ?? { start: from, end: from };
  });
}

const lettersOf = (step: Step) => Array.from(String(step.values.text ?? ''));

/** The letters a style of a kind is about: those picked, or all of the text; whole paragraphs for a paragraph's. */
function lettersFor(step: Step, kind: TextStyleKind, picked: Range | null) {
  const letters = lettersOf(step);
  if (!picked) return [{ start: 0, end: letters.length }];
  return kind === 'character'
    ? [picked]
    : paragraphRanges(letters).filter(
        ({ start, end }) => start <= picked.end && end > picked.start,
      );
}

export type StyleHere = {
  /** The style all of them follow; null when none does, or not one. */
  style: NamedStyle<Settings> | null;
  /** Some follow it or another, some don't. */
  mixed: boolean;
  /** What is set otherwise than the style says, by setting; "size" for how big. */
  differs: string[];
  /** The first letter set otherwise; null when none is. */
  changed: number | null;
};

/** The named style of a kind letters of a text follow, and what of it was changed there by hand. */
export function textStyleHere(
  photo: PhotoDocument,
  stepId: string,
  kind: TextStyleKind,
  picked: Range | null,
  sizes: TextSizes = sizeSaid,
): StyleHere {
  const none = { style: null, mixed: false, differs: [], changed: null };
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step) return none;
  const runs = runsOf(step);
  const parts = lettersFor(step, kind, picked).flatMap((range) =>
    partsOf(runs, range),
  ) as (RunStyle & Range)[];
  const ids = new Set(parts.map((part) => part[LINK[kind]]));
  const [id] = ids;
  if (ids.size > 1) return { ...none, mixed: true };
  const style = stylesOf(photo, kind).find((each) => each.id === id);
  if (!style) return none;
  const own = stepLayers(step)?.[0]?.props ?? {};
  const wanted = styleOnText(style.style, sizes(step));
  const keys: readonly string[] =
    kind === 'character'
      ? CHARACTER_KEYS
      : [...PARAGRAPH_KEYS, ...CHARACTER_KEYS];
  let changed: number | null = null;
  const differs = keys.filter((key) => {
    const part = parts.find((each) => {
      const set = (each as Settings)[key];
      if (kind === 'paragraph' && ownedBy(photo, each).has(key)) return false;
      if (!(key in wanted)) return set !== undefined;
      const now = set ?? (key === 'scale' ? 100 : own[key]);
      return !asStyled(key, now, wanted[key]);
    });
    if (part) changed = Math.min(changed ?? part.start, part.start);
    return !!part;
  });
  return {
    style,
    mixed: false,
    differs: differs.map((key) => (key === 'scale' ? 'size' : key)),
    changed,
  };
}

/** What a style made from a whole text is of, besides what is set on its letters. */
const LOOK = [
  'font',
  'mix',
  'weight',
  'italic',
  'color',
  'letterSpacing',
  'uppercase',
  'smallCaps',
  'variations',
  'align',
] as const;

/**
 * The settings of letters of a text as a named style has them: how all of a
 * paragraph looks, as big as it is; or for letters picked, what sets them
 * apart from the text they are in. Of letters set in several ways, those at
 * `at`, or the first.
 */
export function textStyleFrom(
  photo: PhotoDocument,
  stepId: string,
  kind: TextStyleKind,
  picked: Range | null,
  sizes: TextSizes = sizeSaid,
  at: number | null = null,
): Settings {
  const step = photo.steps.find((each) => each.id === stepId);
  if (!step) return {};
  const [range] = lettersFor(step, kind, picked);
  const set = (
    at !== null
      ? styleAt(runsOf(step), at)
      : range
        ? partsOf(runsOf(step), range)[0]
        : {}
  ) as Settings;
  const keys: readonly string[] =
    kind === 'character'
      ? CHARACTER_KEYS
      : [...PARAGRAPH_KEYS, ...CHARACTER_KEYS];
  const settings: Settings = {};
  if (kind === 'paragraph' || !picked) {
    const own = stepLayers(step)?.[0]?.props ?? {};
    for (const key of LOOK) {
      if (keys.includes(key) && own[key] !== undefined && own[key] !== '') {
        settings[key] = own[key];
      }
    }
    settings.size = sizes(step);
  }
  for (const key of keys) {
    if (set[key] === undefined) continue;
    if (key === 'scale') {
      settings.size = (sizes(step) * Number(set.scale)) / 100;
    } else settings[key] = set[key];
  }
  return settings;
}
