import { fontMixText, parseFontMix } from './font-mix';
import { parseVariations, variationsText } from './font-variations';
import { LINE_BREAKS, type LineBreaks } from './line-breaks';
import { DEEPEST_LIST, LISTS, type ListStyle } from './lists';
import { DIRECTIONS, type Direction } from './scripts';
import { keptTabStops } from './tab-stops';
import { WIDE_MARKS, type WideMarks } from './wide-marks';

/*
 * Styles on parts of one text: Photoshop's and Illustrator's character
 * and paragraph settings on a range of letters. A run covers letters
 * [start, end) of the text, counted in characters (code points, as
 * `Array.from` counts them), and sets what differs there from the layer.
 * A paragraph takes its paragraph settings from its first letter, so they
 * travel with the text as it is edited. Pure.
 */

/** The character settings a run can set. */
export type CharacterStyle = {
  font?: string;
  /** Other fonts for its Latin, numbers, marks …, as `parseFontMix` reads them; '' none. */
  mix?: string;
  weight?: number;
  /** Its size, a share of the layer's text size (%). */
  scale?: number;
  color?: string;
  /** Room between letters, a share of its size (%). */
  letterSpacing?: number;
  /** Raised off the baseline, a share of its size (%); below zero lowers. */
  baselineShift?: number;
  /** Letters stretched across and up (%). */
  horizontalScale?: number;
  verticalScale?: number;
  uppercase?: boolean;
  smallCaps?: 'off' | 'small' | 'all-small';
  underline?: boolean;
  strikethrough?: boolean;
  /** In the font's own italics, or slanted (Photoshop's Faux Italic) when it has none. */
  italic?: boolean;
  /** Smaller and raised or lowered, as Photoshop's superscript and subscript. */
  script?: 'normal' | 'superscript' | 'subscript';
  /** Each letter turned about its middle, degrees counterclockwise (Illustrator's Character Rotation). */
  rotation?: number;
  /**
   * Moved along the line from where it is set, a share of its size (%);
   * the letters after it stay where they are (Illustrator's Touch Type).
   */
  nudge?: number;
  /** OpenType on these letters (Illustrator's OpenType panel), as the layer's own settings. */
  ligatures?: (typeof TEXT_LIGATURES)[number];
  figures?: (typeof TEXT_FIGURES)[number];
  alternates?: (typeof TEXT_ALTERNATES)[number];
  /**
   * Which of the font's alternate forms each of these letters takes
   * (Illustrator's Glyphs panel): 1 the first; 0 or past the last, as it is.
   */
  alternate?: number;
  /** A variable font's axes on these letters, as the layer's `variations`: `"wght" 650, "wdth" 80`. */
  variations?: string;
  /** Photoshop's and Illustrator's No Break: these words stay on one line, and none breaks with a hyphen. */
  noBreak?: boolean;
};

/** A text's ligatures: standard, none, or discretionary too. */
export const TEXT_LIGATURES = ['standard', 'off', 'discretionary'] as const;
/** How a text's digits are drawn. */
export const TEXT_FIGURES = [
  'default',
  'lining',
  'oldstyle',
  'tabular',
  'tabular-oldstyle',
] as const;
/** Which of a font's sets of other letter forms a text takes. */
export const TEXT_ALTERNATES = [
  'none',
  'salt',
  'swsh',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
] as const;
/** The most alternate forms of a letter a font is read for. */
export const MAX_ALTERNATE = 99;

/** How a paragraph's lines break: each line filled in turn, or all of them together for even lines. */
export const TEXT_COMPOSERS = ['single-line', 'every-line'] as const;

/** The paragraph settings a run can set, read from a paragraph's first letter. */
export type ParagraphStyle = {
  align?: TextAlign;
  /** Indents and spaces, shares of the layer's text size (%). */
  indentLeft?: number;
  indentRight?: number;
  indentFirst?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  /** Illustrator's tab stops, as `parseTabStops` reads them. */
  tabStops?: string;
  /** Adobe's Single-line or Every-line Composer. */
  composer?: (typeof TEXT_COMPOSERS)[number];
  /** Where Korean breaks: between words, or anywhere it may. */
  breaks?: LineBreaks;
  /** How much of their squares full-width marks keep. */
  wideMarks?: WideMarks;
  /** Room between Korean, Japanese or Chinese and Latin letters or digits side by side, % of the text size. */
  latinGap?: number;
  /** Which way it runs: by its first letters, or as told. */
  direction?: Direction;
  /** Justified, its Arabic is drawn longer where letters join (kashida) before its spaces are. */
  kashida?: boolean;
  /** Photoshop's Hyphenate, and its Hyphenation settings. */
  hyphenate?: boolean;
  hyphenMinWord?: number;
  hyphenAfterFirst?: number;
  hyphenBeforeLast?: number;
  /** The most lines in a row that end with a hyphen; 0 any. */
  hyphenLimit?: number;
  /** Unjustified lines break a word only with more room left than this, % of the text size. */
  hyphenZone?: number;
  hyphenCapitalized?: boolean;
  /** Photoshop's Roman Hanging Punctuation: quotes, commas, periods, hyphens, dashes, colons and semicolons hang past the margins. */
  hangPunctuation?: boolean;
  /**
   * Photoshop's Justification: the room between words (% of a space), the
   * room added between letters (% of a space) and the letters' width (%),
   * each the least, the wanted and the most a justified line takes.
   */
  wordSpacingMin?: number;
  wordSpacingDesired?: number;
  wordSpacingMax?: number;
  letterSpacingMin?: number;
  letterSpacingDesired?: number;
  letterSpacingMax?: number;
  glyphScalingMin?: number;
  glyphScalingDesired?: number;
  glyphScalingMax?: number;
} & ListStyle;

/** What a paragraph's spacing and hyphenation are when nothing sets them: Photoshop's. */
export const PARAGRAPH_DEFAULTS = {
  hyphenate: false,
  hyphenMinWord: 5,
  hyphenAfterFirst: 2,
  hyphenBeforeLast: 2,
  hyphenLimit: 2,
  hyphenZone: 0,
  hyphenCapitalized: true,
  hangPunctuation: false,
  latinGap: 0,
  kashida: true,
  wordSpacingMin: 80,
  wordSpacingDesired: 100,
  wordSpacingMax: 133,
  letterSpacingMin: 0,
  letterSpacingDesired: 0,
  letterSpacingMax: 0,
  glyphScalingMin: 100,
  glyphScalingDesired: 100,
  glyphScalingMax: 100,
} as const;

/** How lines line up: Photoshop's seven, and Auto (by where the text sits). */
export const TEXT_ALIGNS = [
  'auto',
  'left',
  'center',
  'right',
  'justify',
  'justify-center',
  'justify-right',
  'justify-all',
] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

/**
 * What a run follows, by id in the document's library: a character style,
 * a paragraph style (on a paragraph's first letter), a global swatch (its
 * color). Changing one there changes the letters that still match it.
 */
export type RunLinks = {
  characterStyle?: string;
  paragraphStyle?: string;
  swatch?: string;
};

export type RunStyle = CharacterStyle & ParagraphStyle & RunLinks;
export type TextRun = RunStyle & { start: number; end: number };

/** Photoshop's least type, in points. */
const LEAST_TYPE_PT = 0.01;
/** `pt` points as a share of Photoshop's least type (%). */
const onLeastType = (pt: number) => Math.round((pt / LEAST_TYPE_PT) * 100);

/**
 * The least and most of a paragraph's lengths, shares of the layer's text
 * size (%). Photoshop's ParagraphStyle takes indents and spaces from −1296
 * to 1296 pt, and its Hyphenation Zone from 0 to 8640 pt, whatever the
 * type size; as shares of Photoshop's least type they hold every one of
 * those on any type (RT-187; were ±1000% and 0–1000%, 120 pt on 12 pt).
 */
export const PARAGRAPH_RANGES = {
  indentLeft: [-onLeastType(1296), onLeastType(1296)],
  indentRight: [-onLeastType(1296), onLeastType(1296)],
  indentFirst: [-onLeastType(1296), onLeastType(1296)],
  spaceBefore: [-onLeastType(1296), onLeastType(1296)],
  spaceAfter: [-onLeastType(1296), onLeastType(1296)],
  hyphenZone: [0, onLeastType(8640)],
} as const satisfies Partial<
  Record<keyof ParagraphStyle, readonly [number, number]>
>;

/** The least and most room between Korean and Latin, % of the text size. */
export const LATIN_GAP = [-25, 100] as const;

const number = (min: number, max: number) => (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(max, Math.max(min, value)) * 100) / 100
    : undefined;
const id = (value: unknown) =>
  typeof value === 'string' && value.length > 0 && value.length <= 80
    ? value
    : undefined;
const boolean = (value: unknown) =>
  typeof value === 'boolean' ? value : undefined;
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (value: unknown) =>
    values.includes(value as T) ? (value as T) : undefined;

/** Each key a run can set, and how its value is kept. */
const KEYS: Record<keyof RunStyle, (value: unknown) => unknown> = {
  font: (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= 80
      ? value
      : undefined,
  mix: (value) =>
    typeof value === 'string' ? fontMixText(parseFontMix(value)) : undefined,
  weight: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.min(900, Math.max(100, value)) / 100) * 100
      : undefined,
  // A run's size, % of the layer's: any (RT-139; was 10–1000), as
  // Photoshop's 0.01–1296 pt letters on any size of text.
  scale: number(0.01, Number.POSITIVE_INFINITY),
  color: (value) =>
    typeof value === 'string' && value.length > 0 && value.length <= 40
      ? value
      : undefined,
  letterSpacing: number(-100, 1000),
  // Any shift and stretch (RT-139; were ±100% and 10–400%): Photoshop's
  // scales are 0–1000%, and a shift in points has no end against a size.
  baselineShift: number(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY),
  horizontalScale: number(0.01, Number.POSITIVE_INFINITY),
  verticalScale: number(0.01, Number.POSITIVE_INFINITY),
  uppercase: boolean,
  smallCaps: oneOf(['off', 'small', 'all-small'] as const),
  underline: boolean,
  strikethrough: boolean,
  italic: boolean,
  script: oneOf(['normal', 'superscript', 'subscript'] as const),
  rotation: number(-360, 360),
  nudge: number(-1000, 1000),
  ligatures: oneOf(TEXT_LIGATURES),
  figures: oneOf(TEXT_FIGURES),
  alternates: oneOf(TEXT_ALTERNATES),
  alternate: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.min(MAX_ALTERNATE, Math.max(0, value)))
      : undefined,
  variations: (value) => {
    const text = variationsText(parseVariations(value));
    return text || undefined;
  },
  noBreak: boolean,
  align: oneOf(TEXT_ALIGNS),
  indentLeft: number(...PARAGRAPH_RANGES.indentLeft),
  indentRight: number(...PARAGRAPH_RANGES.indentRight),
  indentFirst: number(...PARAGRAPH_RANGES.indentFirst),
  spaceBefore: number(...PARAGRAPH_RANGES.spaceBefore),
  spaceAfter: number(...PARAGRAPH_RANGES.spaceAfter),
  tabStops: keptTabStops,
  composer: oneOf(TEXT_COMPOSERS),
  hyphenate: boolean,
  hyphenMinWord: number(2, 25),
  hyphenAfterFirst: number(1, 15),
  hyphenBeforeLast: number(1, 15),
  hyphenLimit: number(0, 25),
  hyphenZone: number(...PARAGRAPH_RANGES.hyphenZone),
  hyphenCapitalized: boolean,
  hangPunctuation: boolean,
  breaks: oneOf(LINE_BREAKS),
  wideMarks: oneOf(WIDE_MARKS),
  latinGap: number(...LATIN_GAP),
  direction: oneOf(DIRECTIONS),
  kashida: boolean,
  list: oneOf(LISTS),
  listMark: (value) =>
    typeof value === 'string' && value.trim() && value.length <= 20
      ? value
      : undefined,
  listLevel: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.round(Math.min(DEEPEST_LIST, Math.max(0, value)))
      : undefined,
  listFrom: (value) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.round(value))
      : undefined,
  wordSpacingMin: number(0, 1000),
  wordSpacingDesired: number(0, 1000),
  wordSpacingMax: number(0, 1000),
  letterSpacingMin: number(-100, 500),
  letterSpacingDesired: number(-100, 500),
  letterSpacingMax: number(-100, 500),
  glyphScalingMin: number(50, 200),
  glyphScalingDesired: number(50, 200),
  glyphScalingMax: number(50, 200),
  characterStyle: id,
  paragraphStyle: id,
  swatch: id,
};

/** The paragraph settings that make a list. */
export const LIST_KEYS = ['list', 'listMark', 'listLevel', 'listFrom'] as const;

export const RUN_KEYS = Object.keys(KEYS) as (keyof RunStyle)[];
/** The keys that link a run to the library, drawing nothing themselves. */
export const LINK_KEYS: (keyof RunLinks)[] = [
  'characterStyle',
  'paragraphStyle',
  'swatch',
];
export const PARAGRAPH_KEYS: (keyof ParagraphStyle)[] = [
  'align',
  'indentLeft',
  'indentRight',
  'indentFirst',
  'spaceBefore',
  'spaceAfter',
  'tabStops',
  'composer',
  'breaks',
  'wideMarks',
  'direction',
  ...LIST_KEYS,
  ...(Object.keys(PARAGRAPH_DEFAULTS) as (keyof typeof PARAGRAPH_DEFAULTS)[]),
];

/** The keys of the letters' look, set on any range. */
export const CHARACTER_KEYS = RUN_KEYS.filter(
  (key) =>
    !(PARAGRAPH_KEYS as string[]).includes(key) &&
    !(LINK_KEYS as string[]).includes(key),
) as (keyof CharacterStyle)[];

/** The settings of `value` a run keeps: known keys, sound values. */
export function runStyle(value: unknown): RunStyle {
  const out: Record<string, unknown> = {};
  if (!value || typeof value !== 'object') return out;
  for (const key of RUN_KEYS) {
    const kept = KEYS[key]((value as Record<string, unknown>)[key]);
    if (kept !== undefined) out[key] = kept;
  }
  return out as RunStyle;
}

const same = (a: RunStyle, b: RunStyle) => {
  const keys = Object.keys(a) as (keyof RunStyle)[];
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => a[key] === b[key])
  );
};

/** Runs side by side that set the same, as one. */
function joined(runs: TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const run of runs) {
    const last = out[out.length - 1];
    const { start, end, ...style } = run;
    if (last && last.end === start) {
      const { start: _s, end: _e, ...before } = last;
      if (same(before, style)) {
        last.end = end;
        continue;
      }
    }
    out.push({ ...run });
  }
  return out;
}

/**
 * Runs as the prop keeps them: each laid over those before it where they
 * overlap, then cut where they meet, so none overlap; in order, those
 * setting nothing left out, those side by side setting the same joined.
 */
export function normalizeRuns(value: readonly unknown[]): TextRun[] {
  const given: TextRun[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { start, end } = item as Record<string, unknown>;
    if (typeof start !== 'number' || typeof end !== 'number') continue;
    const from = Math.max(0, Math.round(start));
    const to = Math.max(0, Math.round(end));
    if (!(to > from)) continue;
    given.push({ ...runStyle(item), start: from, end: to });
  }
  const cuts = [...new Set(given.flatMap((run) => [run.start, run.end]))].sort(
    (a, b) => a - b,
  );
  // Each piece between cuts takes the styles of the runs over it, in the
  // order given: each run laid on the pieces it covers (found by where it
  // starts), so runs that don't overlap cost a run each, however many.
  const at = new Map(cuts.map((cut, i) => [cut, i]));
  const styles: RunStyle[] = cuts.slice(1).map(() => ({}));
  for (const run of given) {
    const { start: _s, end: _e, ...own } = run;
    const last = at.get(run.end) ?? 0;
    for (let i = at.get(run.start) ?? 0; i < last; i++) {
      styles[i] = { ...styles[i], ...own };
    }
  }
  const out: TextRun[] = [];
  for (const [i, style] of styles.entries()) {
    if (Object.keys(style).length) {
      out.push({ ...style, start: cuts[i], end: cuts[i + 1] });
    }
  }
  return joined(out);
}

/**
 * `style` set on letters [from, to), over what runs set there: a key set
 * to null takes that key away. The rest of the runs stay as they are.
 */
export function styleRuns(
  runs: readonly TextRun[],
  from: number,
  to: number,
  style: { [K in keyof RunStyle]?: RunStyle[K] | null },
): TextRun[] {
  const start = Math.max(0, Math.round(from));
  const end = Math.max(start, Math.round(to));
  if (end === start) return normalizeRuns(runs);
  const kept = runStyle(style);
  const removed = RUN_KEYS.filter((key) => style[key] === null);
  const cuts = [
    ...new Set([start, end, ...runs.flatMap((run) => [run.start, run.end])]),
  ].sort((a, b) => a - b);
  const out: TextRun[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i];
    const b = cuts[i + 1];
    const over = runs.find((run) => run.start <= a && run.end >= b);
    const own: Record<string, unknown> = {};
    if (over) {
      const { start: _s, end: _e, ...rest } = over;
      Object.assign(own, rest);
    }
    if (a >= start && b <= end) {
      for (const key of removed) delete own[key];
      Object.assign(own, kept);
    }
    if (Object.keys(own).length) out.push({ ...own, start: a, end: b });
  }
  return normalizeRuns(out);
}

/**
 * The runs after letters [from, to) are replaced by `length` new ones:
 * those after move along, those across lose what was cut, and the new
 * letters take the style of the first letter they replace, or of the
 * letter before them (after, at the start) when they replace none, as
 * typing does.
 */
export function spliceRuns(
  runs: readonly TextRun[],
  from: number,
  to: number,
  length: number,
): TextRun[] {
  const start = Math.max(0, Math.round(from));
  const end = Math.max(start, Math.round(to));
  const added = Math.max(0, Math.round(length));
  const shift = added - (end - start);
  // The letter whose style new letters take: the first replaced, else the one before.
  const from_ = end > start ? start : start > 0 ? start - 1 : end;
  const source = runs.find((run) => run.start <= from_ && run.end > from_);
  const out: TextRun[] = [];
  for (const run of runs) {
    // Its letters before the cut, and after it moved along.
    const before = { start: run.start, end: Math.min(run.end, start) };
    const after = { start: Math.max(run.start, end), end: run.end };
    const { start: _s, end: _e, ...style } = run;
    if (before.end > before.start) out.push({ ...style, ...before });
    if (after.end > after.start) {
      out.push({
        ...style,
        start: after.start + shift,
        end: after.end + shift,
      });
    }
  }
  if (source && added) {
    const { start: _s, end: _e, ...style } = source;
    out.push({ ...style, start, end: start + added });
  }
  return normalizeRuns(out);
}

/** What the runs set at letter `index`. */
export function styleAt(runs: readonly TextRun[], index: number): RunStyle {
  const run = runs.find((each) => each.start <= index && each.end > index);
  if (!run) return {};
  const { start: _s, end: _e, ...style } = run;
  return style;
}
