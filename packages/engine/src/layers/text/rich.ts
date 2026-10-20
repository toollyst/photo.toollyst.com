import {
  LINK_KEYS,
  PARAGRAPH_KEYS,
  type ParagraphStyle,
  RUN_KEYS,
  type RunStyle,
  styleAt,
  type TextAlign,
  type TextRun,
} from '../../core/text-runs';
import { drawsItalics, slanted } from './fonts';
import {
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
};

/** Letters of one style. */
export type RichSpan = { text: string; style: number };

/** A paragraph's settings, its indents and spaces in pixels per pixel of text size. */
export type RichParagraphStyle = {
  align: TextAlign;
  indentLeft: number;
  indentRight: number;
  indentFirst: number;
  spaceBefore: number;
  spaceAfter: number;
};

export type RichParagraph = { spans: RichSpan[]; settings: RichParagraphStyle };

export type RichText = { styles: RichStyle[]; paragraphs: RichParagraph[] };

/** What a line asks room for: its paragraph's biggest letters, the space above it. */
export type LineRoom = { size: number; gap: number };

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
    slanted(props));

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
  };
}

const percent = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value / 100 : 0;

/** A paragraph's settings from the run at its first letter, over the layer's align. */
function paragraphOf(props: Props, run: ParagraphStyle): RichParagraphStyle {
  return {
    align: run.align ?? ((props.align as TextAlign) || 'auto'),
    indentLeft: percent(run.indentLeft),
    indentRight: percent(run.indentRight),
    indentFirst: percent(run.indentFirst),
    spaceBefore: percent(run.spaceBefore),
    spaceAfter: percent(run.spaceAfter),
  };
}

/**
 * A text layer's letters by style and paragraph; null when it has nothing
 * but whitespace. Each style is listed once, however many runs set it.
 */
export function richText(props: Props): RichText | null {
  const chars = Array.from(String(props.text ?? ''));
  if (!chars.join('').trim()) return null;
  const runs = runsOf(props);
  const styles: RichStyle[] = [];
  const known = new Map<string, number>();
  const indexOf = (run: RunStyle) => {
    const character = Object.fromEntries(
      Object.entries(run).filter(([key]) => !PARAGRAPH.has(key)),
    );
    const key = JSON.stringify(character);
    let index = known.get(key);
    if (index === undefined) {
      index = styles.length;
      styles.push(styleOf(props, character));
      known.set(key, index);
    }
    return index;
  };
  // The layer's own style is the first, so plain letters share it.
  indexOf({});
  const paragraphs: RichParagraph[] = [];
  let start = 0;
  let spans: RichSpan[] = [];
  const close = (at: number) => {
    paragraphs.push({
      spans,
      settings: paragraphOf(props, styleAt(runs, start)),
    });
    spans = [];
    start = at + 1;
  };
  chars.forEach((char, at) => {
    if (char === '\n') {
      close(at);
      return;
    }
    const style = indexOf(styleAt(runs, at));
    const upper = styles[style].props.uppercase === true;
    const text = upper ? char.toUpperCase() : char;
    const last = spans[spans.length - 1];
    if (last?.style === style) last.text += text;
    else spans.push({ text, style });
  });
  close(chars.length);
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
      found = {
        measureText: (text) => ({
          width: along.measureText(text).width * style.stretch,
        }),
      };
      made.set(index, found);
    }
    return found;
  };
}

/** Some letters of one style on a line, from `at` along it. */
export type RichPiece = {
  text: string;
  style: number;
  at: number;
  width: number;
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

type Token = { pieces: RichSpan[]; space: boolean };

/** A paragraph's words and the spaces between, each in its styles. */
function tokensOf(spans: RichSpan[]): Token[] {
  const tokens: Token[] = [];
  for (const span of spans) {
    for (const part of span.text.split(/(\s+)/)) {
      if (!part) continue;
      const space = /^\s/.test(part);
      const last = tokens[tokens.length - 1];
      if (last && last.space === space) {
        const tail = last.pieces[last.pieces.length - 1];
        if (tail.style === span.style) tail.text += part;
        else last.pieces.push({ text: part, style: span.style });
      } else
        tokens.push({ pieces: [{ text: part, style: span.style }], space });
    }
  }
  return tokens;
}

/** Splits a word too wide for `room` into parts that fit, a letter at least each. */
function breakWord(
  word: RichSpan[],
  room: number,
  widthOf: (pieces: RichSpan[]) => number,
): RichSpan[][] {
  const letters = word.flatMap((piece) =>
    Array.from(piece.text, (text) => ({ text, style: piece.style })),
  );
  const parts: RichSpan[][] = [];
  let current: RichSpan[] = [];
  for (const letter of letters) {
    const next = [...current, letter];
    if (current.length && widthOf(next) > room) {
      parts.push(current);
      current = [letter];
    } else current = next;
  }
  if (current.length) parts.push(current);
  return parts.map(merge);
}

/** Letters side by side of one style as one piece. */
function merge(pieces: RichSpan[]): RichSpan[] {
  const out: RichSpan[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last?.style === piece.style) last.text += piece.text;
    else out.push({ ...piece });
  }
  return out;
}

/**
 * The text at size `px` broken into lines and placed: at `wrap` pixels
 * along (each line less its paragraph's indents; a function gives each
 * line, by its number, its own length, told how big its paragraph's
 * letters are and the space before it when it starts one), or a line a
 * paragraph when null. `auto` is how Auto aligns. `baseline` is how far
 * below a line's top a style's baseline sits at a size (horizontal type).
 */
export function layoutRich(
  rich: RichText,
  props: Props,
  px: number,
  measures: StyleMeasures,
  wrapped: number | null | ((line: number, at: LineRoom) => number),
  auto: 'left' | 'center' | 'right',
  baseline: (style: number, size: number) => number,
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
          (span) => rich.styles[span.style]?.scale ?? 1,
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
  const widthOf = (pieces: RichSpan[]) =>
    pieces.reduce(
      (sum, piece) => sum + measures(piece.style).measureText(piece.text).width,
      0,
    );
  type Set = {
    tokens: Token[];
    paragraph: RichParagraphStyle;
    first: boolean;
    last: boolean;
    fallback: number;
    room: LineRoom;
  };
  const sets: Set[] = [];
  let broken = false;
  for (const [paragraph, { spans, settings }] of rich.paragraphs.entries()) {
    const tokens = tokensOf(spans);
    const fallback = spans[0]?.style ?? 0;
    const roomOf = (first: boolean) =>
      wrap === null
        ? Number.POSITIVE_INFINITY
        : (wrapAt(sets.length + lines.length, {
            size: sizes[paragraph],
            gap: first ? gapBefore(paragraph) : 0,
          }) ?? 0) -
          px *
            (settings.indentLeft +
              settings.indentRight +
              (first ? settings.indentFirst : 0));
    let line: Token[] = [];
    const lines: Token[][] = [];
    const push = () => {
      // Spaces at its end take no room and are not drawn.
      while (line.length && line[line.length - 1].space) line.pop();
      lines.push(line);
      line = [];
    };
    /** A word on the line, broken where it must when wider than a line. */
    const place = (word: Token) => {
      const room = roomOf(!lines.length);
      if (widthOf(word.pieces) <= room) {
        line.push(word);
        return;
      }
      const parts = breakWord(word.pieces, room, widthOf);
      if (parts.length > 1) broken = true;
      parts.forEach((pieces, index) => {
        line.push({ pieces, space: false });
        if (index < parts.length - 1) push();
      });
    };
    for (const token of tokens) {
      if (token.space) {
        // A line broken at a space starts at the next word.
        if (line.length || !lines.length) line.push(token);
        continue;
      }
      const words = line.some((each) => !each.space);
      const next = [...line, token].flatMap((each) => each.pieces);
      if (!words || widthOf(next) <= roomOf(!lines.length)) {
        if (words) line.push(token);
        else place(token);
        continue;
      }
      push();
      place(token);
    }
    push();
    lines.forEach((tokens, index) => {
      sets.push({
        tokens,
        paragraph: settings,
        first: index === 0,
        last: index === lines.length - 1,
        fallback,
        room: {
          size: sizes[paragraph],
          gap: index === 0 ? gapBefore(paragraph) : 0,
        },
      });
    });
  }

  const placed: (RichLine & {
    set: Set;
    spaces: number;
    room: number;
    rise: number;
  })[] = [];
  let across = 0;
  sets.forEach((set, index) => {
    const pieces: RichPiece[] = [];
    let at = 0;
    let spaces = 0;
    let size = 0;
    let rise = 0;
    for (const token of set.tokens) {
      for (const piece of token.pieces) {
        const width = measures(piece.style).measureText(piece.text).width;
        pieces.push({ ...piece, at, width });
        at += width;
        const style = rich.styles[piece.style];
        size = Math.max(size, px * style.scale);
        if (!vertical) {
          rise = Math.max(rise, baseline(piece.style, px * style.scale));
        }
      }
      if (token.space) spaces += 1;
    }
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
  for (const line of placed) {
    const left = indentOf(line);
    const room =
      wrap === null
        ? along - left - px * line.set.paragraph.indentRight
        : line.room;
    const extra = room - line.width;
    const align = line.set.paragraph.align;
    const justified =
      align === 'justify-all' ||
      (align.startsWith('justify') && !line.set.last);
    if (justified && line.spaces > 0 && extra > 0) {
      // The room left goes to the spaces between words.
      const each = extra / line.spaces;
      let added = 0;
      for (const piece of line.pieces) {
        piece.at += added;
        if (/^\s+$/.test(piece.text)) {
          piece.width += each;
          added += each;
        }
      }
      line.width = room;
      line.start = left;
      continue;
    }
    const lastAlign =
      align === 'justify'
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
      (lastAlign === 'right' ? extra : lastAlign === 'center' ? extra / 2 : 0);
  }
  const last = placed[placed.length - 1];
  // To the bottom of the last line's letters (vertical type: its column's left).
  const height = last
    ? vertical
      ? last.across + last.size / 2
      : last.across + last.size - last.rise
    : 0;
  const lo = Math.min(...placed.map((line) => line.start));
  const hi = Math.max(...placed.map((line) => line.start + line.width));
  // Laid from where the leftmost line starts, so the block hugs its letters.
  for (const line of placed) line.start -= lo;
  return {
    lines: placed.map(({ pieces, start, width, across, size, rise }) => ({
      pieces,
      start,
      width,
      across,
      size,
      rise,
    })),
    width: Math.max(0, hi - lo),
    height,
    offset: lo,
    broken,
  };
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
    }
    fonts.set(key, found);
  });
  return [...fonts.values()];
}
