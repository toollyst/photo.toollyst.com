import {
  BREAKING_SPACES,
  breakPlaces,
  cutAt,
  isHangul,
  type LineBreaks,
} from '../../core/text/line-breaks';
import { JOINER, readsFromRight } from '../../core/text/scripts';
import type { Placement, Size } from '../../core/types';
import {
  drawsItalics,
  EMOJI_STACK,
  ensureFont,
  fontEpoch,
  googleFamily,
  googleStack,
  heldFamily,
  heldFont,
  weightFor,
} from './fonts';

/*
 * How text is set, for both threads: the worker draws with it and the main
 * thread measures with it, so the box on the canvas hugs the drawn text.
 */

/** The device's font stacks; Google families come from fonts.ts. */
const FONT_STACKS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono: 'ui-monospace, Menlo, Consolas, "Courier New", monospace',
  impact:
    'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif',
  hand: '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive',
  rounded:
    'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif',
};

/** The CSS stack a device font value draws with (Sans for any other). */
export const deviceStack = (font: unknown) =>
  `${FONT_STACKS[String(font)] ?? FONT_STACKS.sans}, ${EMOJI_STACK}`;

/** What measuring takes: a canvas context set to the font, or a font file's advances. */
export type Measures = { measureText(text: string): { width: number } };

type TextStyle = {
  text: unknown;
  uppercase: unknown;
  font: unknown;
  weight: unknown;
  italic?: unknown;
  background: unknown;
  lineHeight?: unknown;
  letterSpacing?: unknown;
  orientation?: unknown;
  upright?: unknown;
  acrossDigits?: unknown;
  smallCaps?: unknown;
};

/** The CSS font family of a font value, to show a font in its own typeface. */
export function fontFamilyOf(font: unknown): string {
  const held = heldFont(font);
  if (held) return `"${heldFamily(held)}", ${deviceStack('sans')}`;
  const family = googleFamily(font);
  return family ? googleStack(family) : deviceStack(font);
}

const fontOf = (props: TextStyle, px: number) => {
  // A font file (or an installed font) is one face: drawn as it is at any weight asked.
  if (heldFont(props.font))
    return `${props.weight} ${px}px ${fontFamilyOf(props.font)}`;
  const family = googleFamily(props.font);
  if (family) {
    // Its own nearest weight, never a made-up bold of a heavy face; its own
    // italics (without them the letters are slanted where they are laid out).
    const weight = weightFor(family, Number(props.weight) || 400);
    const style = drawsItalics(props) ? 'italic ' : '';
    return `${style}${weight} ${px}px ${googleStack(family)}`;
  }
  return `${props.weight} ${px}px ${deviceStack(props.font)}`;
};

/** Sets the font and the letter spacing (a share of the font size) to draw or measure with. */
export function setFont(
  context: OffscreenCanvasRenderingContext2D,
  props: TextStyle,
  px: number,
) {
  context.font = fontOf(props, px);
  const spacing = Number(props.letterSpacing ?? 0);
  if ('letterSpacing' in context) {
    context.letterSpacing = `${(px * spacing) / 100}px`;
  }
  // The font's own small capitals, or ones the browser makes.
  if ('fontVariantCaps' in context) {
    context.fontVariantCaps =
      props.smallCaps === 'all-small'
        ? 'all-small-caps'
        : props.smallCaps === 'small'
          ? 'small-caps'
          : 'normal';
  }
}

/**
 * How tall a letter stands in a font, per pixel of its size ("H" its
 * capitals, "0" its figures), for two fonts to be made alike in height.
 * Null where it can't be told. The font has to be here (`ensureFont`).
 */
export function letterHeight(
  font: unknown,
  weight: unknown,
  letter: string,
): number | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const context = new OffscreenCanvas(1, 1).getContext('2d');
  if (!context) return null;
  const px = 1000;
  setFont(
    context,
    { text: letter, font, weight, uppercase: false, background: '' },
    px,
  );
  const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } =
    context.measureText(letter);
  return up + down > 0 ? (up + down) / px : null;
}

let measuring: OffscreenCanvasRenderingContext2D | null = null;
let measuringEpoch = -1;

/**
 * The canvas this thread measures with; null where there is none (tests).
 * Another once a font came: one set to it before may go on with its stand-in.
 */
export function measuringContext(): OffscreenCanvasRenderingContext2D | null {
  if (typeof OffscreenCanvas === 'undefined') return null;
  if (!measuring || measuringEpoch !== fontEpoch()) {
    measuring = new OffscreenCanvas(1, 1).getContext('2d');
    measuringEpoch = fontEpoch();
  }
  return measuring;
}

/** Which measurer last set each context's font, and at what size. */
const fontSetBy = new WeakMap<
  OffscreenCanvasRenderingContext2D,
  { by: object; px: number }
>();

/** So many widths are kept before they are let go of together. */
const MOST_WIDTHS = 60_000;
/** Among them, how far a line's top is from its baseline: no text is called so. */
const BASELINE = '\0baseline';
const widths = {
  epoch: 0,
  /** How often they were. */
  since: 0,
  count: 0,
  by: new Map<string, Map<string, number>>(),
};

/**
 * The widths measured in one setting of a font, kept: a long text is
 * measured again at each letter typed, all but a line of it the same.
 */
function widthsOf(setting: string): Map<string, number> {
  if (widths.epoch !== fontEpoch() || widths.count > MOST_WIDTHS) {
    widths.by.clear();
    widths.count = 0;
    widths.since += 1;
    widths.epoch = fontEpoch();
  }
  let found = widths.by.get(setting);
  if (!found) {
    found = new Map();
    widths.by.set(setting, found);
  }
  return found;
}

/** Where a text's ink ends, on its right from where it starts and above its baseline; null when it can't be told. */
export type InkMeasures = {
  inkRight?: (text: string, px: number) => number | null;
  inkTop?: (text: string, px: number) => number | null;
};

type ContextMeasurer = ((px: number) => Measures) & {
  baseline: (px: number) => number | null;
  inkTop: (text: string, px: number) => number | null;
  inkRight: (text: string, px: number) => number | null;
  /** Measures in a style's font (the layer's values with a run's), on the same context. */
  styled: (props: Record<string, unknown>) => ContextMeasurer;
};

/**
 * Measures as drawn on `context`, set to the layer's font at each size
 * asked, with where the baseline sits below a line's top (textBaseline
 * `top`, as text is set).
 */
export function contextMeasurer(
  context: OffscreenCanvasRenderingContext2D,
  props: TextStyle,
): ContextMeasurer {
  const self = {};
  const at = (px: number): Measures => {
    const set = fontSetBy.get(context);
    if (set?.by !== self || set.px !== px) {
      setFont(context, props, px);
      context.textBaseline = 'top';
      fontSetBy.set(context, { by: self, px });
    }
    return context;
  };
  const settings = new Map<number, string>();
  const settingAt = (px: number) => {
    let setting = settings.get(px);
    if (setting === undefined) {
      setting = [
        fontOf(props, px),
        props.letterSpacing ?? 0,
        props.smallCaps ?? 'off',
      ].join('|');
      settings.set(px, setting);
    }
    return setting;
  };
  const measurer = (px: number): Measures => {
    const setting = settingAt(px);
    let known = widthsOf(setting);
    let since = widths.since;
    return {
      measureText(text) {
        if (widths.since !== since || widths.epoch !== fontEpoch()) {
          known = widthsOf(setting);
          since = widths.since;
        }
        let width = known.get(text);
        if (width === undefined) {
          at(px);
          // A joiner at an end joins only in text that runs from the right.
          const joined = text.includes(JOINER) && readsFromRight(text);
          if (joined) context.direction = 'rtl';
          width = context.measureText(text).width;
          if (joined) context.direction = 'ltr';
          known.set(text, width);
          widths.count += 1;
        }
        return { width };
      },
    };
  };
  /** How far a text's ink reaches on one side, kept as the widths are. */
  const inkOf = (
    text: string,
    px: number,
    side: 'actualBoundingBoxAscent' | 'actualBoundingBoxRight',
  ) => {
    const known = widthsOf(settingAt(px));
    const key = `\0${side}${text}`;
    let far = known.get(key);
    if (far === undefined) {
      far = (at(px) as OffscreenCanvasRenderingContext2D).measureText(text)[
        side
      ];
      known.set(key, far);
    }
    return Number.isFinite(far) ? far : null;
  };
  const styles = new Map<object, ContextMeasurer>();
  return Object.assign(measurer, {
    baseline(px: number) {
      // Asked for each line of a text: kept as the widths are.
      const known = widthsOf(settingAt(px));
      let offset = known.get(BASELINE);
      if (offset === undefined) {
        offset = (at(px) as OffscreenCanvasRenderingContext2D).measureText(
          'H',
        ).alphabeticBaseline;
        known.set(BASELINE, offset);
      }
      return Number.isFinite(offset) ? -offset : null;
    },
    inkTop(text: string, px: number) {
      // Set from the top: the ink's top is `ascent` above it, the baseline below.
      const ascent = inkOf(text, px, 'actualBoundingBoxAscent');
      const down = this.baseline(px);
      return ascent !== null && down !== null ? down + ascent : null;
    },
    inkRight: (text: string, px: number) =>
      inkOf(text, px, 'actualBoundingBoxRight'),
    styled(style: Record<string, unknown>) {
      let found = styles.get(style);
      if (!found) {
        found = contextMeasurer(context, style as TextStyle);
        styles.set(style, found);
      }
      return found;
    },
  });
}

/** Whether text runs down in columns, right to left (vertical type). */
export const isVertical = (props: { orientation?: unknown }) =>
  props.orientation === 'vertical';

/**
 * Letters that stand upright in vertical type: Hangul, kana, Chinese
 * characters, their punctuation and full-width forms. Others (Latin,
 * digits) lie on their side, turned a quarter clockwise.
 */
export function standsUpright(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (
    (code >= 0x1100 && code <= 0x11ff) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xa960 && code <= 0xa97f) ||
    (code >= 0xac00 && code <= 0xd7ff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe4f) ||
    (code >= 0xff00 && code <= 0xffef) ||
    (code >= 0x1f000 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3ffff)
  );
}

/**
 * Full-width marks that lie on their side down a column: brackets, turned
 * to open downward, the long vowel mark and waves. Turned letters of the
 * text's own font: few fonts have Unicode's vertical forms of them, and
 * another font's would stand out.
 */
const LIES_DOWN = new Set(
  '（）「」『』《》〈〉【】〔〕〖〗［］｛｝｟｠ー〜～－',
);
/** Full-width commas and full stops, carried to the top right of their square. */
const CARRIED = new Set('、。，．');

/** The most digits tate-chu-yoko sets across a column. */
export const MAX_ACROSS_DIGITS = 4;

export type ColumnPart = {
  text: string;
  upright: boolean;
  /** Set across the column in one em (tate-chu-yoko). */
  across?: true;
  /** A comma or a full stop, at the top right of its square: a narrow one, after an upright letter, takes half the square. */
  corner?: 'narrow' | 'square';
};

/** Marks of Latin type that stand upright after an upright letter. */
const STANDS_AFTER = new Set(['!', '?', ':', ';']);

/**
 * A column of vertical type in parts: each upright letter alone (commas
 * and full stops at the top right of their square), sideways letters and
 * brackets in runs, and a run of up to `across` digits across the column in
 * one em (tate-chu-yoko).
 */
export function columnParts(
  text: string,
  allUpright: boolean,
  across = 0,
): ColumnPart[] {
  const parts: ColumnPart[] = [];
  const chars = Array.from(text);
  // Where a run of digits too long to set across ends.
  let long = -1;
  for (let i = 0; i < chars.length; i++) {
    const char = chars[i];
    if (across > 0 && i >= long && /[0-9]/.test(char)) {
      let end = i;
      while (end < chars.length && /[0-9]/.test(chars[end])) end++;
      const [whole] = /^[0-9]+([.,:][0-9]+)*/.exec(
        chars.slice(i, i + 64).join(''),
      ) ?? [''];
      // A number with a point or commas in it lies down as one.
      if (whole.length > end - i) end = i + whole.length;
      else if (end - i <= across) {
        parts.push({
          text: chars.slice(i, end).join(''),
          upright: true,
          across: true,
        });
        i = end - 1;
        continue;
      }
      long = end;
    }
    const last = parts[parts.length - 1];
    if (last?.upright && !last.across && !allUpright) {
      if (char === ',' || char === '.') {
        parts.push({ text: char, upright: true, corner: 'narrow' });
        continue;
      }
      if (STANDS_AFTER.has(char)) {
        parts.push({ text: char, upright: true });
        continue;
      }
    }
    if (CARRIED.has(char)) {
      parts.push({ text: char, upright: true, corner: 'square' });
      continue;
    }
    const upright = !LIES_DOWN.has(char) && (allUpright || standsUpright(char));
    if (!upright && last && !last.upright) last.text += char;
    else parts.push({ text: char, upright });
  }
  return parts;
}

/** How many digits a text layer's vertical type sets across its column. */
export const acrossOf = (style: TextStyle) =>
  Math.max(
    0,
    Math.min(
      MAX_ACROSS_DIGITS,
      Math.round(Number(style.acrossDigits ?? 0) || 0),
    ),
  );

/** How far down a column at `px` a part of it takes, `at` set to its font and `spacing` its letters': an upright letter an em, a comma or a full stop half, a sideways run its width. */
export const partAdvance = (
  part: ColumnPart,
  at: Measures,
  px: number,
  spacing: number,
) =>
  part.upright
    ? px * (part.corner === 'narrow' ? 0.5 : 1) + spacing
    : at.measureText(part.text).width;

/**
 * Where a comma's or a full stop's own glyph is set: how far right of the
 * column's middle it starts, and its baseline below the top of its square.
 * A full-width one by its ink, wherever its font has it in the square (the
 * bottom left, or the middle in Traditional Chinese).
 */
export function cornerOf(
  { text, corner }: ColumnPart,
  width: number,
  px: number,
  ink: InkMeasures,
) {
  if (corner === 'narrow') return { x: px / 2 - width, y: px * 0.28 };
  return {
    x: px * 0.45 - (ink.inkRight?.(text, px) ?? px * 0.35),
    y: px * 0.07 + (ink.inkTop?.(text, px) ?? px * 0.24),
  };
}

/** Measures down a column of vertical type at `px`. */
export function columnMeasures(
  at: Measures,
  style: TextStyle,
  px: number,
): Measures {
  const spacing = (px * Number(style.letterSpacing ?? 0)) / 100;
  return {
    measureText(text: string) {
      let width = 0;
      for (const part of columnParts(
        text,
        style.upright === true,
        acrossOf(style),
      )) {
        width += partAdvance(part, at, px, spacing);
      }
      return { width };
    },
  };
}

/** Measures along the way the text runs: across a line, or down a column. */
export const flowMeasures = (at: Measures, style: TextStyle, px: number) =>
  isVertical(style) ? columnMeasures(at, style, px) : at;

/** Line height, per pixel of font size. */
export const lineHeightOf = (props: TextStyle) =>
  Number(props.lineHeight ?? LINE_HEIGHT) || LINE_HEIGHT;

const hasHangul = (text: string) => Array.from(text).some(isHangul);

/** A line's words and the spaces between; words of Korean, Japanese or Chinese in the parts a line may break between. */
export function lineParts(line: string, breaks: LineBreaks): string[] {
  const hangul = hasHangul(line);
  return line.split(BREAKING_SPACES).flatMap((word) => {
    const letters = Array.from(word);
    const places = breakPlaces(letters, breaks, hangul);
    if (!places.length) return word;
    return [0, ...places].map((from, i) =>
      letters.slice(from, places[i]).join(''),
    );
  });
}

/**
 * The lines broken to fit `width`: at spaces and where Korean, Japanese or
 * Chinese may (`breaks`), and inside a word only when the word alone is
 * wider.
 */
export function wrapLines(
  context: Measures,
  lines: string[],
  width: number,
  breaks: LineBreaks = 'words',
): string[] {
  const out: string[] = [];
  const fits = (text: string) => context.measureText(text).width <= width;
  for (const line of lines) {
    let current = '';
    for (const word of lineParts(line, breaks)) {
      const next = current + word;
      if (fits(next)) {
        current = next;
        continue;
      }
      if (current) out.push(current.trimEnd());
      current = current ? word.trimStart() : word;
      // A word wider than the box breaks where it must.
      while (current && !fits(current)) {
        const letters = Array.from(current);
        if (letters.length < 2) break;
        let count = letters.length - 1;
        while (count > 1 && !fits(letters.slice(0, count).join(''))) count -= 1;
        const cut = cutAt(letters, count);
        out.push(letters.slice(0, cut).join(''));
        current = letters.slice(cut).join('');
      }
    }
    out.push(current.trimEnd());
  }
  return out;
}

/** Where a text's Korean breaks, by its values. */
export const breaksOf = (props: { breaks?: unknown }): LineBreaks =>
  props.breaks === 'letters' ? 'letters' : 'words';

/** The lines to draw; none when there is nothing but whitespace. */
export function textLines(props: TextStyle): string[] {
  const content = props.uppercase
    ? String(props.text).toUpperCase()
    : String(props.text);
  return content.trim() ? content.split('\n') : [];
}

/**
 * Whether text is set on a path: in its own box, with a path in it.
 * Text on a path is one line, at its size, along the path.
 */
export const isOnPath = (props: Record<string, unknown>) =>
  props.repeat !== true &&
  props.position === 'free' &&
  Array.isArray(props.path) &&
  props.path.length > 0;

const LINE_HEIGHT = 1.2;
/** Room around the text inside its background box, per pixel of font size. */
export const BOX_PAD = 0.35;

/** The text block at font size `px`: its widest line and its height. */
export function blockSize(
  context: Measures,
  lines: string[],
  px: number,
  lineHeight = LINE_HEIGHT,
) {
  return {
    width: Math.max(...lines.map((line) => context.measureText(line).width)),
    height: px * lineHeight * (lines.length - 1) + px,
  };
}

/**
 * The text block at font size `px` as drawn, wide and tall: lines across
 * and down, or vertical type's columns side by side.
 */
export function blockOf(
  context: Measures,
  props: TextStyle,
  lines: string[],
  px: number,
) {
  const block = blockSize(
    flowMeasures(context, props, px),
    lines,
    px,
    lineHeightOf(props),
  );
  return isVertical(props)
    ? { width: block.height, height: block.width }
    : block;
}

/** The block with its background box, if any, at font size `px`. */
export function framedSize(
  context: Measures,
  props: TextStyle,
  lines: string[],
  px: number,
) {
  const block = blockOf(context, props, lines, px);
  const pad = props.background === 'transparent' ? 0 : px * BOX_PAD * 2;
  return { width: block.width + pad, height: block.height + pad };
}

const REFERENCE_PX = 100;

/**
 * Width / height of the text as drawn in its box, or 0 when there is nothing
 * to measure. The canvas handles keep the box this shape.
 */
export function textAspect(props: Record<string, unknown>): number {
  const style = props as TextStyle;
  const lines = textLines(style);
  // A Google family loads for the next measure; until then the fallback measures.
  void ensureFont(style.font, style.weight, lines.join(''), style.italic);
  // Wrapped text, and text on a path, take the box as it is drawn: any shape.
  if (props.fit === 'wrap' || isOnPath(props)) return 0;
  if (!lines.length) return 0;
  const measurer = measuringContext();
  if (!measurer) return 0;
  const measures = contextMeasurer(measurer, style)(REFERENCE_PX);
  const size = framedSize(measures, style, lines, REFERENCE_PX);
  return size.height > 0 ? size.width / size.height : 0;
}

/**
 * How text wrapped in its box (`fit: 'wrap'`) comes out in `image`, as the
 * worker draws it: the height its lines take with any background box, in
 * 0–1 units of the image, and whether a word wider than the box had to
 * break. For vertical type, whose columns run across the box, the height
 * is the box's times how much wider than it the columns are. `null` when
 * the text is not wrapped or can't be measured here.
 */
export function wrappedTextFit(
  props: Record<string, unknown>,
  image: Size,
): { height: number; broken: boolean } | null {
  if (props.repeat === true || props.position !== 'free') return null;
  if (props.fit !== 'wrap' || isOnPath(props)) return null;
  // In a shape or on into more boxes, letters left over are overset instead.
  if (
    (Array.isArray(props.areaPath) && props.areaPath.length > 0) ||
    (Array.isArray(props.frames) && props.frames.length > 0)
  ) {
    return null;
  }
  const style = props as TextStyle;
  const lines = textLines(style);
  if (!lines.length) return null;
  const measurer = measuringContext();
  if (!measurer) return null;
  const placement = props.placement as Placement;
  const px = (Math.min(image.width, image.height) * Number(props.size)) / 100;
  const pad = style.background === 'transparent' ? 0 : px * BOX_PAD;
  const vertical = isVertical(style);
  const boxWidth = placement.width * image.width;
  const boxHeight = placement.height * image.height;
  const width = (vertical ? boxHeight : boxWidth) - pad * 2;
  const along = flowMeasures(contextMeasurer(measurer, style)(px), style, px);
  const broken = lines.some((line) =>
    lineParts(line, breaksOf(props)).some(
      (word) => word.trim() && along.measureText(word).width > width,
    ),
  );
  const wrapped = wrapLines(along, lines, width, breaksOf(props));
  const block = blockSize(along, wrapped, px, lineHeightOf(style));
  if (vertical) {
    const need = (block.height + pad * 2) / Math.max(1e-9, boxWidth);
    return { height: placement.height * need, broken };
  }
  return { height: (block.height + pad * 2) / image.height, broken };
}

/**
 * The box text in a fixed spot (e.g. bottom right) is drawn in, in 0–1 units
 * of `image`, as `free` placement would draw it: the same size and place.
 * `null` when there is nothing to measure. Lets such text be dragged: it
 * then becomes free, starting where it was.
 */
export function anchoredBox(
  props: Record<string, unknown>,
  image: Size,
): Placement | null {
  const style = props as TextStyle;
  const lines = textLines(style);
  if (!lines.length) return null;
  if (props.repeat === true || props.position === 'free') return null;
  const measurer = measuringContext();
  if (!measurer) return null;
  const { width, height } = image;
  const short = Math.min(width, height);
  const px = (short * Number(props.size)) / 100;
  const scale = px / REFERENCE_PX;
  const measures = contextMeasurer(measurer, style)(REFERENCE_PX);
  const measured = blockOf(measures, style, lines, REFERENCE_PX);
  const block = {
    width: measured.width * scale,
    height: measured.height * scale,
  };
  const pad = style.background === 'transparent' ? 0 : px * BOX_PAD;
  const position = String(props.position);
  const [row, column] = position.includes('-')
    ? position.split('-')
    : ['top', 'bottom'].includes(position)
      ? [position, 'center']
      : ['middle', position];
  const margin = (short * Number(props.margin)) / 100;
  const left =
    column === 'left'
      ? margin
      : column === 'right'
        ? width - margin - block.width
        : (width - block.width) / 2;
  const top =
    row === 'top'
      ? margin
      : row === 'bottom'
        ? height - margin - block.height
        : (height - block.height) / 2;
  return {
    x: (left - pad) / width,
    y: (top - pad) / height,
    width: (block.width + pad * 2) / width,
    height: (block.height + pad * 2) / height,
    rotation: 0,
  };
}
