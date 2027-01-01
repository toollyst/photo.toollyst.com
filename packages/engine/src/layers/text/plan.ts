import { walkPath } from '../../core/path/path-walk';
import type { PathData } from '../../core/path/vector-path';
import { envelopeMap, meshCorners } from '../../core/place/envelope';
import { placementBox } from '../../core/place/geometry';
import { placementLinear } from '../../core/place/placement';
import {
  type WarpMap,
  type WarpStyle,
  warpMap,
} from '../../core/place/warp-styles';
import {
  clustersOf,
  type Direction,
  isComplex,
  isCursive,
  JOINER,
  joinBetween,
  levelsOf,
  readsFromRight,
  visualOrder,
} from '../../core/text/scripts';
import type { Placement, Rect, Size, WarpMesh } from '../../core/types';
import type { WrapObject } from '../../schema';
import {
  type FlowFrame,
  type FlowSlot,
  flowCursor,
  flowFrames,
  inFirstFrame,
  isEndless,
  isFlowed,
} from './flow';
import {
  acrossOf,
  BOX_PAD,
  blockOf,
  blockSize,
  breaksOf,
  columnParts,
  cornerOf,
  flowMeasures,
  framedSize,
  type InkMeasures,
  isOnPath,
  isVertical,
  lineHeightOf,
  type Measures,
  partAdvance,
  textLines,
  wrapLines,
} from './layout';
import {
  compose,
  fromRight,
  isRich,
  type Linear,
  type LineRoom,
  layoutRich,
  type RichLayout,
  type RichLine,
  type RichPiece,
  type RichText,
  richText,
  shownText,
  styleMeasures,
  unitsOf,
} from './rich';
import { wrapShapes } from './wrap';

/*
 * Where text goes, as the worker draws it: the one layout both the drawing
 * and the outlines (Convert text to shapes, SVG, PDF) follow. Widths come
 * from `measure`, a canvas set to the font or the font file's own advances.
 *
 * Plain lines are drawn a line at a time from their top. Vertical type and
 * text on a path are drawn in pieces, each from its baseline and turned on
 * its own (a sideways run, a letter along the curve). A warp then bends
 * the whole block, its box behind it too.
 */

/** A line of text: `x` where it lines up by its align, `y` its top. */
export type PlannedLine = { text: string; x: number; y: number };

/** A linear map, as canvas a b c d: where the letters' x (along the baseline) and y (down) go. */
export type { Linear };

/**
 * Some letters drawn from (x, y) on their baseline, their space mapped by
 * `m`; in style `s` of the plan's `styles` when the text has styled ranges.
 */
export type PlannedPiece = {
  text: string;
  x: number;
  y: number;
  m: Linear;
  s?: number;
  /** It runs from the right: its marks are mirrored, and it ends at x. */
  rtl?: true;
};

/** A style of letters: the values that set its font, its size and color. */
export type PlannedStyle = {
  props: Record<string, unknown>;
  px: number;
  color: string;
};

/** An underline or a strikethrough: a bar in a style's color, unturned in the plan's units. */
export type PlannedRule = {
  x: number;
  y: number;
  width: number;
  height: number;
  s: number;
};

/** Some letters of one style on a row, `at` so far along it. */
export type RowPart = Pick<
  RichPiece,
  | 'text'
  | 'at'
  | 'width'
  | 'tracking'
  | 'squeeze'
  | 'hyphen'
  | 'tab'
  | 'level'
  | 'joined'
  | 'starts'
> & { s?: number };

/**
 * One line of letters (a column, a letter on a path) as it stands: what a
 * caret needs, and nothing the drawing does. `m` takes how far along it and
 * how far down to the plan's units, from (x, y).
 */
export type PlannedRow = {
  parts: RowPart[];
  x: number;
  y: number;
  m: Linear;
  /** How far its letters reach above y and below it. */
  up: number;
  down: number;
  /** How far along the column it is in it starts. */
  lead: number;
  /** It starts a paragraph. */
  first: boolean;
  /** Left out: past the path's end, or with no box left. */
  hidden?: true;
};

export type TextPlan = {
  /** Where each row of letters is, in the order they are read. */
  rows: PlannedRow[];
  /** The text is set around (cx, cy), turned by `angle` (radians). */
  cx: number;
  cy: number;
  angle: number;
  /** Font size, in pixels. */
  px: number;
  align: 'left' | 'center' | 'right';
  /** Plain lines; none when the text is drawn in `pieces`. */
  lines: PlannedLine[];
  /** Vertical type and text on a path, piece by piece; null for plain lines. */
  pieces: PlannedPiece[] | null;
  /** The box drawn behind the text, in the same units, when it has one. */
  background: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  } | null;
  /** The text's block with its box behind, if any: what a warp bends. */
  block: Rect;
  /** The warp bending the block: 0–1 of `block` to where it lands. */
  warp: WarpMap | null;
  /** Letters past the end of the path, left out. */
  hidden: number;
  /** Text with styled ranges: its styles, by the pieces' `s`. */
  styles?: PlannedStyle[];
  /** Underlines and strikethroughs. */
  rules?: PlannedRule[];
  /** Styled text wrapped in its box: a word wider than the box had to break. */
  broken?: boolean;
};

type Props = Record<string, unknown>;
type Style = Parameters<typeof textLines>[0];

/**
 * Measures at a font size: what `measureText` gives, with the letter
 * spacing. `baseline` is how far below the top of a line its baseline
 * sits, as the drawing sets it (else 0.8 of the size).
 */
export type Measurer = ((px: number) => Measures) &
  InkMeasures & {
    baseline?: (px: number) => number | null;
    /** Measures in a style's font: the layer's values with a run's. */
    styled?: (props: Record<string, unknown>) => Measurer;
  };

const UPRIGHT: Linear = [1, 0, 0, 1];
/** A quarter turn clockwise: letters lie with their tops to the right. */
const SIDEWAYS: Linear = [0, 1, -1, 0];

/** The box behind a block whose rect is `block`. */
function backgroundOf(
  props: Props,
  block: Rect,
  px: number,
): TextPlan['background'] {
  if (props.background === 'transparent') return null;
  const pad = px * BOX_PAD;
  return {
    x: block.x - pad,
    y: block.y - pad,
    width: block.width + pad * 2,
    height: block.height + pad * 2,
    radius: px * 0.25,
  };
}

const lineAt = (lines: string[], x: number, y: number, step: number) =>
  lines.map((text, i) => ({ text, x, y: y + i * step }));

/** Where a block of `width` lines up at `x` by `align`: its left edge. */
const leftOf = (align: TextPlan['align'], x: number, width: number) =>
  align === 'left' ? x : align === 'right' ? x - width : x - width / 2;

/**
 * Letter spacing comes after a line's last letter too: how much before the
 * line the ink ends, so by how much a line set to the right goes on, and
 * a centered one by half.
 */
const trailOf = (props: Props, px: number) =>
  (px * Number(props.letterSpacing ?? 0)) / 100;

/**
 * Where a block filling its box (`box` wide and tall, at font size `px`)
 * sits along it: by an Align asked for, at its start or its end
 * (vertical type: its top or bottom), else in the middle (RT-24).
 */
function filledRect(
  props: Props,
  box: { width: number; height: number },
  block: { width: number; height: number },
  px: number,
): Rect {
  const pad = props.background === 'transparent' ? 0 : px * BOX_PAD;
  const way =
    props.align === 'left' || props.align === 'justify'
      ? 'left'
      : props.align === 'right' || props.align === 'justify-right'
        ? 'right'
        : 'center';
  const trail = isVertical(props) ? 0 : trailOf(props, px);
  const along = (room: number, size: number) =>
    way === 'left'
      ? -room / 2 + pad
      : way === 'right'
        ? room / 2 - pad - size + trail
        : (trail - size) / 2;
  return isVertical(props)
    ? { x: -block.width / 2, y: along(box.height, block.height), ...block }
    : { x: along(box.width, block.width), y: -block.height / 2, ...block };
}

/**
 * Vertical type: columns right to left from `right`, each from `top` and
 * lined up down `length` by `align` (left is the top, right the bottom).
 * Upright letters are centered in their column; sideways runs lie on it.
 */
function columnPieces(
  props: Props,
  measure: Measurer,
  columns: string[],
  px: number,
  at: { right: number; top: number; length: number },
  align: TextPlan['align'],
): PlannedPiece[] {
  const measures = measure(px);
  const along = flowMeasures(measures, props as Style, px);
  const spacing = (px * Number(props.letterSpacing ?? 0)) / 100;
  const down = measure.baseline?.(px) ?? px * 0.8;
  const step = px * lineHeightOf(props as Style);
  const pieces: PlannedPiece[] = [];
  columns.forEach((column, index) => {
    const middle = at.right - px / 2 - index * step;
    const length = along.measureText(column).width;
    let y =
      at.top +
      (align === 'left'
        ? 0
        : align === 'right'
          ? at.length - length
          : (at.length - length) / 2);
    for (const part of columnParts(
      column,
      props.upright === true,
      acrossOf(props as Style),
    )) {
      if (part.upright) {
        const width = measures.measureText(part.text).width - spacing;
        // Tate-chu-yoko: the digits across the column, narrowed to an em.
        const k = part.across ? Math.min(1, px / Math.max(width, 1e-9)) : 1;
        const corner = part.corner && cornerOf(part, width, px, measure);
        pieces.push({
          text: part.text,
          x: middle + (corner ? corner.x : (-width * k) / 2),
          y: y + (corner ? corner.y : down),
          m: k === 1 ? UPRIGHT : [k, 0, 0, 1],
        });
      } else {
        // Turned, its em lies across the column: centered there.
        pieces.push({
          text: part.text,
          x: middle - down + px / 2,
          y,
          m: SIDEWAYS,
        });
      }
      y += partAdvance(part, measures, px, spacing);
    }
  });
  return pieces;
}

/** How letters stand on a path, as Illustrator's path effects. */
export const PATH_EFFECTS = [
  'rainbow',
  'skew',
  'ribbon',
  'stair',
  'gravity',
] as const;

/** The letters' space on a path running at `angle`: x along it, y down from it. */
function pathLinear(
  effect: unknown,
  angle: number,
  away: { x: number; y: number } | null,
): Linear {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Steeper than this, slanted letters would grow without end.
  const tan = Math.tan(Math.max(-1.4, Math.min(1.4, Math.atan(sin / cos))));
  const sign = cos < 0 ? -1 : 1;
  switch (effect) {
    case 'skew':
      // Upright sides, the baseline along the path.
      return [sign, sign * tan, 0, sign];
    case 'ribbon':
      // Level tops and bottoms, the sides across the path.
      return [sign, 0, -sign * tan, sign];
    case 'stair':
      return UPRIGHT;
    case 'gravity': {
      if (away) {
        // Sides in line with the path's middle, tops away from it.
        let dx = -away.x;
        let dy = -away.y;
        // Read along the path: on its other side, tops toward the middle.
        if (dy * cos - dx * sin < 0) {
          dx = -dx;
          dy = -dy;
        }
        return [dy, -dx, dx, dy];
      }
      return [cos, sin, -sin, cos];
    }
    default:
      return [cos, sin, -sin, cos];
  }
}

/** A letter on a path: its middle along the text, its width and its run. */
type PathLetter = {
  /** As it is in the text, and as it is drawn. */
  char: string;
  shown: string;
  mid: number;
  width: number;
  run: PathRun;
  rtl?: true;
};

/**
 * The letters of a text that joins, clusters or runs from the right, each
 * where it stands along the path's line: its clusters whole, joined ones
 * in the shapes they have together. In the order they are read.
 */
function pathClusters(
  runs: readonly PathRun[],
  direction: Direction,
): { letters: PathLetter[]; total: number; base: number } {
  const whole = runs.map(({ text }) => text).join('');
  const { base, levels } = levelsOf(whole, direction);
  const clusters = runs.flatMap((run) =>
    clustersOf(run.text).map((char) => ({ char, run })),
  );
  let at = 0;
  const found = clusters.map(({ char, run }, i) => {
    const level = levels[at] ?? base;
    at += Array.from(char).length;
    const back = !!i && joinBetween(clusters[i - 1].char, char);
    const on =
      i + 1 < clusters.length && joinBetween(char, clusters[i + 1].char);
    const shown = `${back ? JOINER : ''}${char}${on ? JOINER : ''}`;
    return {
      char,
      shown,
      run,
      level,
      advance: run.measures.measureText(shown).width,
    };
  });
  const mids: number[] = [];
  let total = 0;
  for (const index of visualOrder(found.map(({ level }) => level))) {
    const { advance, run } = found[index];
    mids[index] = total + (advance - run.spacing) / 2;
    total += advance;
  }
  return {
    letters: found.map(({ char, shown, run, level, advance }, i) => ({
      char,
      shown,
      run,
      mid: mids[i],
      width: advance - run.spacing,
      ...(level % 2 ? { rtl: true as const } : {}),
    })),
    total,
    base,
  };
}

/** Letters of one style along a path, with their measures and how far up they stand. */
type PathRun = {
  text: string;
  /** Its style, for text with styled ranges. */
  s?: number;
  measures: Measures;
  spacing: number;
  /** How far up its letters stand off the path, in pixels. */
  shift: number;
  /** Its letters' own space: stretched, slanted. */
  linear: Linear;
  /** Each letter turned about its middle, radians counterclockwise. */
  turn?: number;
  /** Its letters' size, in pixels. */
  size?: number;
  /** Its letters moved along the path, in pixels; the rest stay. */
  nudge?: number;
};

const NO_ROW: PlannedRow = {
  parts: [],
  x: 0,
  y: 0,
  m: [1, 0, 0, 1],
  up: 0,
  down: 0,
  lead: 0,
  first: false,
};

/** Text set along its path, one letter at a time, in its box. */
function planOnPath(
  props: Props,
  image: Size,
  measure: Measurer,
  lines: string[],
  rich: RichText | null,
): TextPlan | null {
  const box = placementBox(props.placement as never, image);
  const px = (Math.min(image.width, image.height) * Number(props.size)) / 100;
  const walk = walkPath(props.path as PathData, (point) => ({
    x: (point.x - 0.5) * box.width,
    y: (point.y - 0.5) * box.height,
  }));
  if (!walk || !(px > 0)) return null;
  let runs: PathRun[];
  if (rich) {
    // Along the path, as one line: across, whatever its direction.
    const flat = { ...props, orientation: 'horizontal' };
    const measures = styleMeasures(rich, flat, px, measure, measure.styled);
    const spans = rich.paragraphs.flatMap((paragraph, index) => {
      const before = rich.paragraphs[index - 1]?.spans.at(-1)?.style;
      return index && before !== undefined
        ? [{ text: ' ', style: before }, ...paragraph.spans]
        : paragraph.spans;
    });
    runs = spans.map((span) => {
      const style = rich.styles[span.style];
      const size = px * style.scale;
      return {
        text: span.text,
        s: span.style,
        measures: measures(span.style),
        spacing:
          (size * Number(style.props.letterSpacing ?? 0) * style.stretch) / 100,
        shift: px * style.rise,
        linear: style.linear,
        size,
        ...(style.turn ? { turn: style.turn } : {}),
        ...(style.nudge ? { nudge: px * style.nudge } : {}),
      };
    });
  } else {
    runs = [
      {
        text: lines.join(' '),
        measures: measure(px),
        spacing: (px * Number(props.letterSpacing ?? 0)) / 100,
        shift: (px * Number(props.baselineShift ?? 0)) / 100,
        linear: UPRIGHT,
      },
    ];
  }
  let letters: PathLetter[] = [];
  let offset = 0;
  let fromTheRight = false;
  const whole = runs.map(({ text }) => text).join('');
  const complex = isComplex(whole) || readsFromRight(whole);
  if (complex) {
    const set = pathClusters(runs, (props.direction as Direction) || 'auto');
    letters = set.letters;
    offset = set.total;
    fromTheRight = set.base === 1;
  }
  for (const run of complex ? [] : runs) {
    let prefix = '';
    for (const char of Array.from(run.text)) {
      prefix += char;
      const advance = run.measures.measureText(char).width;
      const width = advance - run.spacing;
      const mid =
        offset + run.measures.measureText(prefix).width - advance + width / 2;
      letters.push({ char, shown: char, mid, width, run });
    }
    offset += run.measures.measureText(run.text).width;
  }
  const total = offset - (runs.at(-1)?.spacing ?? 0);
  const { length } = walk;
  const from = (length * Number(props.pathStart ?? 0)) / 100;
  // Around a closed path the text runs on past its start, as in
  // Illustrator: the whole loop is room, and it ends where it began.
  const room = walk.closed ? length : length - from;
  const end = from + room;
  const align: TextPlan['align'] =
    props.align === 'right' || props.align === 'center'
      ? props.align
      : fromTheRight && props.align !== 'left'
        ? 'right'
        : 'left';
  // Too long to fit sets it from the start; what runs past the end is left out.
  const start =
    total > room || align === 'left'
      ? from
      : align === 'right'
        ? end - total
        : from + (room - total) / 2;
  const flip = props.pathFlip === true;
  const at = (distance: number) => {
    if (!flip) return walk.at(distance);
    const point = walk.at(length - distance);
    return { ...point, angle: point.angle + Math.PI };
  };
  // The middle of the path's points, for letters that stand toward it.
  let middle: { x: number; y: number } | null = null;
  if (props.pathEffect === 'gravity') {
    let x = 0;
    let y = 0;
    const count = 64;
    for (let i = 0; i < count; i++) {
      const point = walk.at((length * i) / count);
      x += point.x / count;
      y += point.y / count;
    }
    middle = { x, y };
  }
  const pieces: PlannedPiece[] = [];
  const rows: PlannedRow[] = [];
  let hidden = 0;
  for (const { char, shown, width, run, mid: along, rtl } of letters) {
    const mid = start + along;
    const blank = /\s/.test(char);
    const parts = [
      {
        text: char,
        at: 0,
        width: width + run.spacing,
        s: run.s,
        ...(rtl ? { level: 1 } : {}),
      },
    ];
    // A letter whose middle is off the path is not drawn, nor one that would
    // run into the first of a loop.
    const past = walk.closed ? mid + width / 2 : mid;
    if (mid < from - 1e-6 || past > end + 1e-6) {
      if (!blank) hidden += 1;
      rows.push({ ...NO_ROW, parts, hidden: true });
      continue;
    }
    const point = at(mid);
    const size = run.size ?? px;
    const cos = Math.cos(point.angle);
    const sin = Math.sin(point.angle);
    rows.push({
      ...NO_ROW,
      parts,
      x: point.x - (cos * width) / 2 + sin * run.shift,
      y: point.y - (sin * width) / 2 - cos * run.shift,
      m: [cos, sin, -sin, cos],
      up: size * 0.8,
      down: size * 0.2,
    });
    if (blank) continue;
    let away: { x: number; y: number } | null = null;
    if (middle) {
      const dx = point.x - middle.x;
      const dy = point.y - middle.y;
      const reach = Math.hypot(dx, dy);
      if (reach > 1e-9) away = { x: dx / reach, y: dy / reach };
    }
    const m = pathLinear(props.pathEffect, point.angle, away);
    const { shift } = run;
    const nudge = run.nudge ?? 0;
    // From the letter's middle on the path back to where its baseline starts, raised by the shift.
    const letter: PlannedPiece = {
      text: shown,
      x: point.x - m[0] * (width / 2 - nudge) - m[2] * shift,
      y: point.y - m[1] * (width / 2 - nudge) - m[3] * shift,
      m: run.linear === UPRIGHT ? m : compose(m, run.linear),
      ...(run.s !== undefined ? { s: run.s } : {}),
      ...(rtl ? { rtl } : {}),
    };
    pieces.push(
      run.turn
        ? turnedAbout(letter, run.turn, {
            x: width / 2 / (run.linear[0] || 1),
            y: -(run.size ?? px) * LETTER_MIDDLE,
          })
        : letter,
    );
  }
  return {
    cx: box.cx,
    cy: box.cy,
    angle: box.angle,
    px,
    align,
    lines: [],
    pieces,
    background: null,
    block: {
      x: -box.width / 2,
      y: -box.height / 2,
      width: box.width,
      height: box.height,
    },
    warp: null,
    hidden,
    rows,
    ...(rich ? { styles: plannedStyles(rich, px) } : {}),
  };
}

/** A styled text's styles at text size `px`, as the drawing sets them. */
const plannedStyles = (rich: RichText, px: number): PlannedStyle[] =>
  rich.styles.map((style) => ({
    props: style.props,
    px: px * style.scale,
    color: style.color,
  }));

/** The warp a text layer's values ask for, over `block`; null for none. */
function warpOf(props: Props, block: Rect): WarpMap | null {
  const style = props.warp;
  if (typeof style !== 'string' || style === 'none') return null;
  if (!(block.width > 0 && block.height > 0)) return null;
  if (style === 'mesh' || style === 'perspective') {
    const mesh = props.warpMesh as WarpMesh | undefined;
    if (!mesh) return null;
    return envelopeMap(
      style === 'mesh' ? { mesh } : { corners: meshCorners(mesh) ?? [] },
      block.width / block.height,
    );
  }
  const bend = Number(props.warpBend ?? 0);
  const horizontal = Number(props.warpHorizontal ?? 0);
  const vertical = Number(props.warpVertical ?? 0);
  if (!bend && !horizontal && !vertical) return null;
  return warpMap(style as WarpStyle, bend, {
    horizontal,
    vertical,
    axis: props.warpAxis === 'vertical' ? 'vertical' : 'horizontal',
    aspect: block.width / block.height,
  });
}

/** A point of the plan's units where the plan's warp takes it. */
export function warpPoint(
  plan: Pick<TextPlan, 'warp' | 'block'>,
): ((x: number, y: number) => [number, number]) | null {
  const { warp, block } = plan;
  if (!warp) return null;
  return (x, y) => {
    const [s, t] = warp(
      (x - block.x) / block.width,
      (y - block.y) / block.height,
    );
    return [block.x + s * block.width, block.y + t * block.height];
  };
}

/** The plan of lines or columns whose block is `rect`, with its box behind and warp. */
function finish(
  props: Props,
  measure: Measurer,
  plan: {
    cx: number;
    cy: number;
    angle: number;
    px: number;
    align: TextPlan['align'];
    lines: PlainLine[];
    rect: Rect;
  },
): TextPlan {
  const { px, align, rect } = plan;
  const lines = plan.lines.map(({ text }) => text);
  const vertical = isVertical(props);
  const background = backgroundOf(props, rect, px);
  const block = background
    ? {
        x: background.x,
        y: background.y,
        width: background.width,
        height: background.height,
      }
    : rect;
  const x =
    align === 'left'
      ? rect.x
      : align === 'right'
        ? rect.x + rect.width
        : rect.x + rect.width / 2;
  return {
    cx: plan.cx,
    cy: plan.cy,
    angle: plan.angle,
    px,
    align,
    lines: vertical
      ? []
      : lineAt(lines, x, rect.y, px * lineHeightOf(props as Style)),
    pieces: vertical
      ? columnPieces(
          props,
          measure,
          lines,
          px,
          { right: rect.x + rect.width, top: rect.y, length: rect.height },
          align,
        )
      : null,
    background,
    block,
    warp: warpOf(props, block),
    hidden: 0,
    rows: plainRows(props, measure(px), plan.lines, { px, align, rect }),
  };
}

/** A plain line, and whether it starts a paragraph. */
type PlainLine = { text: string; first: boolean };

const paragraphs = (lines: string[]): PlainLine[] =>
  lines.map((text) => ({ text, first: true }));

/** Plain lines or columns in `rect` as rows, each lined up in it by `align`. */
function plainRows(
  props: Props,
  measures: Measures,
  lines: PlainLine[],
  { px, align, rect }: { px: number; align: TextPlan['align']; rect: Rect },
): PlannedRow[] {
  const vertical = isVertical(props);
  const along = flowMeasures(measures, props as Style, px);
  const room = vertical ? rect.height : rect.width;
  const step = px * lineHeightOf(props as Style);
  return lines.map(({ text, first }, index) => {
    const { width } = along.measureText(text);
    const lead =
      align === 'left'
        ? 0
        : align === 'right'
          ? room - width
          : (room - width) / 2;
    return {
      parts: text ? [{ text, at: 0, width }] : [],
      ...(vertical
        ? {
            x: rect.x + rect.width - px / 2 - index * step,
            y: rect.y + lead,
            m: SIDEWAYS,
            up: px / 2,
            down: px / 2,
          }
        : {
            x: rect.x + lead,
            y: rect.y + index * step,
            m: UPRIGHT,
            up: 0,
            down: px,
          }),
      lead,
      first,
    };
  });
}

/** A line of styled letters as a row of the block whose rect is `rect`. */
function richRow(line: RichLine, rect: Rect, vertical: boolean): PlannedRow {
  return {
    parts: line.pieces.map(({ style, ...piece }) => ({ ...piece, s: style })),
    ...(vertical
      ? {
          x: rect.x + rect.width - line.across,
          y: rect.y + line.start,
          m: SIDEWAYS,
          up: line.size / 2,
          down: line.size / 2,
        }
      : {
          x: rect.x + line.start,
          y: rect.y + line.across,
          m: UPRIGHT,
          up: line.rise,
          down: line.size - line.rise,
        }),
    lead: line.start,
    first: line.first,
  };
}

/** Under the baseline, an underline; through the letters' middle, a strikethrough: shares of the size. */
const UNDERLINE = 0.1;
const STRIKE = 0.3;
const RULE = 0.06;

/** A styled layout drawn from `rect` (its block in the plan's units): pieces and rules. */
function richPieces(
  rich: RichText,
  props: Props,
  layout: RichLayout,
  rect: Rect,
  px: number,
  measure: Measurer,
): { pieces: PlannedPiece[]; rules: PlannedRule[] } {
  const pieces: PlannedPiece[] = [];
  const rules: PlannedRule[] = [];
  const vertical = isVertical(props);
  const along = styleMeasures(rich, props, px, measure, measure.styled);
  for (const line of layout.lines) {
    for (const piece of line.pieces) {
      const style = rich.styles[piece.style];
      const size = px * style.scale;
      const rise = px * style.rise;
      const s = piece.style;
      const blank = !piece.text.trim();
      if (!vertical) {
        const set = rect.x + line.start + piece.at;
        const back = fromRight(piece);
        const way = back ? { rtl: true as const } : {};
        const wide = (text: string) => along(s).measureText(text).width;
        // Touch Type moves the letters, not their underline or leader.
        const x =
          set +
          px * style.nudge -
          (piece.pull ?? 0) +
          (back ? (piece.after ?? 0) : 0);
        const y = rect.y + line.across - rise;
        if (!blank && style.turn) {
          // Turned letters, each about its own middle.
          const own = (measure.styled?.(style.props) ?? measure)(size);
          const spacing = (size * Number(style.props.letterSpacing ?? 0)) / 100;
          const units = unitsOf(piece, wide);
          const whole = units[units.length - 1]?.to ?? 0;
          for (const { text, from, to } of units) {
            if (!text.trim()) continue;
            const at = back ? whole - to : from;
            const width = own.measureText(text).width - spacing;
            pieces.push(
              turnedAbout(
                { text, x: x + at, y, m: style.linear, s, ...way },
                style.turn,
                { x: width / 2, y: -size * LETTER_MIDDLE },
              ),
            );
          }
        } else if (!blank && (piece.tracking || piece.squeeze)) {
          // Justified with room between letters or narrower letters: each
          // letter where its spacing puts it, as wide as it is scaled.
          const k = piece.squeeze ?? 1;
          const m = compose([k, 0, 0, 1], style.linear);
          // Joined letters stay one: nothing is added between them.
          const units = isCursive(piece.text)
            ? [{ text: shownText(piece), from: 0, to: wide(shownText(piece)) }]
            : unitsOf(piece, wide);
          const whole = units[units.length - 1]?.to ?? 0;
          units.forEach(({ text, from, to }, index) => {
            const nth = back ? units.length - 1 - index : index;
            const at =
              (back ? whole - to : from) * k + nth * (piece.tracking ?? 0);
            if (text.trim()) pieces.push({ text, x: x + at, y, m, s, ...way });
          });
        } else if (!blank) {
          pieces.push({
            text: shownText(piece),
            x,
            y,
            m: style.linear,
            s,
            ...way,
          });
        }
        if (piece.leader) {
          // A tab's leader: as many as fill its room, ending at the letters after it.
          const each = along(s).measureText(piece.leader).width;
          const count = each > 0 ? Math.floor(piece.width / each + 1e-6) : 0;
          if (count > 0) {
            pieces.push({
              text: piece.leader.repeat(count),
              x: set + piece.width - count * each,
              y,
              m: style.linear,
              s,
            });
          }
        }
        const bar = (at: number) =>
          rules.push({
            x: set,
            y: y + at - (size * RULE) / 2,
            width: piece.width,
            height: size * RULE,
            s,
          });
        if (style.underline) bar(size * UNDERLINE);
        if (style.strikethrough) bar(-size * STRIKE);
        continue;
      }
      // Vertical type: its column's middle, the letters down it.
      const middle = rect.x + rect.width - line.across + rise;
      const top = rect.y + line.start + piece.at;
      const own = (measure.styled?.(style.props) ?? measure)(size);
      const down =
        (measure.styled?.(style.props) ?? measure).baseline?.(size) ??
        size * 0.8;
      const spacing = (size * Number(style.props.letterSpacing ?? 0)) / 100;
      // Touch Type moves the letters down the column, not their rule.
      let y = top + px * style.nudge - (piece.pull ?? 0);
      if (!blank) {
        for (const part of columnParts(
          shownText(piece),
          style.props.upright === true,
          acrossOf(style.props as Style),
        )) {
          if (part.upright) {
            const width =
              (own.measureText(part.text).width - spacing) * style.linear[0];
            // Tate-chu-yoko: the digits across the column, narrowed to an em.
            const k = part.across
              ? Math.min(1, size / Math.max(width, 1e-9))
              : 1;
            const [a, b, c, d] = style.linear;
            const corner =
              part.corner &&
              cornerOf(
                part,
                width,
                size,
                measure.styled?.(style.props) ?? measure,
              );
            pieces.push({
              text: part.text,
              x: middle + (corner ? corner.x : (-width * k) / 2),
              y: y + (corner ? corner.y : down) * style.linear[3],
              m: k === 1 ? style.linear : [a * k, b * k, c, d],
              s,
            });
          } else {
            // Turned, its em lies across the column: centered there.
            pieces.push({
              text: part.text,
              x: middle - down + size / 2,
              y,
              m: compose(SIDEWAYS, style.linear),
              s,
            });
          }
          y +=
            partAdvance(part, own, size, spacing) * style.stretch +
            (piece.tracking ?? 0);
        }
      }
      const bar = (at: number) =>
        rules.push({
          x: middle + at - (size * RULE) / 2,
          y: top,
          width: size * RULE,
          height: piece.width,
          s,
        });
      if (style.underline) bar(size / 2 + size * UNDERLINE);
      if (style.strikethrough) bar(0);
    }
  }
  return { pieces, rules };
}

/**
 * Text with styled ranges or justified lines, laid out in `image` as
 * plain text is: wrapped in its box, filling it, or in a fixed spot.
 */
function planRich(
  props: Props,
  image: Size,
  measure: Measurer,
  rich: RichText,
): TextPlan | null {
  const { width, height } = image;
  const short = Math.min(width, height);
  const vertical = isVertical(props);
  const auto = (otherwise: 'left' | 'center' | 'right') =>
    vertical ? 'left' : otherwise;
  const baseline = (style: number, size: number) =>
    (measure.styled?.(rich.styles[style].props) ?? measure).baseline?.(size) ??
    size * 0.8;
  const layoutAt = (
    px: number,
    wrap: number | null,
    align: 'left' | 'center' | 'right',
  ) =>
    layoutRich(
      rich,
      props,
      px,
      styleMeasures(rich, props, px, measure, measure.styled),
      wrap,
      align,
      baseline,
    );
  /** The block wide and tall: lines across and down, or columns side by side. */
  const sizeOf = (layout: RichLayout) =>
    vertical
      ? { width: layout.height, height: layout.width }
      : { width: layout.width, height: layout.height };
  const padOf = (px: number) =>
    props.background === 'transparent' ? 0 : px * BOX_PAD;
  let px: number;
  let layout: RichLayout;
  let rect: Rect;
  let turned = { cx: 0, cy: 0, angle: 0 };
  let align: TextPlan['align'];
  if (props.position === 'free') {
    const box = placementBox(props.placement as never, image);
    turned = { cx: box.cx, cy: box.cy, angle: box.angle };
    if (props.fit === 'wrap') {
      // A paragraph: its size set, its lines broken at the box's width
      // (vertical type: its columns at the box's height).
      px = (short * Number(props.size)) / 100;
      const pad = padOf(px);
      align = auto('left');
      layout = layoutAt(
        px,
        (vertical ? box.height : box.width) - pad * 2,
        align,
      );
      const block = sizeOf(layout);
      rect = vertical
        ? {
            x: box.width / 2 - pad - block.width,
            y: -box.height / 2 + pad + layout.offset,
            ...block,
          }
        : {
            x: -box.width / 2 + pad + layout.offset,
            y: -box.height / 2 + pad,
            ...block,
          };
    } else {
      // The text fills its box whole, like a picture, and turns with it.
      const reference = 100;
      align = auto('center');
      const measured = sizeOf(layoutAt(reference, null, align));
      const pad = padOf(reference) * 2;
      px =
        reference *
        Math.min(
          box.width / (measured.width + pad),
          box.height / (measured.height + pad),
        );
      if (!(px > 0) || !Number.isFinite(px)) return null;
      layout = layoutAt(px, null, align);
      rect = filledRect(props, box, sizeOf(layout), px);
    }
  } else {
    px = (short * Number(props.size)) / 100;
    const position = String(props.position);
    const [row, column] = position.includes('-')
      ? position.split('-')
      : ['top', 'bottom'].includes(position)
        ? [position, 'center']
        : ['middle', position];
    align = auto(
      column === 'left' ? 'left' : column === 'right' ? 'right' : 'center',
    );
    layout = layoutAt(px, null, align);
    const block = sizeOf(layout);
    const margin = (short * Number(props.margin)) / 100;
    const trail = vertical ? 0 : trailOf(props, px);
    rect = {
      x:
        column === 'left'
          ? margin
          : column === 'right'
            ? width - margin - block.width + trail
            : (width - block.width + trail) / 2,
      y:
        row === 'top'
          ? margin
          : row === 'bottom'
            ? height - margin - block.height
            : (height - block.height) / 2,
      ...block,
    };
  }
  const { pieces, rules } = richPieces(rich, props, layout, rect, px, measure);
  const background = backgroundOf(props, rect, px);
  const block = background
    ? {
        x: background.x,
        y: background.y,
        width: background.width,
        height: background.height,
      }
    : rect;
  return {
    ...turned,
    px,
    align,
    lines: [],
    pieces,
    background,
    block,
    warp: warpOf(props, block),
    hidden: 0,
    rows: layout.lines.map((line) => richRow(line, rect, vertical)),
    styles: plannedStyles(rich, px),
    rules,
    broken: layout.broken,
  };
}

/** How far up a letter's middle is from its baseline, a share of its size. */
const LETTER_MIDDLE = 0.35;

/**
 * A letter turned `turn` radians counterclockwise about `middle` (a point
 * in its own space, from its baseline's start): Illustrator's Character
 * Rotation. Where its middle was, it stays.
 */
function turnedAbout(
  piece: PlannedPiece,
  turn: number,
  middle: { x: number; y: number },
): PlannedPiece {
  const r = turnOf(-turn);
  const [a, b, c, d] = piece.m;
  const cx = a * middle.x + c * middle.y;
  const cy = b * middle.x + d * middle.y;
  return {
    ...piece,
    x: piece.x + cx - (r[0] * cx + r[2] * cy),
    y: piece.y + cy - (r[1] * cx + r[3] * cy),
    m: compose(r, piece.m),
  };
}

/** A turn by `angle` radians as a linear map. */
const turnOf = (angle: number): Linear => [
  Math.cos(angle),
  Math.sin(angle),
  -Math.sin(angle),
  Math.cos(angle),
];

/**
 * Illustrator's First Baseline (Area Type Options): how much more room
 * (or less) a frame's first line takes above it than its ascent, for a
 * line `tall` high: its baseline a capital's or an x's height, the
 * leading or the em box (0.88 of the size) below the frame's top, or at
 * `areaBaselineMin` (% of the text size) fixed; never above that least.
 * Vertical type's first column keeps its place.
 */
function firstBaseline(
  props: Props,
  measure: Measurer,
  leading: number,
  px: number,
): ((tall: number) => number) | undefined {
  const choice = props.areaBaseline ?? 'ascent';
  const least = (Math.max(0, Number(props.areaBaselineMin) || 0) / 100) * px;
  if (isVertical(props) || (choice === 'ascent' && !least)) return undefined;
  return (tall) => {
    const size = leading > 0 ? tall / leading : tall;
    const ascent = measure.baseline?.(size) ?? size * 0.8;
    const wanted =
      choice === 'cap-height'
        ? (measure.inkTop?.('H', size) ?? size * 0.7)
        : choice === 'x-height'
          ? (measure.inkTop?.('x', size) ?? size * 0.5)
          : choice === 'leading'
            ? tall
            : choice === 'em-box'
              ? size * 0.88
              : choice === 'fixed'
                ? 0
                : ascent;
    return Math.max(wanted, least) - ascent;
  };
}

/**
 * Illustrator's Align (Area Type Options) in each frame: its lines moved
 * down together to its middle or bottom, or spread to fill it (Justify),
 * by how much room is left under the last. Nothing for the top, or where
 * lines run in a shape or round layers, whose lengths depend on where
 * they are.
 */
function alignedDown(
  props: Props,
  frames: readonly FlowFrame[],
  slots: readonly (FlowSlot | null)[],
  talls: readonly number[],
  pad: number,
  vertical: boolean,
): Map<FlowSlot, number> {
  const down = new Map<FlowSlot, number>();
  const align = props.areaAlign ?? 'top';
  if (
    align === 'top' ||
    (Array.isArray(props.areaPath) && props.areaPath.length > 0) ||
    (Array.isArray(props.wrapAround) && props.wrapAround.length > 0)
  ) {
    return down;
  }
  frames.forEach((frame, index) => {
    const own = slots.flatMap((slot, line) =>
      slot && slot.frame === index ? [{ slot, tall: talls[line] }] : [],
    );
    if (!own.length) return;
    const tops = [...new Set(own.map(({ slot }) => slot.top))].sort(
      (a, b) => a - b,
    );
    const bottom = Math.max(...own.map(({ slot, tall }) => slot.top + tall));
    const room = (vertical ? frame.width : frame.height) / 2 - pad - bottom;
    if (!(room > 0)) return;
    for (const { slot } of own) {
      const at = tops.indexOf(slot.top);
      down.set(
        slot,
        align === 'center'
          ? room / 2
          : align === 'bottom'
            ? room
            : tops.length > 1
              ? (room * at) / (tops.length - 1)
              : 0,
      );
    }
  });
  return down;
}

/**
 * Area type and threaded text (`isFlowed`): the text, plain or styled, at
 * its size, its lines each in the next slot of its frames (inside its
 * shape in the first), set in the first frame's units. Letters with no
 * slot left are counted in `hidden`, as overset text.
 */
function planFlowed(
  props: Props,
  image: Size,
  measure: Measurer,
  rich: RichText,
): TextPlan | null {
  const short = Math.min(image.width, image.height);
  const px = (short * Number(props.size)) / 100;
  if (!(px > 0)) return null;
  const vertical = isVertical(props);
  const frames = flowFrames(props, image, px);
  // Set in the text's own box, whatever its rows and columns.
  const first = placementBox(props.placement as never, image);
  const pad = props.background === 'transparent' ? 0 : px * BOX_PAD;
  const leading = lineHeightOf(props as Style);
  const wraps = Array.isArray(props.wrapAround)
    ? wrapShapes(props.wrapAround as WrapObject[], image)
    : [];
  const next = flowCursor(
    frames,
    Array.isArray(props.areaPath) ? (props.areaPath as never) : [],
    {
      pad,
      least: px,
      vertical,
      lead: firstBaseline(props, measure, leading, px),
      // Only inside a layer, there is an end to its room.
      endless: isEndless(props) && !wraps.some(({ invert }) => invert),
    },
    wraps,
  );
  // Each line's slot as it is broken, as tall as its paragraph's letters
  // and the space before it.
  const slots: (FlowSlot | null)[] = [];
  const talls: number[] = [];
  let last: FlowSlot | null = null;
  const slotOf = (line: number, at: LineRoom) => {
    while (slots.length <= line) {
      const room: LineRoom = slots.length === line ? at : { size: px, gap: 0 };
      const slot = next(leading * room.size, room.gap, room.wants);
      if (slot) last = slot;
      slots.push(slot);
      talls.push(leading * room.size);
    }
    return slots[line] ?? last;
  };
  const align = 'left';
  const baseline = (style: number, size: number) =>
    (measure.styled?.(rich.styles[style].props) ?? measure).baseline?.(size) ??
    size * 0.8;
  const layout = layoutRich(
    rich,
    props,
    px,
    styleMeasures(rich, props, px, measure, measure.styled),
    (line, at) => slotOf(line, at)?.width ?? px,
    align,
    baseline,
  );
  const down = alignedDown(
    props,
    frames,
    slots.slice(0, layout.lines.length),
    talls,
    pad,
    vertical,
  );
  const pieces: PlannedPiece[] = [];
  const rules: PlannedRule[] = [];
  const rows: PlannedRow[] = [];
  let hidden = 0;
  layout.lines.forEach((line, index) => {
    const slot = slots[index];
    if (!slot) {
      rows.push({
        ...richRow(line, { x: 0, y: 0, width: 0, height: 0 }, vertical),
        hidden: true,
      });
      hidden += line.pieces.reduce(
        (sum, piece) =>
          // A hyphen a word broke with is no letter of the text.
          piece.hyphen
            ? sum
            : sum + Array.from(piece.text.replace(/\s/g, '')).length,
        0,
      );
      return;
    }
    // A column: its right edge across the frame, its letters down from
    // where the slot starts.
    const placed = { ...line, across: vertical ? line.size / 2 : line.rise };
    const rect = vertical
      ? {
          x: -(slot.top + (down.get(slot) ?? 0)),
          y: slot.x + layout.offset,
          width: 0,
          height: 0,
        }
      : {
          x: slot.x + layout.offset,
          y: slot.top + (down.get(slot) ?? 0),
          width: slot.width,
          height: 0,
        };
    const own = richPieces(
      rich,
      props,
      { ...layout, lines: [placed] },
      rect,
      px,
      measure,
    );
    const row = richRow(placed, rect, vertical);
    const to = inFirstFrame(frames, slot.frame, row.x, row.y, first);
    rows.push({
      ...row,
      x: to.x,
      y: to.y,
      m: to.turn ? compose(turnOf(to.turn), row.m) : row.m,
      lead: line.start + layout.offset,
    });
    for (const piece of own.pieces) {
      const at = inFirstFrame(frames, slot.frame, piece.x, piece.y, first);
      pieces.push({
        ...piece,
        x: at.x,
        y: at.y,
        m: at.turn ? compose(turnOf(at.turn), piece.m) : piece.m,
      });
    }
    for (const rule of own.rules) {
      const at = inFirstFrame(frames, slot.frame, rule.x, rule.y, first);
      rules.push({ ...rule, x: at.x, y: at.y });
    }
  });
  const block = {
    x: -first.width / 2,
    y: -first.height / 2,
    width: first.width,
    height: first.height,
  };
  return {
    cx: first.cx,
    cy: first.cy,
    angle: first.angle,
    px,
    align,
    lines: [],
    pieces,
    background:
      props.background === 'transparent'
        ? null
        : { ...block, radius: px * 0.25 },
    block,
    warp: null,
    hidden,
    rows,
    styles: plannedStyles(rich, px),
    rules,
    broken: layout.broken,
  };
}

/**
 * The text of a text layer's `props` laid out in `image`, as one block (not
 * tiled across the image). Null when there is nothing to draw: no text, or
 * text that repeats, or a box too small to hold it.
 */
export function planText(
  props: Props,
  image: Size,
  measure: Measurer,
): TextPlan | null {
  if (props.repeat === true) return null;
  const style = props as Style;
  const lines = textLines(style);
  if (!lines.length) return null;
  const rich = isRich(props) ? richText(props) : null;
  if (isOnPath(props)) return planOnPath(props, image, measure, lines, rich);
  if (isFlowed(props)) {
    const flowing = rich ?? richText(props);
    return flowing ? planFlowed(props, image, measure, flowing) : null;
  }
  if (rich) return planRich(props, image, measure, rich);
  const { width, height } = image;
  const short = Math.min(width, height);
  const vertical = isVertical(props);
  // Vertical type lines its columns up from the top by Auto.
  const auto = (otherwise: TextPlan['align']) =>
    props.align === 'auto'
      ? vertical
        ? 'left'
        : otherwise
      : (props.align as TextPlan['align']);

  if (props.position === 'free') {
    const box = placementBox(props.placement as never, image);
    const turned = { cx: box.cx, cy: box.cy, angle: box.angle };
    if (props.fit === 'wrap') {
      // A paragraph: its size set, its lines broken at the box's width
      // (vertical type: its columns at the box's height).
      const px = (short * Number(props.size)) / 100;
      const at = measure(px);
      const along = flowMeasures(at, style, px);
      const pad = props.background === 'transparent' ? 0 : px * BOX_PAD;
      const room = (vertical ? box.height : box.width) - pad * 2;
      const wrapped = lines.flatMap((line) =>
        wrapLines(along, [line], room, breaksOf(props)).map((text, i) => ({
          text,
          first: i === 0,
        })),
      );
      const flow = blockSize(
        along,
        wrapped.map(({ text }) => text),
        px,
        lineHeightOf(style),
      );
      const align = auto('left');
      const trail = trailOf(props, px);
      const rect = vertical
        ? {
            x: box.width / 2 - pad - flow.height,
            y: leftOf(
              align,
              align === 'left'
                ? -box.height / 2 + pad
                : align === 'right'
                  ? box.height / 2 - pad + trail
                  : trail / 2,
              flow.width,
            ),
            width: flow.height,
            height: flow.width,
          }
        : {
            x: leftOf(
              align,
              align === 'left'
                ? -box.width / 2 + pad
                : align === 'right'
                  ? box.width / 2 - pad + trail
                  : trail / 2,
              flow.width,
            ),
            y: -box.height / 2 + pad,
            width: flow.width,
            height: flow.height,
          };
      return finish(props, measure, {
        ...turned,
        px,
        align,
        lines: wrapped,
        rect,
      });
    }
    // The text fills its box whole, like a picture, and turns with it.
    const reference = 100;
    const framed = framedSize(measure(reference), style, lines, reference);
    const px =
      reference *
      Math.min(box.width / framed.width, box.height / framed.height);
    if (!(px > 0)) return null;
    const block = blockOf(measure(px), style, lines, px);
    return finish(props, measure, {
      ...turned,
      px,
      align: auto('center'),
      lines: paragraphs(lines),
      rect: filledRect(props, box, block, px),
    });
  }

  const px = (short * Number(props.size)) / 100;
  const block = blockOf(measure(px), style, lines, px);
  const position = String(props.position);
  const [row, column] = position.includes('-')
    ? position.split('-')
    : ['top', 'bottom'].includes(position)
      ? [position, 'center']
      : ['middle', position];
  const margin = (short * Number(props.margin)) / 100;
  const trail = vertical ? 0 : trailOf(props, px);
  // The block sits by its position; its lines line up by Align.
  const left =
    column === 'left'
      ? margin
      : column === 'right'
        ? width - margin - block.width + trail
        : (width - block.width + trail) / 2;
  const top =
    row === 'top'
      ? margin
      : row === 'bottom'
        ? height - margin - block.height
        : (height - block.height) / 2;
  return finish(props, measure, {
    cx: 0,
    cy: 0,
    angle: 0,
    px,
    align: auto(
      column === 'left' ? 'left' : column === 'right' ? 'right' : 'center',
    ),
    lines: paragraphs(lines),
    rect: { x: left, y: top, width: block.width, height: block.height },
  });
}

/** From the plan's units to the image's: the box's mirror, slant and turn. */
export function planToImage(plan: TextPlan, props: Record<string, unknown>) {
  const [a, b, c, d] =
    props.position === 'free'
      ? placementLinear(props.placement as Placement)
      : [
          Math.cos(plan.angle),
          Math.sin(plan.angle),
          -Math.sin(plan.angle),
          Math.cos(plan.angle),
        ];
  return (x: number, y: number): [number, number] => [
    plan.cx + a * x + c * y,
    plan.cy + b * x + d * y,
  ];
}

/**
 * Each letter drawn in pieces as the four corners of its em, from its
 * baseline up by the measured ascent and down to the size, in the plan's
 * units around (cx, cy), unturned.
 */
export function piecesCells(
  plan: TextPlan,
  measure: Measurer,
): [number, number][][] {
  return (plan.pieces ?? []).map(({ text, x, y, m, s }) => {
    const style = s === undefined ? undefined : plan.styles?.[s];
    const px = style?.px ?? plan.px;
    const measures = (style && measure.styled?.(style.props)) || measure;
    const width = measures(px).measureText(text).width;
    const up = measures.baseline?.(px) ?? px * 0.8;
    const corner = (u: number, v: number): [number, number] => [
      x + m[0] * u + m[2] * v,
      y + m[1] * u + m[3] * v,
    ];
    return [
      corner(0, -up),
      corner(width, -up),
      corner(width, px - up),
      corner(0, px - up),
    ];
  });
}

/** The upright box round corners; null when there are none. */
export function cellsBounds(cells: [number, number][][]): Rect | null {
  const points = cells.flat();
  if (!points.length) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left,
    y: top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

/**
 * Where the letters drawn in pieces are: the box around each one's em,
 * from its baseline up by the measured ascent and down to the size, in
 * the plan's units around (cx, cy), unturned. Null when none is drawn.
 */
export const piecesBounds = (plan: TextPlan, measure: Measurer): Rect | null =>
  cellsBounds(piecesCells(plan, measure));

/** `bounds` in a plan's units as a box on the image, turned as the plan is. */
export function boundsBox(
  plan: TextPlan,
  bounds: Rect,
  image: Size,
): Placement {
  const mx = bounds.x + bounds.width / 2;
  const my = bounds.y + bounds.height / 2;
  const cos = Math.cos(plan.angle);
  const sin = Math.sin(plan.angle);
  const x = plan.cx + mx * cos - my * sin;
  const y = plan.cy + mx * sin + my * cos;
  return {
    x: (x - bounds.width / 2) / image.width,
    y: (y - bounds.height / 2) / image.height,
    width: bounds.width / image.width,
    height: bounds.height / image.height,
    rotation: (plan.angle * 180) / Math.PI,
  };
}
