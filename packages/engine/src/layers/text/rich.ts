import { composeParagraph } from '../../core/brush/compose';
import { spelledRuns } from '../../core/text/font-mix';
import {
  type Hyphenator,
  type HyphenRules,
  hyphenPoints,
} from '../../core/text/hyphenate';
import {
  BREAKING_SPACES,
  breakPlaces,
  cutAt,
  isEastAsian,
  isHangul,
  LINE_SEPARATOR,
  type LineBreaks,
  meetsLatin,
  SOFT_HYPHEN,
} from '../../core/text/line-breaks';
import { type ListStyle, listMarks } from '../../core/text/lists';
import {
  clustersOf,
  type Direction,
  isComplex,
  isCursive,
  JOINER,
  joinBetween,
  KASHIDA_LETTER,
  kashidaPlace,
  levelsOf,
  readsFromRight,
  visualOrder,
  withKashida,
} from '../../core/text/scripts';
import {
  parseTabStops,
  TAB_INTERVAL,
  type TabStop,
  tabPlace,
} from '../../core/text/tab-stops';
import {
  LINK_KEYS,
  PARAGRAPH_DEFAULTS,
  PARAGRAPH_KEYS,
  type ParagraphStyle,
  RUN_KEYS,
  type RunStyle,
  styleAt,
  type TextAlign,
  type TextRun,
} from '../../core/text/text-runs';
import { blankOf, closesUp, type WideMarks } from '../../core/text/wide-marks';
import { drawsItalics, slanted } from './fonts';
import { heldHyphenator, hyphenates } from './hyphenation';
import {
  breaksOf,
  flowMeasures,
  isOnPath,
  isVertical,
  lineHeightOf,
  type Measures,
} from './layout';

/*
 * Text with styled ranges (character settings: font, size, color, caps,
 * underline …) and paragraph settings (align and justify, indents, space
 * before and after), set as Photoshop sets type: words broken onto lines
 * at spaces, each line as tall as its largest letters, letters of
 * different sizes on one baseline. Both threads lay text out with it, so
 * the drawing, the box and the outlines agree. Text with neither is set
 * as plain lines (plan.ts), as before.
 */

type Props = Record<string, unknown>;

/** A linear map, as canvas a b c d. */
export type Linear = [number, number, number, number];

/** How far italic slants letters in a font without italics (Faux Italic): about 12°. */
const SLANT = 0.21;
/** Photoshop's superscript and subscript: 58.3% the size, a third of it up or down. */
const SCRIPT_SIZE = 0.583;
const SCRIPT_RISE = 0.333;

/** One style of letters in the text, as the layer's values with its run's. */
export type RichStyle = {
  /** The layer's values with the run's character settings: what sets the font. */
  props: Props;
  /** Its size, per pixel of the layer's text size. */
  scale: number;
  /** How far its baseline is raised, per pixel of the layer's text size. */
  rise: number;
  color: string;
  /** Its letters' own space: stretched across and up, slanted. */
  linear: Linear;
  /** How much wider (or, in vertical type, taller) its letters run. */
  stretch: number;
  underline: boolean;
  strikethrough: boolean;
  /** Each letter turned about its middle, radians counterclockwise; 0 when not. */
  turn: number;
  /** How far its letters are moved along the line, per pixel of the layer's text size; the rest stay. */
  nudge: number;
  /** No Break: its words stay on one line. */
  noBreak: boolean;
  /** A font mixed in: the style its letters would have without it, which its lines are spaced by. */
  beside?: number;
};

/** Letters of one style. */
export type RichSpan = {
  text: string;
  style: number;
  /** One full-width mark by itself, which half of its square is blank. */
  blank?: 'before' | 'after';
  /** That half is closed up. */
  shut?: boolean;
  /** Room after its last letter, in pixels; left out where a line ends. */
  after?: number;
  /** How deep it is embedded (UAX #9): odd runs from the right. Left out where all runs from the left. */
  level?: number;
  /** Its first letter is written joined to what is before it, its last to what is after, in another piece. */
  joined?: 'before' | 'after' | 'both';
};

/** What a piece is drawn and measured as: joined letters cut from each other keep the shapes they have together. */
export const shownText = ({
  text,
  joined,
}: Pick<RichSpan, 'text' | 'joined'>): string =>
  joined
    ? `${joined === 'after' ? '' : JOINER}${text}${joined === 'before' ? '' : JOINER}`
    : text;

/** Whether a piece runs from the right. */
export const fromRight = ({ level }: Pick<RichSpan, 'level'>) =>
  level !== undefined && level % 2 === 1;

/**
 * A piece's letters (its clusters) one by one: each as it is drawn by
 * itself, how many letters of the text it is, and from where to where it
 * reaches along the piece, from where the piece is first read.
 */
export function unitsOf(
  piece: Pick<RichSpan, 'text' | 'joined'>,
  widthOf: (text: string) => number,
): { text: string; letters: number; from: number; to: number }[] {
  const units = clustersOf(piece.text);
  let prefix = '';
  let from = 0;
  return units.map((text, i) => {
    prefix += text;
    const before = i
      ? joinBetween(units[i - 1], text)
      : piece.joined === 'before' || piece.joined === 'both';
    const after =
      i + 1 < units.length
        ? joinBetween(text, units[i + 1])
        : piece.joined === 'after' || piece.joined === 'both';
    const joined =
      (before || after) &&
      (before && after ? 'both' : before ? 'before' : 'after');
    const to = widthOf(after ? prefix + JOINER : prefix);
    const unit = {
      text: joined ? shownText({ text, joined }) : text,
      letters: Array.from(text).length,
      from,
      to,
    };
    from = to;
    return unit;
  });
}

/** A paragraph's settings, its indents and spaces in pixels per pixel of text size. */
export type RichParagraphStyle = {
  align: TextAlign;
  indentLeft: number;
  indentRight: number;
  indentFirst: number;
  spaceBefore: number;
  spaceAfter: number;
  /** Its tab stops, their places per pixel of text size. */
  tabs: TabStop[];
  /** Its lines broken all together for even lines (Every-line Composer), or each in turn. */
  everyLine: boolean;
  /** Punctuation at a wrapped line's edges hangs past its margins (Roman Hanging Punctuation). */
  hang: boolean;
  /** Words break with a hyphen, by these rules (and the layer's language). */
  hyphenate: boolean;
  hyphenRules: HyphenRules;
  /** The most lines in a row ending in a hyphen; 0 any. */
  hyphenLimit: number;
  /** Unjustified: a word breaks only with more room than this left, per pixel of text size. */
  hyphenZone: number;
  /** Room between words, shares of a space: the least, wanted and most. */
  word: Spacing;
  /** Room added after each letter, shares of a space. */
  letter: Spacing;
  /** The letters' width, shares of their own. */
  glyph: Spacing;
  /** Where its Korean, Japanese and Chinese lines break besides spaces. */
  breaks: LineBreaks;
  /** How much of their squares its full-width marks keep. */
  marks: WideMarks;
  /** Room between Korean and Latin side by side, per pixel of text size. */
  latinGap: number;
  /** Which way it runs: told, or by its letters. */
  direction: Direction;
  /** Justified, its joined letters are drawn longer before its spaces are. */
  kashida: boolean;
  /** What stands before it in its list: a bullet, its number. */
  mark?: string;
};

/** A justified line's least, wanted and most of a spacing. */
export type Spacing = [min: number, desired: number, max: number];

export type RichParagraph = { spans: RichSpan[]; settings: RichParagraphStyle };

export type RichText = { styles: RichStyle[]; paragraphs: RichParagraph[] };

/**
 * What a line asks room for: its paragraph's biggest letters, the space above
 * it, and how long it wants to be, when one that long is near.
 */
export type LineRoom = { size: number; gap: number; wants?: number };

const runsOf = (props: Props): TextRun[] =>
  Array.isArray(props.runs) ? (props.runs as TextRun[]) : [];

/**
 * Whether text is set by this layout: ranges styled, lines justified, or
 * letters slanted (italic in a font without italics). Tiled text never is.
 */
export const isRich = (props: Props) =>
  props.repeat !== true &&
  (runsOf(props).length > 0 ||
    String(props.align).startsWith('justify') ||
    !!props.mix ||
    slanted(props) ||
    hyphenates(props) ||
    props.composer === 'every-line' ||
    props.hangPunctuation === true ||
    Number(props.latinGap ?? 0) !== 0 ||
    (props.wideMarks !== undefined && props.wideMarks !== 'full') ||
    spacedApart(props) ||
    props.direction === 'rtl' ||
    /[\t\u00ad\u2028]/.test(String(props.text ?? '')) ||
    readsFromRight(String(props.text ?? '')));

/** The spacing keys, which set nothing unless a value is not Photoshop's. */
const SPACINGS = [
  'wordSpacingDesired',
  'letterSpacingDesired',
  'glyphScalingDesired',
] as const;

/** Whether words or letters are set other than as they are measured. */
const spacedApart = (props: Props) =>
  SPACINGS.some(
    (key) => props[key] !== undefined && props[key] !== PARAGRAPH_DEFAULTS[key],
  );

/** Keys that set no letter's look: paragraph settings and links to the library. */
const PARAGRAPH = new Set<string>([...PARAGRAPH_KEYS, ...LINK_KEYS]);

/** A run's character settings, laid over the layer's values. */
function styleOf(props: Props, run: RunStyle): RichStyle {
  const own: Props = {};
  for (const key of RUN_KEYS) {
    if (!PARAGRAPH.has(key) && run[key] !== undefined) own[key] = run[key];
  }
  const merged = { ...props, ...own };
  let scale = (run.scale ?? 100) / 100;
  let rise = 0;
  if (run.script === 'superscript' || run.script === 'subscript') {
    rise = (run.script === 'superscript' ? 1 : -1) * SCRIPT_RISE * scale;
    scale *= SCRIPT_SIZE;
  }
  // The layer's own baseline shift only moves text on a path, as before.
  const shift =
    run.baselineShift ??
    (isOnPath(props) ? Number(props.baselineShift ?? 0) : 0);
  rise += (scale * shift) / 100;
  const across = (run.horizontalScale ?? 100) / 100;
  const up = (run.verticalScale ?? 100) / 100;
  return {
    props: merged,
    scale,
    rise,
    color: String(merged.color ?? '#ffffff'),
    linear: [across, 0, slanted(merged) ? -SLANT * up : 0, up],
    stretch: isVertical(props) ? up : across,
    underline: run.underline === true,
    strikethrough: run.strikethrough === true,
    turn: ((run.rotation ?? 0) * Math.PI) / 180,
    nudge: (scale * (run.nudge ?? 0)) / 100,
    noBreak: run.noBreak === true,
  };
}

const percent = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value / 100 : 0;

/** A paragraph's settings from the run at its first letter, over the layer's align. */
function paragraphOf(props: Props, run: ParagraphStyle): RichParagraphStyle {
  /** The run's, else the layer's, else Photoshop's. */
  const value = <K extends keyof typeof PARAGRAPH_DEFAULTS>(key: K) => {
    const found = run[key] ?? props[key];
    return (
      typeof found === typeof PARAGRAPH_DEFAULTS[key]
        ? found
        : PARAGRAPH_DEFAULTS[key]
    ) as (typeof PARAGRAPH_DEFAULTS)[K] extends boolean ? boolean : number;
  };
  const range = (
    min: keyof typeof PARAGRAPH_DEFAULTS,
    desired: keyof typeof PARAGRAPH_DEFAULTS,
    max: keyof typeof PARAGRAPH_DEFAULTS,
  ): Spacing => {
    const wanted = Number(value(desired)) / 100;
    // The least is never more than the wanted, the most never less.
    return [
      Math.min(wanted, Number(value(min)) / 100),
      wanted,
      Math.max(wanted, Number(value(max)) / 100),
    ];
  };
  return {
    align: run.align ?? ((props.align as TextAlign) || 'auto'),
    indentLeft: percent(run.indentLeft),
    indentRight: percent(run.indentRight),
    indentFirst: percent(run.indentFirst),
    spaceBefore: percent(run.spaceBefore),
    spaceAfter: percent(run.spaceAfter),
    tabs: parseTabStops(run.tabStops ?? props.tabStops).map((stop) => ({
      ...stop,
      at: stop.at / 100,
    })),
    everyLine: (run.composer ?? props.composer) === 'every-line',
    hang: value('hangPunctuation') === true,
    hyphenate: value('hyphenate') === true,
    hyphenRules: {
      minWord: Number(value('hyphenMinWord')),
      afterFirst: Number(value('hyphenAfterFirst')),
      beforeLast: Number(value('hyphenBeforeLast')),
      capitalized: value('hyphenCapitalized') === true,
    },
    hyphenLimit: Number(value('hyphenLimit')),
    hyphenZone: Number(value('hyphenZone')) / 100,
    word: range('wordSpacingMin', 'wordSpacingDesired', 'wordSpacingMax'),
    letter: range(
      'letterSpacingMin',
      'letterSpacingDesired',
      'letterSpacingMax',
    ),
    glyph: range('glyphScalingMin', 'glyphScalingDesired', 'glyphScalingMax'),
    breaks: breaksOf({ breaks: run.breaks ?? props.breaks }),
    marks: (run.wideMarks ?? (props.wideMarks as WideMarks)) || 'full',
    latinGap: Number(value('latinGap')) / 100,
    direction: run.direction ?? ((props.direction as Direction) || 'auto'),
    kashida: value('kashida') === true,
  };
}

/** What the values of a text come to, asked for by each part of laying it out. */
const riches = new WeakMap<Props, { rich: RichText | null }>();

/**
 * A text layer's letters by style and paragraph; null when it has nothing
 * but whitespace. Each style is listed once, however many runs set it.
 * Read only: the same for the same values.
 */
export function richText(props: Props): RichText | null {
  let found = riches.get(props);
  if (!found) {
    found = { rich: readRich(props) };
    riches.set(props, found);
  }
  return found.rich;
}

/** How far in each level of a list is, and from its mark to its letters, per its letters' size. */
const LIST_STEP = 1.5;
const MARK_GAP = 0.5;

/** Which letters of a text go on a cluster that started before them; null for writing without any. */
function withinClusters(chars: readonly string[]): Set<number> | null {
  const text = chars.join('');
  if (!isComplex(text)) return null;
  const within = new Set<number>();
  let at = 0;
  for (const cluster of clustersOf(text)) {
    const end = at + Array.from(cluster).length;
    while (++at < end) within.add(at);
  }
  return within;
}

function readRich(props: Props): RichText | null {
  const chars = Array.from(String(props.text ?? ''));
  if (!chars.join('').trim()) return null;
  // Fonts mixed are runs of the fonts from here on.
  const runs = spelledRuns(
    chars.join(''),
    props,
    runsOf(props),
    isOnPath(props) ? Number(props.baselineShift ?? 0) : 0,
  );
  const styles: RichStyle[] = [];
  const known = new Map<string, number>();
  const indexOf = ({ beside, ...run }: RunStyle & { beside?: RunStyle }) => {
    const character = Object.fromEntries(
      Object.entries(run).filter(([key]) => !PARAGRAPH.has(key)),
    );
    const plain = beside && indexOf(beside);
    const key = JSON.stringify([character, plain]);
    let index = known.get(key);
    if (index === undefined) {
      index = styles.length;
      styles.push({
        ...styleOf(props, character),
        ...(plain === undefined ? {} : { beside: plain }),
      });
      known.set(key, index);
    }
    return index;
  };
  // The layer's own style is the first, so plain letters share it.
  indexOf({});
  const paragraphs: RichParagraph[] = [];
  const listed: ListStyle[] = [];
  let start = 0;
  let spans: RichSpan[] = [];
  const close = (at: number) => {
    const last = start === chars.length && start > 0;
    const before = last ? styleAt(runs, start - 1) : {};
    // The next of a list, with no letter yet to say so, is as the one before.
    const own =
      last && before.list && before.list !== 'none'
        ? before
        : styleAt(runs, start);
    listed.push(own);
    paragraphs.push({ spans, settings: paragraphOf(props, own) });
    spans = [];
    start = at + 1;
  };
  // From one run's edge to the next, every letter is of one style.
  const edges = new Set(runs.flatMap((run) => [run.start, run.end]));
  let style = indexOf(styleAt(runs, 0));
  const within = withinClusters(chars);
  let turns = false;
  chars.forEach((char, at) => {
    turns ||= edges.has(at);
    // A cluster is drawn as one: in the style it starts in.
    if (turns && !within?.has(at)) {
      turns = false;
      style = indexOf(styleAt(runs, at));
    }
    if (char === '\n') {
      close(at);
      return;
    }
    const upper = styles[style].props.uppercase === true;
    const text = upper ? char.toUpperCase() : char;
    const last = spans[spans.length - 1];
    if (last?.style === style) last.text += text;
    else spans.push({ text, style });
  });
  close(chars.length);
  listMarks(listed).forEach((mark, i) => {
    if (mark === null) return;
    const { settings, spans: own } = paragraphs[i];
    const scale = styles[own[0]?.style ?? 0].scale;
    settings.mark = mark;
    settings.indentLeft += LIST_STEP * scale * ((listed[i].listLevel ?? 0) + 1);
  });
  return { styles, paragraphs };
}

/** Measures along the way text runs, at a style's size, its letters stretched. */
export type StyleMeasures = (style: number) => Measures;

/**
 * Measures for each style at text size `px`: `styled` sets the font of a
 * style's values (the layer's when there is none), along the flow (down a
 * column in vertical type), stretched as the style asks.
 */
export function styleMeasures(
  rich: RichText,
  props: Props,
  px: number,
  measure: (px: number) => Measures,
  styled?: (props: Props) => (px: number) => Measures,
): StyleMeasures {
  const made = new Map<number, Measures>();
  return (index) => {
    let found = made.get(index);
    if (!found) {
      const style = rich.styles[index];
      const size = px * style.scale;
      const at = (styled?.(style.props) ?? measure)(size);
      const along = flowMeasures(
        at,
        { ...props, ...style.props } as never,
        size,
      );
      // The same words are asked for again and again as lines are filled.
      const known = new Map<string, number>();
      found = {
        measureText(text) {
          let width = known.get(text);
          if (width === undefined) {
            width = along.measureText(text).width * style.stretch;
            known.set(text, width);
          }
          return { width };
        },
      };
      made.set(index, found);
    }
    return found;
  };
}

/** Some letters of one style on a line, from `at` along it. */
export type RichPiece = RichSpan & {
  at: number;
  width: number;
  /** Room added after each of its letters, in pixels; none when 0. */
  tracking?: number;
  /** How wide its letters are drawn, per their own width; as they are when 1. */
  squeeze?: number;
  /** The hyphen a word broke with, or a list's mark: no letter of the text. */
  hyphen?: boolean;
  /** A list's mark: where along the line the letters after it start. */
  starts?: number;
  /** A tab: its width the room to where it takes the letters after it. */
  tab?: boolean;
  /** What fills a tab's room, repeated. */
  leader?: string;
  /** Drawn so far before its place: the blank first half of a mark closed up. */
  pull?: number;
};

export type RichLine = {
  pieces: RichPiece[];
  /** Where its first letter sits along the block, from the block's start. */
  start: number;
  /** Its letters' length along it. */
  width: number;
  /** Its baseline below the block's top (vertical type: its column's middle in from the right). */
  across: number;
  /** Its largest letters' size, in pixels. */
  size: number;
  /** Its baseline below its own top (horizontal type). */
  rise: number;
  /** It starts a paragraph. */
  first: boolean;
};

export type RichLayout = {
  lines: RichLine[];
  /** Along the lines: from the first letter of any line to the last of any. */
  width: number;
  /** Across the lines, top to bottom (vertical type: right to left). */
  height: number;
  /** How far along the first letter of any line is from where lines start (wrapped: the box's inside). */
  offset: number;
  /** A word wider than its line had to break. */
  broken: boolean;
};

type Span = RichSpan & { hyphen?: boolean; tab?: boolean };
type Token = {
  pieces: Span[];
  space: boolean;
  tab?: boolean;
  /** A new line in the same paragraph. */
  newLine?: boolean;
  /** Holds No Break letters: never broken with a hyphen. */
  kept?: boolean;
  /** How long it runs as tight as its paragraph can be, once asked. */
  length?: number;
  /** The next goes on from it with no space: a line may break between them. */
  free?: boolean;
};

/** Tabs, new lines and spaces a line may break at, each apart from the words. */
const PARTS = /(\t|\u2028|[^\S\t\u2028\u00a0\u2007\u202f\ufeff]+)/;

/**
 * A paragraph's words and the spaces between, each in its styles; each tab
 * a token of its own. Spaces in a style that `keeps` its words together
 * (No Break) join the words round them into one.
 */
function tokensOf(
  spans: RichSpan[],
  keeps: (style: number) => boolean = () => false,
): Token[] {
  const tokens: Token[] = [];
  for (const { after, ...span } of spans) {
    const parts = span.text.split(PARTS).filter(Boolean);
    for (const [i, part] of parts.entries()) {
      // The room after it is its last letter's.
      const room = after && i === parts.length - 1 ? { after } : {};
      if (part === '\t') {
        tokens.push({
          pieces: [{ text: part, style: span.style, tab: true }],
          space: true,
          tab: true,
        });
        continue;
      }
      if (part === LINE_SEPARATOR) {
        tokens.push({ pieces: [], space: true, newLine: true });
        continue;
      }
      const kept = keeps(span.style);
      const space = BREAKING_SPACES.test(part[0]) && !kept;
      const last = tokens[tokens.length - 1];
      if (last && !last.tab && !last.newLine && last.space === space) {
        const tail = last.pieces[last.pieces.length - 1];
        const piece = { ...span, ...room, text: part };
        if (joins(tail, piece)) join(tail, piece);
        else last.pieces.push(piece);
        if (kept) last.kept = true;
      } else
        tokens.push({
          pieces: [{ ...span, ...room, text: part }],
          space,
          ...(kept ? { kept } : {}),
        });
    }
  }
  return tokens;
}

/** Whether letters side by side are set as one piece: of one style, running one way, no mark by itself between, no room. */
const joins = (a: RichSpan, b: RichSpan) =>
  a.style === b.style &&
  a.level === b.level &&
  !a.blank &&
  !b.blank &&
  !a.after;
function join(a: RichSpan, b: RichSpan) {
  a.text += b.text;
  if (b.after) a.after = b.after;
}

/** A paragraph's letters told apart where they run another way, `levels` a letter's. */
function leveled(spans: RichSpan[], levels: readonly number[]): RichSpan[] {
  let at = 0;
  return spans.flatMap((span) => {
    const out: RichSpan[] = [];
    for (const letter of span.text) {
      const level = levels[at++];
      const last = out[out.length - 1];
      if (last?.level === level) last.text += letter;
      else out.push({ ...span, text: letter, level });
    }
    return out;
  });
}

/** Which pieces side by side are written joined, told to each. */
function joinUp(pieces: Span[]) {
  pieces.forEach((piece, i) => {
    const [before, after] = [pieces[i - 1], pieces[i + 1]];
    const back =
      !!before && !before.hyphen && joinBetween(before.text, piece.text);
    const on = !!after && !after.hyphen && joinBetween(piece.text, after.text);
    if (back || on)
      piece.joined = back && on ? 'both' : on ? 'after' : 'before';
    else delete piece.joined;
  });
}

/** How many of a piece's letters room may be added after: none of joined writing. */
const lettersIn = ({ text }: RichSpan) =>
  isCursive(text) ? 0 : clustersOf(text).length;

/**
 * A paragraph's letters with its full-width marks each by itself, those
 * that meet closed up, and room where Korean and Latin do (`gapOf`, by the
 * style of the Korean).
 */
function marked(
  spans: RichSpan[],
  marks: WideMarks,
  gapOf: ((style: number) => number) | null,
): RichSpan[] {
  const letters = spans.flatMap((span) =>
    Array.from(
      span.text,
      (text): RichSpan => ({
        text,
        style: span.style,
        ...(span.level === undefined ? {} : { level: span.level }),
      }),
    ),
  );
  letters.forEach((letter, i) => {
    const [before, after] = [letters[i - 1]?.text, letters[i + 1]?.text];
    const blank = marks === 'full' ? null : blankOf(letter.text);
    if (blank) {
      letter.blank = blank;
      if (closesUp(letter.text, { before, after }, marks)) letter.shut = true;
    }
    if (gapOf && after && meetsLatin(letter.text, after)) {
      const korean = isEastAsian(letter.text) ? letter : letters[i + 1];
      letter.after = gapOf(korean.style);
    }
  });
  return merge(letters);
}

/** A word in the parts a line may break between, each free of the next. */
function parted(word: Token, breaks: LineBreaks, hangul: boolean): Token[] {
  const letters = word.pieces.flatMap((piece) => Array.from(piece.text));
  const places = breakPlaces(letters, breaks, hangul);
  if (!places.length || word.kept) return [word];
  const parts: Token[] = [];
  let at = 0;
  let next = 0;
  let pieces: Span[] = [];
  for (const piece of word.pieces) {
    let left = piece;
    let count = Array.from(left.text).length;
    while (next < places.length && places[next] < at + count) {
      const [head, rest] = splitAt([left], places[next] - at);
      parts.push({ pieces: [...pieces, ...head], space: false, free: true });
      pieces = [];
      count -= places[next] - at;
      at = places[next];
      next += 1;
      left = rest[0];
    }
    pieces.push(left);
    at += count;
    if (next < places.length && places[next] === at) {
      parts.push({ pieces, space: false, free: true });
      pieces = [];
      next += 1;
    }
  }
  parts.push({ pieces, space: false });
  return parts;
}

/** Where a word says itself it may break with a hyphen: after so many of its letters. */
const softPoints = (text: string): number[] =>
  text.includes(SOFT_HYPHEN)
    ? Array.from(text).flatMap((letter, i, all) =>
        letter === SOFT_HYPHEN && i + 1 < all.length ? [i + 1] : [],
      )
    : [];

/** The hyphen a word broke with after `head`. */
function hyphenAfter(head: readonly Span[]): Span {
  const { style, level } = head[head.length - 1];
  return {
    text: '-',
    style,
    hyphen: true,
    ...(level === undefined ? {} : { level }),
  };
}

/** What of a word too wide for `room` fits in it, a letter at least, and the rest. */
function breakWord(
  word: RichSpan[],
  room: number,
  widthOf: (pieces: RichSpan[]) => number,
): [RichSpan[], RichSpan[]] {
  const letters = word.flatMap((piece) => {
    const { after, ...plain } = piece;
    const own = clustersOf(piece.text).map(
      (text): RichSpan => ({ ...plain, text }),
    );
    if (after) own[own.length - 1].after = after;
    return own;
  });
  let count = 1;
  while (
    count < letters.length &&
    widthOf(letters.slice(0, count + 1)) <= room
  ) {
    count += 1;
  }
  count = cutAt(
    letters.map(({ text }) => text),
    count,
  );
  return [merge(letters.slice(0, count)), merge(letters.slice(count))];
}

/** Letters side by side of one style as one piece. */
function merge(pieces: RichSpan[]): RichSpan[] {
  const out: RichSpan[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last && joins(last, piece)) join(last, piece);
    else out.push({ ...piece });
  }
  return out;
}

/** The style a line is spaced by for letters of a style: a font mixed in opens no line. */
const spacedBy = (rich: RichText, style: number) =>
  rich.styles[style]?.beside ?? style;

/**
 * The text at size `px` broken into lines and placed: at `wrap` pixels
 * along (each line less its paragraph's indents; a function gives each
 * line, by its number, its own length, told how big its paragraph's
 * letters are and the space before it when it starts one), or a line a
 * paragraph when null. `auto` is how Auto aligns. `baseline` is how far
 * below a line's top a style's baseline sits at a size (horizontal type).
 * `hyphenator` breaks words, when paragraphs hyphenate (the layer's
 * language, once its patterns are loaded here).
 */
export function layoutRich(
  rich: RichText,
  props: Props,
  px: number,
  measures: StyleMeasures,
  wrapped: number | null | ((line: number, at: LineRoom) => number),
  auto: 'left' | 'center' | 'right',
  baseline: (style: number, size: number) => number,
  hyphenator: Hyphenator | null = heldHyphenator(props.hyphenLanguage),
): RichLayout {
  const vertical = isVertical(props);
  const wrap = typeof wrapped === 'function' ? 0 : wrapped;
  const wrapAt = (line: number, at: LineRoom) =>
    typeof wrapped === 'function' ? wrapped(line, at) : wrap;
  // Each paragraph's biggest letters, as its lines' room is asked for.
  const sizes = rich.paragraphs.map(
    ({ spans }) =>
      px *
      Math.max(
        ...(spans.length ? spans : [{ style: 0 }]).map(
          (span) => rich.styles[spacedBy(rich, span.style)]?.scale ?? 1,
        ),
      ),
  );
  const gapBefore = (paragraph: number) =>
    paragraph > 0
      ? px *
        (rich.paragraphs[paragraph - 1].settings.spaceAfter +
          rich.paragraphs[paragraph].settings.spaceBefore)
      : 0;
  const leading = lineHeightOf(props as never);
  const measured = (piece: RichSpan) =>
    measures(piece.style).measureText(shownText(piece)).width +
    (piece.after ?? 0) -
    (piece.shut ? halfOf(piece) : 0);
  /** The blank half of a mark set in a square of its own; none of one as narrow as its ink. */
  const halfOf = (piece: RichSpan) => {
    const { scale, stretch } = rich.styles[piece.style];
    const square = px * scale * stretch;
    const width = measures(piece.style).measureText(piece.text).width;
    return width > square * 0.9 ? square / 2 : 0;
  };
  /** How much shorter pieces run as all of a line: blanks at its edges closed up, no room after its last. */
  const edgesOf = (first: RichSpan | undefined, last: RichSpan | undefined) =>
    (first?.blank === 'before' && !first.shut ? halfOf(first) : 0) +
    (last?.blank === 'after' && !last.shut ? halfOf(last) : 0) +
    (last?.after ?? 0);
  const spaceOf = (style: number) => measures(style).measureText(' ').width;
  /** Spacing at a line: shares of a space between words and after letters, the letters' width. */
  type Spaced = { word: number; letter: number; glyph: number };
  const isBlank = (piece: RichSpan) => /^\s+$/.test(piece.text);
  /** How long pieces run, spaced so. Vertical letters are never spaced or scaled. */
  const lengthOf = (pieces: Span[], at: Spaced) =>
    pieces.reduce(
      (sum, piece) =>
        sum +
        (piece.tab
          ? 0
          : isBlank(piece)
            ? measured(piece) * at.word
            : vertical
              ? measured(piece)
              : measured(piece) * at.glyph +
                (at.letter
                  ? lettersIn(piece) * at.letter * spaceOf(piece.style)
                  : 0)),
      0,
    );
  /**
   * How long pieces run from `start` (along from where lines start, the
   * left indent's edge), spaced so, each tab taking the letters after it
   * to its stop; each tab's room and leader.
   */
  const tabbed = (
    pieces: Span[],
    at: Spaced,
    start: number,
    tabs: TabStop[],
  ) => {
    const segments: Span[][] = [[]];
    for (const piece of pieces) {
      if (piece.tab) segments.push([]);
      else segments[segments.length - 1].push(piece);
    }
    const stops = tabs.map((stop) => ({ ...stop, at: stop.at * px }));
    let x = lengthOf(segments[0], at);
    const rooms: { width: number; leader?: string }[] = [];
    for (const segment of segments.slice(1)) {
      const width = lengthOf(segment, at);
      /** How long the letters run up to the first `on`: all of them when it is not there. */
      const before = (on: string) => {
        let sum = 0;
        for (const piece of segment) {
          const index = piece.text.indexOf(on);
          if (index >= 0) {
            return (
              sum +
              lengthOf([{ ...piece, text: piece.text.slice(0, index) }], at)
            );
          }
          sum += lengthOf([piece], at);
        }
        return width;
      };
      const place = tabPlace(
        stops,
        start + x,
        TAB_INTERVAL * px,
        width,
        before,
      );
      rooms.push({
        width: place.at - start - x,
        ...(place.leader ? { leader: place.leader } : {}),
      });
      x = place.at - start + width;
    }
    return { length: x, rooms };
  };
  const justifies = (paragraph: RichParagraphStyle) =>
    paragraph.align.startsWith('justify');
  /** As tight as a line of the paragraph can be: justified lines close up to their least. */
  const tightest = (paragraph: RichParagraphStyle): Spaced =>
    justifies(paragraph)
      ? {
          word: paragraph.word[0],
          letter: paragraph.letter[0],
          glyph: paragraph.glyph[0],
        }
      : wanted(paragraph);
  const wanted = (paragraph: RichParagraphStyle): Spaced => ({
    word: paragraph.word[1],
    letter: paragraph.letter[1],
    glyph: paragraph.glyph[1],
  });
  type Set = {
    tokens: Token[];
    paragraph: RichParagraphStyle;
    first: boolean;
    last: boolean;
    fallback: number;
    room: LineRoom;
    /** The paragraph's own level: 1 runs from the right. */
    base: 0 | 1;
  };
  const sets: Set[] = [];
  let broken = false;
  for (const [paragraph, written] of rich.paragraphs.entries()) {
    const { settings } = written;
    const own = written.spans.map(({ text }) => text).join('');
    const turned =
      settings.direction === 'rtl' || readsFromRight(own)
        ? levelsOf(own, settings.direction)
        : null;
    const base = turned?.base ?? 0;
    const spans = turned
      ? leveled(written.spans, turned.levels)
      : written.spans;
    const set =
      settings.marks !== 'full' || settings.latinGap
        ? marked(
            spans,
            settings.marks,
            settings.latinGap
              ? (style) => px * rich.styles[style].scale * settings.latinGap
              : null,
          )
        : spans;
    const hangul = spans.some(({ text }) => Array.from(text).some(isHangul));
    const tokens = tokensOf(
      set,
      (style) => rich.styles[style]?.noBreak,
    ).flatMap((token) =>
      token.space || wrap === null
        ? token
        : parted(token, settings.breaks, hangul),
    );
    if (isCursive(own)) for (const { pieces } of tokens) joinUp(pieces);
    const fallback = spans[0]?.style ?? 0;
    const tight = tightest(settings);
    /** Where a line of it starts, from the left indent's edge's frame: its indents. */
    const startOf = (first: boolean) =>
      px * (settings.indentLeft + (first ? settings.indentFirst : 0));
    const widthOf = (pieces: Span[]) =>
      tabbed(pieces, tight, startOf(!lines.length), settings.tabs).length -
      edgesOf(pieces[0], pieces[pieces.length - 1]);
    /** The room along the paragraph's line `line` (from 0), less its indents; for `wants`, where one that long is near. */
    const roomAt = (line: number, wants = 0) => {
      const indents =
        px *
        (settings.indentLeft +
          settings.indentRight +
          (line === 0 ? settings.indentFirst : 0));
      return (
        (wrapAt(sets.length + line, {
          size: sizes[paragraph],
          gap: line === 0 ? gapBefore(paragraph) : 0,
          ...(wants ? { wants: wants + indents } : {}),
        }) ?? 0) - indents
      );
    };
    const roomOf = (wants?: number) =>
      wrap === null ? Number.POSITIVE_INFINITY : roomAt(lines.length, wants);
    let line: Token[] = [];
    const lines: Token[][] = [];
    // Lines in a row that ended with a hyphen.
    let hyphens = 0;
    const push = (hyphened = false) => {
      // Spaces at its end take no room and are not drawn (tabs do and are).
      while (
        line.length &&
        line[line.length - 1].space &&
        !line[line.length - 1].tab
      ) {
        line.pop();
      }
      lines.push(line);
      line = [];
      hyphens = hyphened ? hyphens + 1 : 0;
    };
    /**
     * `word` broken with a hyphen so its head ends the line: at the last
     * place its language allows that fits. Null when none does, or the
     * paragraph doesn't hyphenate, or too many lines in a row already end
     * in one, or (unjustified) too little room is left to bother.
     */
    const hyphenated = (word: Token) => {
      const text = word.pieces.map((piece) => piece.text).join('');
      const soft = softPoints(text);
      const byRule = settings.hyphenate && hyphenator && !word.kept;
      if ((!soft.length && !byRule) || wrap === null) return null;
      if (
        !soft.length &&
        settings.hyphenLimit > 0 &&
        hyphens >= settings.hyphenLimit
      ) {
        return null;
      }
      const room = roomOf();
      const before = line.flatMap((each) => each.pieces);
      if (
        !soft.length &&
        !justifies(settings) &&
        line.some((each) => !each.space) &&
        room - widthOf(before) <= px * settings.hyphenZone
      ) {
        return null;
      }
      // Where it says it may goes before where its language does.
      const points = soft.length
        ? soft
        : byRule
          ? hyphenPoints(hyphenator, text, settings.hyphenRules)
          : [];
      for (const point of points.reverse()) {
        const [head, rest] = splitAt(word.pieces, point);
        const mark = hyphenAfter(head);
        if (widthOf([...before, ...head, mark]) <= room) {
          return {
            head: { pieces: [...head, mark], space: false },
            rest: { pieces: rest, space: false },
          };
        }
      }
      return null;
    };
    /** A word on the line, broken where it must when wider than a line. */
    const place = (word: Token) => {
      let left = word;
      for (;;) {
        const long = widthOf(left.pieces);
        const room = roomOf(long);
        if (long <= room) {
          line.push(left);
          return;
        }
        const cut = hyphenated(left);
        if (cut) {
          line.push(cut.head);
          push(true);
          left = cut.rest;
          continue;
        }
        const [head, rest] = breakWord(left.pieces, room, widthOf);
        if (!rest.length) {
          line.push(left);
          return;
        }
        broken = true;
        line.push({ pieces: head, space: false });
        push();
        left = { ...left, pieces: rest, length: undefined };
      }
    };
    /**
     * The paragraph's lines by the Every-line Composer: its words (in parts
     * where they may hyphenate) and spaces weighed together. Null when it
     * doesn't compose (unwrapped, tabs) or a word fits no line: then line
     * by line.
     */
    const composed = ((): Token[][] | null => {
      if (!settings.everyLine || wrap === null) return null;
      if (tokens.some((token) => token.tab || token.newLine)) return null;
      const items: Token[] = [];
      const marks: (Span | undefined)[] = [];
      for (const token of tokens) {
        const soft = softPoints(token.pieces.map(({ text }) => text).join(''));
        const points = soft.length
          ? soft
          : !token.space && settings.hyphenate && hyphenator && !token.kept
            ? hyphenPoints(
                hyphenator,
                token.pieces.map((piece) => piece.text).join(''),
                settings.hyphenRules,
              )
            : [];
        let rest = token.pieces;
        let taken = 0;
        for (const point of points) {
          const [head, tail] = splitAt(rest, point - taken);
          items.push({ pieces: head, space: false });
          marks.push(hyphenAfter(head));
          rest = tail;
          taken = point;
        }
        items.push(
          points.length
            ? { pieces: rest, space: false, free: token.free }
            : token,
        );
        marks.push(undefined);
      }
      const want = wanted(settings);
      const widths = (pieces: Span[]) => ({
        tight: lengthOf(pieces, tight),
        wanted: lengthOf(pieces, want),
      });
      const longest = Math.max(
        0,
        ...items.map((item) => (item.space ? 0 : widths(item.pieces).tight)),
      );
      const breaks = composeParagraph(
        items.map((item, index) => {
          const mark = marks[index];
          return {
            ...widths(item.pieces),
            space: item.space,
            ...(mark ? { hyphen: widths([mark]) } : {}),
            ...(item.free ? { free: true } : {}),
            first: edgesOf(item.pieces[0], undefined),
            last: edgesOf(undefined, item.pieces[item.pieces.length - 1]),
          };
        }),
        (line) => roomAt(line, longest),
        {
          em: px,
          justified: justifies(settings),
          lastCounts: settings.align === 'justify-all',
          hyphenLimit: settings.hyphenLimit,
        },
      );
      return (
        breaks?.map(({ start, end, hyphen }) => {
          const line = items.slice(start, end);
          const mark = marks[end - 1];
          if (hyphen && mark) {
            line[line.length - 1] = {
              pieces: [...line[line.length - 1].pieces, mark],
              space: false,
            };
          }
          // Spaces at its end take no room and are not drawn.
          while (line.length > 1 && line[line.length - 1].space) line.pop();
          return line;
        }) ?? null
      );
    })();
    if (composed) lines.push(...composed);
    // With no tab in it, a line is as long as what is on it together.
    const stopped = tokens.some((token) => token.tab);
    const lengthened = (token: Token) => {
      token.length ??= lengthOf(token.pieces, tight);
      return token.length;
    };
    /** What is on the line so far, added up as it fills. */
    let summed = { line, count: 0, length: 0 };
    /** How long the line would run with `token` on it. */
    const withToken = (token: Token) => {
      if (stopped) {
        return widthOf([...line, token].flatMap((each) => each.pieces));
      }
      if (summed.line !== line) summed = { line, count: 0, length: 0 };
      while (summed.count < line.length) {
        summed.length += lengthened(line[summed.count]);
        summed.count += 1;
      }
      return (
        summed.length +
        lengthened(token) -
        edgesOf(line[0]?.pieces[0], token.pieces[token.pieces.length - 1])
      );
    };
    /** The lines a new line was asked for after. */
    const ended = new Set<number>();
    for (const token of composed ? [] : tokens) {
      if (token.newLine) {
        push();
        ended.add(lines.length - 1);
        continue;
      }
      if (token.space) {
        // A line broken at a space starts at the next word.
        if (token.tab || line.length || !lines.length) line.push(token);
        continue;
      }
      const words = line.some((each) => !each.space);
      if (!words || withToken(token) <= roomOf()) {
        if (words) line.push(token);
        else place(token);
        continue;
      }
      const cut = hyphenated(token);
      if (cut) {
        line.push(cut.head);
        push(true);
        place(cut.rest);
        continue;
      }
      push();
      place(token);
    }
    if (!composed) push();
    lines.forEach((tokens, index) => {
      sets.push({
        tokens,
        paragraph: settings,
        first: index === 0,
        last: index === lines.length - 1 || ended.has(index),
        fallback,
        base,
        room: {
          size: sizes[paragraph],
          gap: index === 0 ? gapBefore(paragraph) : 0,
        },
      });
    });
  }

  /** Lays a line's pieces out spaced so, from `start` with these tab stops; how long they run. */
  const lay = (
    pieces: RichPiece[],
    at: Spaced,
    start = 0,
    tabs: TabStop[] = [],
  ) => {
    const rooms = pieces.some((piece) => piece.tab)
      ? tabbed(pieces, at, start, tabs).rooms
      : [];
    let along = 0;
    let tab = 0;
    for (const piece of pieces) {
      piece.at = along;
      if (piece.shut && piece.blank === 'before') piece.pull = halfOf(piece);
      if (piece.tab) {
        const room = rooms[tab++];
        piece.width = room?.width ?? 0;
        if (room?.leader) piece.leader = room.leader;
        else delete piece.leader;
      } else if (isBlank(piece)) {
        piece.width = measured(piece) * at.word;
      } else {
        piece.width = lengthOf([piece], at);
        if (!vertical && (at.letter !== 0 || at.glyph !== 1)) {
          piece.tracking = at.letter * spaceOf(piece.style);
          piece.squeeze = at.glyph;
        } else {
          delete piece.tracking;
          delete piece.squeeze;
        }
      }
      along += piece.width;
    }
    return along;
  };

  const placed: (Omit<RichLine, 'first'> & {
    set: Set;
    spaces: number;
    room: number;
    rise: number;
  })[] = [];
  let across = 0;
  sets.forEach((set, index) => {
    const pieces: RichPiece[] = [];
    let spaces = 0;
    let size = 0;
    let rise = 0;
    // From one style to the next: most lines are of one.
    let sized = -1;
    let goesOn = false;
    for (const token of set.tokens) {
      for (const piece of token.pieces) {
        const last = pieces[pieces.length - 1];
        // Parts a line didn't break between are one again.
        if (goesOn && last && joins(last, piece)) join(last, piece);
        else pieces.push({ ...piece, at: 0, width: 0 });
        goesOn = false;
        if (piece.style === sized) continue;
        sized = piece.style;
        const by = spacedBy(rich, piece.style);
        const tall = px * rich.styles[by].scale;
        size = Math.max(size, tall);
        if (!vertical) rise = Math.max(rise, baseline(by, tall));
      }
      goesOn = token.free === true;
      if (token.space) spaces += 1;
    }
    const [head, tail] = [pieces[0], pieces[pieces.length - 1]];
    if (head?.blank === 'before') head.shut = true;
    if (tail?.blank === 'after') tail.shut = true;
    delete tail?.after;
    const at = lay(
      pieces,
      wanted(set.paragraph),
      px *
        (set.paragraph.indentLeft +
          (set.first ? set.paragraph.indentFirst : 0)),
      set.paragraph.tabs,
    );
    if (!pieces.length) {
      const style = rich.styles[set.fallback];
      size = px * style.scale;
      rise = vertical ? 0 : baseline(set.fallback, size);
    }
    const { paragraph } = set;
    const gap =
      index > 0 && set.first
        ? px * (sets[index - 1].paragraph.spaceAfter + paragraph.spaceBefore)
        : 0;
    if (index === 0) across = vertical ? size / 2 : rise;
    else across += leading * size + gap;
    const room =
      wrap === null
        ? 0
        : (wrapAt(index, set.room) ?? 0) -
          px *
            (paragraph.indentLeft +
              paragraph.indentRight +
              (set.first ? paragraph.indentFirst : 0));
    placed.push({
      pieces,
      start: 0,
      width: at,
      across,
      size,
      set,
      spaces,
      room,
      rise,
    });
  });

  const indentOf = (line: (typeof placed)[number]) =>
    px *
    (line.set.paragraph.indentLeft +
      (line.set.first ? line.set.paragraph.indentFirst : 0));
  // Unwrapped, the lines run as long as the longest with its indents.
  const along =
    wrap ??
    Math.max(
      0,
      ...placed.map(
        (line) =>
          indentOf(line) + line.width + px * line.set.paragraph.indentRight,
      ),
    );
  /** How far a line's first and last letters hang past its margins: punctuation that hangs. */
  const hangsOf = (pieces: RichPiece[]): [number, number] => {
    const drawn = pieces.filter((piece) => !piece.tab && piece.text);
    const edge = (piece: RichPiece | undefined, at: 'first' | 'last') => {
      if (!piece) return 0;
      const letters = Array.from(piece.text);
      const letter = at === 'first' ? letters[0] : letters[letters.length - 1];
      return HANGING.has(letter)
        ? measured({ text: letter, style: piece.style })
        : 0;
    };
    return [edge(drawn[0], 'first'), edge(drawn[drawn.length - 1], 'last')];
  };
  /** The letter spacing after a wrapped line's last letter: its ink, not that, ends at the margin. */
  const trailOf = (pieces: RichPiece[]) => {
    const letters = pieces.filter((piece) => !piece.tab && !isBlank(piece));
    const last = letters[letters.length - 1];
    if (wrap === null || !last) return 0;
    const { props: own, scale, stretch } = rich.styles[last.style];
    return (px * scale * stretch * Number(own.letterSpacing ?? 0)) / 100;
  };
  /** A line of a paragraph that runs from the right, its start from there, said from the left. */
  const mirrored = (
    line: (typeof placed)[number],
    left: number,
    room: number,
  ) => {
    if (!line.set.base) return;
    const slot = left + room + px * line.set.paragraph.indentRight;
    line.start = slot - line.start - line.width;
  };
  for (const line of placed) {
    const left = indentOf(line);
    const room =
      wrap === null
        ? along - left - px * line.set.paragraph.indentRight
        : line.room;
    const { paragraph } = line.set;
    // Wrapped lines only: a line set alone has no margin to hang past.
    const [before, after] =
      paragraph.hang && wrap !== null && !vertical
        ? hangsOf(line.pieces)
        : [0, 0];
    const trail = trailOf(line.pieces);
    const align = paragraph.align;
    const justified =
      align === 'justify-all' ||
      (align.startsWith('justify') && !line.set.last);
    // A line with tabs is set at its stops, not justified.
    if (
      justified &&
      line.pieces.length &&
      !line.pieces.some((piece) => piece.tab)
    ) {
      if (paragraph.kashida) {
        drawLonger(
          line.pieces,
          room + before + after + trail - lay(line.pieces, wanted(paragraph)),
          (piece) => measures(piece.style).measureText(KASHIDA_LETTER).width,
          (piece) => px * rich.styles[piece.style].scale * MOST_KASHIDA,
        );
      }
      const spacing = justifiedSpacing(
        line.pieces,
        room + before + after + trail,
        paragraph,
        {
          blank: isBlank,
          measured,
          letters: (piece) =>
            vertical ? 0 : lettersIn(piece) * spaceOf(piece.style),
          glyphs: (piece) => (vertical ? 0 : measured(piece)),
        },
      );
      line.width = lay(line.pieces, spacing);
      // With no space in it to widen, its letters are set apart instead.
      const over = room + before + after + trail - line.width;
      if (over > 1e-6 && !line.pieces.some(isBlank)) {
        line.pieces = setApart(line.pieces, over, measured);
        line.width += over;
      }
      line.start = left - before;
      mirrored(line, left, room);
      continue;
    }
    const extra = room - line.width;
    const lastAlign = line.set.base
      ? alignedFromRight(align, auto)
      : align === 'justify'
        ? 'left'
        : align === 'justify-center'
          ? 'center'
          : align === 'justify-right'
            ? 'right'
            : align === 'justify-all'
              ? 'left'
              : align === 'auto'
                ? auto
                : align;
    line.start =
      left +
      (lastAlign === 'right'
        ? extra + after + trail
        : lastAlign === 'center'
          ? (extra + after - before + trail) / 2
          : -before);
    mirrored(line, left, room);
  }
  for (const line of placed) {
    standing(line.pieces, line.set.base);
    const { mark } = line.set.paragraph;
    if (!mark || !line.set.first) continue;
    // Out of its letters' way, on the side they start from.
    const style = line.pieces[0]?.style ?? line.set.fallback;
    const width = measures(style).measureText(mark).width;
    const room = width + MARK_GAP * px * rich.styles[style].scale;
    const piece: RichPiece = { text: mark, style, hyphen: true, at: 0, width };
    if (line.set.base) {
      piece.at = line.width + room - width;
      piece.level = 1;
      piece.starts = line.width;
    } else {
      piece.starts = room;
      for (const each of line.pieces) each.at += room;
      line.start -= room;
    }
    line.width += room;
    line.pieces.unshift(piece);
  }
  // To the bottom of the lowest line's letters (vertical type: the left of
  // the furthest column). Most often the last; a paragraph spaced back up
  // past the first (RT-187) stands out above, as a hanging quote does.
  const height = Math.max(
    0,
    ...placed.map((line) =>
      vertical
        ? line.across + line.size / 2
        : line.across + line.size - line.rise,
    ),
  );
  const lo = Math.min(...placed.map((line) => line.start));
  const hi = Math.max(...placed.map((line) => line.start + line.width));
  // Laid from where the leftmost line starts, so the block hugs its letters.
  for (const line of placed) line.start -= lo;
  return {
    lines: placed.map(({ pieces, start, width, across, size, rise, set }) => ({
      pieces,
      start,
      width,
      across,
      size,
      rise,
      first: set.first,
    })),
    width: Math.max(0, hi - lo),
    height,
    offset: lo,
    broken,
  };
}

/**
 * How a line of a paragraph that runs from the right lines up, as if it
 * ran from the left: Auto and the justified at its own start.
 */
function alignedFromRight(
  align: TextAlign,
  auto: 'left' | 'center' | 'right',
): 'left' | 'center' | 'right' {
  if (align === 'left') return 'right';
  if (align === 'center' || align === 'justify-center') return 'center';
  return align === 'auto' && auto === 'center' ? 'center' : 'left';
}

/** Pieces moved to where they stand on their line from the left, in a paragraph of level `base`; the order they are read in stays. */
function standing(pieces: RichPiece[], base: number) {
  const levels = pieces.map(({ level, tab }) => (tab ? base : (level ?? base)));
  if (!levels.some(Boolean)) return;
  let along = 0;
  for (const index of visualOrder(levels)) {
    pieces[index].at = along;
    along += pieces[index].width;
  }
}

/** The longest a word's join is drawn, per its letters' size. */
const MOST_KASHIDA = 1.5;

/**
 * A justified line's joined words drawn longer to take `over` pixels, each
 * by as much as the others where it may be; what is left goes between words.
 */
function drawLonger(
  pieces: RichPiece[],
  over: number,
  unitOf: (piece: RichPiece) => number,
  mostOf: (piece: RichPiece) => number,
) {
  const words = pieces.flatMap((piece) => {
    if (piece.hyphen || piece.tab || !isCursive(piece.text)) return [];
    const place = kashidaPlace(piece.text);
    const unit = unitOf(piece);
    return place === null || !(unit > 0)
      ? []
      : [
          {
            piece,
            place,
            unit,
            most: Math.floor(mostOf(piece) / unit),
            count: 0,
          },
        ];
  });
  let left = over;
  for (let grew = true; grew; ) {
    grew = false;
    for (const word of words) {
      if (word.count >= word.most || word.unit > left) continue;
      word.count += 1;
      left -= word.unit;
      grew = true;
    }
  }
  for (const { piece, place, count } of words) {
    if (count) piece.text = withKashida(piece.text, place, count);
  }
}

/**
 * A justified line without spaces, `over` pixels short: that much spread
 * evenly between its Korean, Japanese and Chinese letters and its Latin
 * words, each of these kept together (klreq 7.2). As it was when it has
 * nothing to set apart.
 */
function setApart(
  pieces: RichPiece[],
  over: number,
  measured: (piece: RichSpan) => number,
): RichPiece[] {
  const parts: RichPiece[] = [];
  let units = 0;
  for (const piece of pieces) {
    const letters = Array.from(piece.text);
    for (let from = 0; from < letters.length; ) {
      const wide = isEastAsian(letters[from]);
      let to = from + 1;
      while (to < letters.length && isEastAsian(letters[to]) === wide) to += 1;
      const { after, pull, ...plain } = piece;
      parts.push({
        ...plain,
        text: letters.slice(from, to).join(''),
        ...(from === 0 && pull ? { pull } : {}),
        ...(to === letters.length && after ? { after } : {}),
      });
      units += wide ? to - from : 1;
      from = to;
    }
  }
  if (units < 2) return pieces;
  const each = over / (units - 1);
  let along = 0;
  parts.forEach((part) => {
    const wide = isEastAsian(part.text);
    const count = wide ? Array.from(part.text).length : 1;
    part.at = along;
    part.width =
      measured(part) * (part.squeeze ?? 1) +
      count * (each + (part.tracking ?? 0));
    if (wide) part.tracking = (part.tracking ?? 0) + each;
    along += part.width;
  });
  // Nothing is set apart after the last.
  parts[parts.length - 1].width -= each;
  return parts;
}

/** What hangs past a margin at a line's edge: Photoshop's Roman Hanging Punctuation. */
const HANGING = new Set(Array.from(`'"‘’“”,.-‐–—:;`));

/** `pieces` split after `count` of their letters. */
function splitAt(pieces: Span[], count: number): [Span[], Span[]] {
  const head: Span[] = [];
  const rest: Span[] = [];
  let seen = 0;
  for (const piece of pieces) {
    const letters = Array.from(piece.text);
    const take = Math.max(0, Math.min(letters.length, count - seen));
    if (take > 0) {
      const { after, ...cut } = piece;
      head.push({
        ...(take < letters.length ? cut : piece),
        text: letters.slice(0, take).join(''),
      });
    }
    if (take < letters.length) {
      rest.push({ ...piece, text: letters.slice(take).join('') });
    }
    seen += letters.length;
  }
  return [head, rest];
}

/**
 * How a justified line is spaced to run `room` long, as Photoshop
 * justifies: the room between words first, from its wanted toward its
 * most (or, when the line is too long, its least), then the room between
 * letters, then the letters' width; what is still over goes between the
 * words beyond their most.
 */
export function justifiedSpacing(
  pieces: RichSpan[],
  room: number,
  paragraph: Pick<RichParagraphStyle, 'word' | 'letter' | 'glyph'>,
  measure: {
    blank: (piece: RichSpan) => boolean;
    /** A piece's length as measured. */
    measured: (piece: RichSpan) => number;
    /** How much one share of letter spacing adds to a piece. */
    letters: (piece: RichSpan) => number;
    /** How much one share of the letters' width is of a piece. */
    glyphs: (piece: RichSpan) => number;
  },
): { word: number; letter: number; glyph: number } {
  let spaces = 0;
  let letters = 0;
  let glyphs = 0;
  let fixed = 0;
  for (const piece of pieces) {
    if (measure.blank(piece)) spaces += measure.measured(piece);
    else {
      letters += measure.letters(piece);
      glyphs += measure.glyphs(piece);
      fixed += measure.measured(piece) - measure.glyphs(piece);
    }
  }
  const spacing = {
    word: paragraph.word[1],
    letter: paragraph.letter[1],
    glyph: paragraph.glyph[1],
  };
  let over =
    room -
    (fixed +
      spaces * spacing.word +
      letters * spacing.letter +
      glyphs * spacing.glyph);
  const stages: [keyof typeof spacing, number, [number, number, number]][] = [
    ['word', spaces, paragraph.word],
    ['letter', letters, paragraph.letter],
    ['glyph', glyphs, paragraph.glyph],
  ];
  for (const [key, of, [min, , max]] of stages) {
    if (Math.abs(over) < 1e-9 || of <= 0) continue;
    const to = over > 0 ? max : min;
    const most = (to - spacing[key]) * of;
    const taken = over > 0 ? Math.min(over, most) : Math.max(over, most);
    spacing[key] += taken / of;
    over -= taken;
  }
  if (over > 1e-9 && spaces > 0) spacing.word += over / spaces;
  return spacing;
}

/** `outer` after `inner`: the letters' own space, then where it goes. */
export const compose = (outer: Linear, inner: Linear): Linear => [
  outer[0] * inner[0] + outer[2] * inner[1],
  outer[1] * inner[0] + outer[3] * inner[1],
  outer[0] * inner[2] + outer[2] * inner[3],
  outer[1] * inner[2] + outer[3] * inner[3],
];

/** One face of a font: its font, weight and whether in its own italics. */
export const fontKey = (props: Props) =>
  `${props.font}|${props.weight}${drawsItalics(props) ? '|italic' : ''}`;

/**
 * Each font a text uses with the letters it draws: the layer's alone for
 * plain text, else one for each font and weight among its styles.
 */
export function fontsOf(
  props: Props,
): { props: Props; text: string; styles: number[] }[] {
  const rich = isRich(props) ? richText(props) : null;
  if (!rich) {
    const text = String(props.text ?? '');
    return [
      {
        props,
        text: props.uppercase === true ? text.toUpperCase() : text,
        styles: [],
      },
    ];
  }
  const fonts = new Map<
    string,
    { props: Props; text: string; styles: number[] }
  >();
  rich.styles.forEach((style, index) => {
    const key = fontKey(style.props);
    const found = fonts.get(key) ?? {
      props: style.props,
      text: '',
      styles: [],
    };
    found.styles.push(index);
    for (const paragraph of rich.paragraphs) {
      for (const span of paragraph.spans) {
        if (span.style === index) found.text += span.text;
      }
      const { mark } = paragraph.settings;
      if (mark && (paragraph.spans[0]?.style ?? 0) === index)
        found.text += mark;
    }
    fonts.set(key, found);
  });
  return [...fonts.values()];
}
