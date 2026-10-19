import { placementBox } from '../../core/geometry';
import { walkPath } from '../../core/path-walk';
import type { Rect, Size } from '../../core/types';
import type { PathData } from '../../core/vector-path';
import { type WarpMap, type WarpStyle, warpMap } from '../../core/warp-styles';
import {
  BOX_PAD,
  blockOf,
  blockSize,
  columnParts,
  contextMeasurer,
  flowMeasures,
  framedSize,
  isOnPath,
  isVertical,
  lineHeightOf,
  type Measures,
  textLines,
  wrapLines,
} from './layout';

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
export type Linear = [number, number, number, number];

/** Some letters drawn from (x, y) on their baseline, their space mapped by `m`. */
export type PlannedPiece = { text: string; x: number; y: number; m: Linear };

export type TextPlan = {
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
};

type Props = Record<string, unknown>;
type Style = Parameters<typeof textLines>[0];

/**
 * Measures at a font size: what `measureText` gives, with the letter
 * spacing. `baseline` is how far below the top of a line its baseline
 * sits, as the drawing sets it (else 0.8 of the size).
 */
export type Measurer = ((px: number) => Measures) & {
  baseline?: (px: number) => number | null;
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
    for (const part of columnParts(column, props.upright === true)) {
      if (part.upright) {
        const width = measures.measureText(part.text).width - spacing;
        pieces.push({
          text: part.text,
          x: middle - width / 2,
          y: y + down,
          m: UPRIGHT,
        });
        y += px + spacing;
      } else {
        // Turned, its em lies across the column: centered there.
        pieces.push({
          text: part.text,
          x: middle - down + px / 2,
          y,
          m: SIDEWAYS,
        });
        y += measures.measureText(part.text).width;
      }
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

/** Text set along its path, one letter at a time, in its box. */
function planOnPath(
  props: Props,
  image: Size,
  measure: Measurer,
  lines: string[],
): TextPlan | null {
  const box = placementBox(props.placement as never, image);
  const px = (Math.min(image.width, image.height) * Number(props.size)) / 100;
  const walk = walkPath(props.path as PathData, (point) => ({
    x: (point.x - 0.5) * box.width,
    y: (point.y - 0.5) * box.height,
  }));
  if (!walk || !(px > 0)) return null;
  const text = lines.join(' ');
  const measures = measure(px);
  const spacing = (px * Number(props.letterSpacing ?? 0)) / 100;
  const chars = Array.from(text);
  const total = measures.measureText(text).width - spacing;
  const { length } = walk;
  const from = (length * Number(props.pathStart ?? 0)) / 100;
  const room = length - from;
  const align: TextPlan['align'] =
    props.align === 'right' || props.align === 'center' ? props.align : 'left';
  // Too long to fit sets it from the start; what runs past the end is left out.
  const start =
    total > room || align === 'left'
      ? from
      : align === 'right'
        ? length - total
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
  const shift = (px * Number(props.baselineShift ?? 0)) / 100;
  const pieces: PlannedPiece[] = [];
  let hidden = 0;
  let prefix = '';
  for (const char of chars) {
    prefix += char;
    const advance = measures.measureText(char).width;
    const width = advance - spacing;
    const mid =
      start + measures.measureText(prefix).width - advance + width / 2;
    if (/\s/.test(char)) continue;
    // A letter whose middle is off the path is not drawn.
    if (mid < from - 1e-6 || mid > length + 1e-6) {
      hidden += 1;
      continue;
    }
    const point = at(mid);
    let away: { x: number; y: number } | null = null;
    if (middle) {
      const dx = point.x - middle.x;
      const dy = point.y - middle.y;
      const reach = Math.hypot(dx, dy);
      if (reach > 1e-9) away = { x: dx / reach, y: dy / reach };
    }
    const m = pathLinear(props.pathEffect, point.angle, away);
    // From the letter's middle on the path back to where its baseline starts, raised by the shift.
    pieces.push({
      text: char,
      x: point.x - m[0] * (width / 2) - m[2] * shift,
      y: point.y - m[1] * (width / 2) - m[3] * shift,
      m,
    });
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
  };
}

/** The warp a text layer's values ask for, over `block`; null for none. */
function warpOf(props: Props, block: Rect): WarpMap | null {
  const style = props.warp;
  if (typeof style !== 'string' || style === 'none') return null;
  if (!(block.width > 0 && block.height > 0)) return null;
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
    lines: string[];
    rect: Rect;
  },
): TextPlan {
  const { px, align, lines, rect } = plan;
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
  if (isOnPath(props)) return planOnPath(props, image, measure, lines);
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
      const wrapped = wrapLines(along, lines, room);
      const flow = blockSize(along, wrapped, px, lineHeightOf(style));
      const align = auto('left');
      const rect = vertical
        ? {
            x: box.width / 2 - pad - flow.height,
            y: leftOf(
              align,
              align === 'left'
                ? -box.height / 2 + pad
                : align === 'right'
                  ? box.height / 2 - pad
                  : 0,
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
                  ? box.width / 2 - pad
                  : 0,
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
      lines,
      rect: {
        x: -block.width / 2,
        y: -block.height / 2,
        width: block.width,
        height: block.height,
      },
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
  // The block sits by its position; its lines line up by Align.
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
  return finish(props, measure, {
    cx: 0,
    cy: 0,
    angle: 0,
    px,
    align: auto(
      column === 'left' ? 'left' : column === 'right' ? 'right' : 'center',
    ),
    lines,
    rect: { x: left, y: top, width: block.width, height: block.height },
  });
}

let measuring: OffscreenCanvasRenderingContext2D | null | undefined;

/**
 * How text on a path comes out in `image`, as the worker draws it: how
 * many letters run past the path's end and are left out. Null when the
 * text is not on a path or can't be measured here.
 */
export function pathTextFit(
  props: Props,
  image: Size,
): { hidden: number } | null {
  if (!isOnPath(props) || typeof OffscreenCanvas === 'undefined') return null;
  measuring ??= new OffscreenCanvas(1, 1).getContext('2d');
  if (!measuring) return null;
  const plan = planText(
    props,
    image,
    contextMeasurer(measuring, props as Style),
  );
  return plan ? { hidden: plan.hidden } : null;
}
