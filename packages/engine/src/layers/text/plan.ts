import { placementBox } from '../../core/geometry';
import type { Size } from '../../core/types';
import {
  BOX_PAD,
  blockSize,
  framedSize,
  lineHeightOf,
  type Measures,
  textLines,
  wrapLines,
} from './layout';

/*
 * Where text goes, line by line, as the worker draws it: the one layout
 * both the drawing and the outlines (Convert text to shapes, SVG) follow.
 * Widths come from `measure`, a canvas set to the font or the font file's
 * own advances.
 */

/** A line of text: `x` where it lines up by its align, `y` its top. */
export type PlannedLine = { text: string; x: number; y: number };

export type TextPlan = {
  /** The lines are set around (cx, cy), turned by `angle` (radians). */
  cx: number;
  cy: number;
  angle: number;
  /** Font size, in pixels. */
  px: number;
  align: 'left' | 'center' | 'right';
  lines: PlannedLine[];
  /** The box drawn behind the text, in the same units, when it has one. */
  background: {
    x: number;
    y: number;
    width: number;
    height: number;
    radius: number;
  } | null;
};

type Props = Record<string, unknown>;

/** Measures at a font size: what `measureText` gives, with the letter spacing. */
export type Measurer = (px: number) => Measures;

/** The box behind a block whose top is `y` and whose lines align at `x`. */
function backgroundOf(
  props: Props,
  block: { width: number; height: number },
  align: TextPlan['align'],
  x: number,
  y: number,
  px: number,
): TextPlan['background'] {
  if (props.background === 'transparent') return null;
  const pad = px * BOX_PAD;
  const left =
    align === 'left'
      ? x
      : align === 'right'
        ? x - block.width
        : x - block.width / 2;
  return {
    x: left - pad,
    y: y - pad,
    width: block.width + pad * 2,
    height: block.height + pad * 2,
    radius: px * 0.25,
  };
}

const lineAt = (lines: string[], x: number, y: number, step: number) =>
  lines.map((text, i) => ({ text, x, y: y + i * step }));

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
  const style = props as Parameters<typeof textLines>[0];
  const lines = textLines(style);
  if (!lines.length) return null;
  const { width, height } = image;
  const short = Math.min(width, height);
  const lineHeight = lineHeightOf(style);

  if (props.position === 'free') {
    const box = placementBox(props.placement as never, image);
    const turned = { cx: box.cx, cy: box.cy, angle: box.angle };
    if (props.fit === 'wrap') {
      // A paragraph: its size set, its lines broken at the box's width.
      const px = (short * Number(props.size)) / 100;
      const at = measure(px);
      const pad = props.background === 'transparent' ? 0 : px * BOX_PAD;
      const wrapped = wrapLines(at, lines, box.width - pad * 2);
      const block = blockSize(at, wrapped, px, lineHeight);
      const align = props.align === 'auto' ? 'left' : (props.align as never);
      const x =
        align === 'left'
          ? -box.width / 2 + pad
          : align === 'right'
            ? box.width / 2 - pad
            : 0;
      const y = -box.height / 2 + pad;
      return {
        ...turned,
        px,
        align,
        lines: lineAt(wrapped, x, y, px * lineHeight),
        background: backgroundOf(props, block, align, x, y, px),
      };
    }
    // The text fills its box whole, like a picture, and turns with it.
    const reference = 100;
    const framed = framedSize(measure(reference), style, lines, reference);
    const px =
      reference *
      Math.min(box.width / framed.width, box.height / framed.height);
    if (!(px > 0)) return null;
    const block = blockSize(measure(px), lines, px, lineHeight);
    const align =
      props.align === 'auto' ? 'center' : (props.align as TextPlan['align']);
    const x =
      align === 'left'
        ? -block.width / 2
        : align === 'right'
          ? block.width / 2
          : 0;
    const y = -block.height / 2;
    return {
      ...turned,
      px,
      align,
      lines: lineAt(lines, x, y, px * lineHeight),
      background: backgroundOf(props, block, align, x, y, px),
    };
  }

  const px = (short * Number(props.size)) / 100;
  const block = blockSize(measure(px), lines, px, lineHeight);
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
  const align: TextPlan['align'] =
    props.align !== 'auto'
      ? (props.align as TextPlan['align'])
      : column === 'left'
        ? 'left'
        : column === 'right'
          ? 'right'
          : 'center';
  const x =
    align === 'left'
      ? left
      : align === 'right'
        ? left + block.width
        : left + block.width / 2;
  const y =
    row === 'top'
      ? margin
      : row === 'bottom'
        ? height - margin - block.height
        : (height - block.height) / 2;
  return {
    cx: 0,
    cy: 0,
    angle: 0,
    px,
    align,
    lines: lineAt(lines, x, y, px * lineHeight),
    background: backgroundOf(props, block, align, x, y, px),
  };
}
