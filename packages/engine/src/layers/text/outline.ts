import {
  bendPath,
  type PathData,
  type PathXY,
  pathExtent,
} from '../../core/path/vector-path';
import { placementExtras } from '../../core/place/placement';
import type { SnapLetters } from '../../core/place/snap';
import { isUnseen } from '../../core/text/line-breaks';
import { isComplex } from '../../core/text/scripts';
import type { Placement, Rect, Size } from '../../core/types';
import { PathRecorder } from '../shape/to-path';
import { isDeviceFont } from './device-faces';
import { readableFont } from './fonts';
import {
  contextMeasurer,
  measuringContext,
  type setFont,
  textLines,
} from './layout';
import {
  type Linear,
  type Measurer,
  type PlannedPiece,
  planText,
  type TextPlan,
  warpPoint,
} from './plan';
import { fontsOf } from './rich';
import { glyphOf, PLAIN_FEATURES, shapeText, textFeatures } from './shape';
import { textAxes, variedGlyph } from './variable';

/*
 * Text as vector outlines: each letter's shape from the font file, set
 * where the worker draws it (planText), for Convert text to shapes and for
 * SVG files. Only fonts whose files we can read have outlines: the Google
 * families. A device's own fonts (Sans, Serif …) stay pictures.
 */

const STRAIGHT: Linear = [1, 0, 0, 1];

/** What of an opentype.js glyph is used here. */
export type OutlineGlyph = {
  index: number;
  advanceWidth?: number;
  getPath(x: number, y: number, fontSize: number): { commands: PathCommand[] };
};

type PathCommand =
  | { type: 'M' | 'L'; x: number; y: number }
  | {
      type: 'C';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'Z' };

/** What of an opentype.js font is used here. */
export type OutlineFont = {
  unitsPerEm: number;
  charToGlyph(char: string): OutlineGlyph;
  tables: {
    os2?: { sTypoAscender?: number; sTypoDescender?: number };
    hhea?: { ascender?: number; descender?: number };
  };
};

/** A font file for some letters: `ranges` of code points (all when null), as CSS unicode-range. */
export type OutlineFace = {
  font: OutlineFont;
  ranges: [number, number][] | null;
};

/**
 * A text layer's letters as outlines, in pixels around (cx, cy), turned by
 * `angle`: the same place the worker draws them.
 */
export type TextOutline = {
  cx: number;
  cy: number;
  angle: number;
  /** Font size, in pixels. */
  px: number;
  /** Every letter, one compound path (fill it nonzero, as fonts are). */
  path: PathData;
  background: TextPlan['background'];
  /** The box behind, bent with warped text: a shape, no longer a rectangle. */
  backgroundPath?: PathData;
  /** The text's block with its box behind (as the plan has it), unbent. */
  block?: Rect;
  /** Text in more than one color: its letters by color (`path` has them all). */
  parts?: { path: PathData; color: string }[];
  /** How high its lines' baselines, small letters and capitals are, from the top down; none for text that is bent. */
  levels?: number[];
};

/**
 * Whether a text layer can be drawn as outlines at all: one block of text
 * (not tiled), in a font whose files can be read (a device font's when the
 * device has its face), in a box not mirrored or
 * slanted (outlines are only turned).
 */
export const isOutlinable = (props: Record<string, unknown>) =>
  props.repeat !== true &&
  fontsOf(props).every(
    (font) => readableFont(font.props.font) || isDeviceFont(font.props.font),
  ) &&
  textLines(props as Parameters<typeof textLines>[0]).length > 0 &&
  !(
    props.position === 'free' &&
    Object.keys(placementExtras((props.placement ?? {}) as Partial<Placement>))
      .length
  );

/** How far a letter's outline reaches in `font` at `px`, above the baseline and to the right of where it starts; null for none. */
export function glyphInk(
  font: OutlineFont,
  text: string,
  px: number,
): { top: number; right: number } | null {
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  const reach = (x: number, y: number) => {
    top = Math.min(top, y);
    right = Math.max(right, x);
  };
  for (const command of font.charToGlyph(text).getPath(0, 0, px).commands) {
    if ('y' in command) reach(command.x, command.y);
    if (command.type === 'Q') reach(command.x1, command.y1);
    if (command.type === 'C') {
      reach(command.x1, command.y1);
      reach(command.x2, command.y2);
    }
  }
  return Number.isFinite(top) ? { top: -top, right } : null;
}

/**
 * From the top of a line (where the worker sets it, textBaseline `top`)
 * down to its baseline, as Chromium puts "top": the font's typographic
 * ascent and descent made to add up to one em.
 */
export function topToBaseline(font: OutlineFont, px: number): number {
  const os2 = font.tables.os2;
  const hhea = font.tables.hhea;
  const pairs = [
    [os2?.sTypoAscender, os2?.sTypoDescender],
    [hhea?.ascender, hhea?.descender],
  ];
  for (const [ascent, descent] of pairs) {
    if (typeof ascent !== 'number' || typeof descent !== 'number') continue;
    const height = ascent - descent;
    if (height > 0 && ascent >= 0 && ascent <= height) {
      return (px * ascent) / height;
    }
  }
  return px * 0.8;
}

/** Measures from the font files: advances and letter spacing, no kerning. */
function fontMeasurer(
  faces: OutlineFace[],
  props: Record<string, unknown>,
): Measurer {
  return (px) => ({
    measureText(text: string) {
      const spacing = (px * Number(props.letterSpacing ?? 0)) / 100;
      if (isComplex(text)) {
        const shaped = shapeText(faces, text, px, PLAIN_FEATURES, spacing);
        return { width: 'missing' in shaped ? 0 : shaped.width };
      }
      let width = 0;
      for (const char of text) {
        if (isUnseen(char)) continue;
        const found = glyphOf(faces, char);
        const units = found?.glyph.advanceWidth ?? 0;
        const em = found?.face.font.unitsPerEm ?? 1000;
        width += (units * px) / em + spacing;
      }
      return { width };
    },
  });
}

/**
 * Measures as the worker draws: a canvas set to the layer's font (load it
 * first, `ensureFont`), so line breaks, kerning and alignment come out the
 * same. Null where there is no canvas (tests).
 */
export function canvasMeasurer(
  props: Record<string, unknown>,
): (Measurer & { baseline: (px: number) => number | null }) | null {
  const context = measuringContext();
  return (
    context && contextMeasurer(context, props as Parameters<typeof setFont>[1])
  );
}

/**
 * A glyph's outline (y down, at its pen position) traced into `recorder`.
 * A font's contours are always closed, but opentype.js's `getPath` leaves
 * the closing Z out: each one is closed where the next starts, and at the
 * end.
 */
export function traceGlyph(
  recorder: PathRecorder,
  commands: PathCommand[],
  map: (x: number, y: number) => PathXY,
) {
  let at: PathXY = { x: 0, y: 0 };
  let open = false;
  for (const command of commands) {
    switch (command.type) {
      case 'M': {
        if (open) recorder.closePath();
        open = true;
        const p = map(command.x, command.y);
        recorder.moveTo(p.x, p.y);
        at = { x: command.x, y: command.y };
        break;
      }
      case 'L': {
        const p = map(command.x, command.y);
        recorder.lineTo(p.x, p.y);
        at = { x: command.x, y: command.y };
        break;
      }
      case 'C': {
        const c1 = map(command.x1, command.y1);
        const c2 = map(command.x2, command.y2);
        const p = map(command.x, command.y);
        recorder.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
        at = { x: command.x, y: command.y };
        break;
      }
      case 'Q': {
        // A quadratic is a cubic with its controls two thirds of the way to its one.
        const c1 = map(
          at.x + ((command.x1 - at.x) * 2) / 3,
          at.y + ((command.y1 - at.y) * 2) / 3,
        );
        const c2 = map(
          command.x + ((command.x1 - command.x) * 2) / 3,
          command.y + ((command.y1 - command.y) * 2) / 3,
        );
        const p = map(command.x, command.y);
        recorder.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, p.x, p.y);
        at = { x: command.x, y: command.y };
        break;
      }
      case 'Z':
        recorder.closePath();
        open = false;
        break;
    }
  }
  if (open) recorder.closePath();
}

/** Why a text layer's outlines could not be made. */
export type OutlineProblem =
  /** Tiled text, no text, or a font whose files can't be read. */
  | { problem: 'not-outlinable' }
  /** A device font (Sans, Serif …) drawn with a face the device doesn't list. */
  | { problem: 'device-font' }
  /** The font's files did not load. */
  | { problem: 'unavailable' }
  /** A letter the font does not have: the canvas draws it in another font. */
  | { problem: 'missing-letter'; letter: string };

export const isOutlineProblem = (
  value: TextOutline | OutlineProblem,
): value is OutlineProblem => 'problem' in value;

/**
 * A text layer's letters as outlines, laid out in `image` as the worker
 * draws them, from the font files in `faces` (OutlineFace). `measure` sets
 * the lines (a canvas measures as drawn); without it the files' advances
 * do. A letter none of the files has makes it a problem: the canvas would
 * draw it in another font.
 */
export function textOutline(
  props: Record<string, unknown>,
  image: Size,
  faces: OutlineFace[],
  measure?: Measurer,
  facesOf?: (style: Record<string, unknown>) => OutlineFace[] | null,
): TextOutline | OutlineProblem {
  if (!isOutlinable(props) || !faces.length) {
    return { problem: 'not-outlinable' };
  }
  return layoutOutline(props, image, faces, measure, facesOf);
}

type Setter = {
  faces: OutlineFace[];
  features: ReturnType<typeof textFeatures>;
  measurer: Measurer;
};

/**
 * How each style's letters are set, by its values: with features on by the
 * font's own tables, else as `measure` (a canvas) measures them, else by the
 * files' advances.
 */
export function settersOf(
  props: Record<string, unknown>,
  faces: OutlineFace[],
  measure?: Measurer,
  facesOf?: (style: Record<string, unknown>) => OutlineFace[] | null,
): (style: Record<string, unknown>) => Setter {
  const setters = new Map<Record<string, unknown>, Setter>();
  /** How a style's letters are set: its files, its features, its measures. */
  const setterOf = (style: Record<string, unknown>): Setter => {
    let found = setters.get(style);
    if (found) return found;
    const own = style === props ? faces : (facesOf?.(style) ?? faces);
    const features = readableFont(style.font) ? textFeatures(style) : null;
    const spacingAt = (px: number) =>
      (px * Number(style.letterSpacing ?? 0)) / 100;
    // With features on, the font's own tables set the letters, never a canvas.
    const base: Measurer = features
      ? (px) => ({
          measureText(text: string) {
            const shaped = shapeText(own, text, px, features, spacingAt(px));
            return { width: 'missing' in shaped ? 0 : shaped.width };
          },
        })
      : ((style === props ? measure : measure?.styled?.(style)) ??
        fontMeasurer(own, style));
    const measurer: Measurer = Object.assign((px: number) => base(px), {
      baseline: (px: number) =>
        (features ? null : base.baseline?.(px)) ??
        topToBaseline(own[0].font, px),
      inkTop: (text: string, px: number) =>
        (features ? null : base.inkTop?.(text, px)) ??
        glyphInk(own[0].font, text, px)?.top ??
        null,
      inkRight: (text: string, px: number) =>
        (features ? null : base.inkRight?.(text, px)) ??
        glyphInk(own[0].font, text, px)?.right ??
        null,
      styled: (other: Record<string, unknown>) => setterOf(other).measurer,
    });
    found = { faces: own, features, measurer };
    setters.set(style, found);
    return found;
  };
  return setterOf;
}

/**
 * As `textOutline`, for any one block of text whose files are read: its
 * box may be mirrored or slanted too, for whoever draws the outlines in
 * the box itself (the worker). Text with styled ranges reads each style's
 * letters from `facesOf` its values (`faces` for the layer's own).
 */
export function layoutOutline(
  props: Record<string, unknown>,
  image: Size,
  faces: OutlineFace[],
  measure?: Measurer,
  facesOf?: (style: Record<string, unknown>) => OutlineFace[] | null,
): TextOutline | OutlineProblem {
  if (!faces.length) return { problem: 'not-outlinable' };
  const setterOf = settersOf(props, faces, measure, facesOf);
  const layer = setterOf(props);
  const plan = planText(props, image, layer.measurer);
  if (!plan) return { problem: 'not-outlinable' };
  const { px } = plan;
  const recorders = new Map<string, PathRecorder>();
  const recorderOf = (color: string) => {
    let found = recorders.get(color);
    if (!found) {
      found = new PathRecorder();
      recorders.set(color, found);
    }
    return found;
  };
  /** The letters of `text` from (x, y) on their baseline, their space mapped by `m`, in style `s`. */
  const letters = (
    text: string,
    x: number,
    y: number,
    m: Linear,
    s: number | undefined,
    rtl = false,
  ): OutlineProblem | null => {
    const style = s !== undefined ? plan.styles?.[s] : undefined;
    const size = style?.px ?? px;
    const setter = setterOf(style?.props ?? props);
    const recorder = recorderOf(style?.color ?? '');
    const spacing =
      (size * Number((style?.props ?? props).letterSpacing ?? 0)) / 100;
    const trace = (
      glyph: OutlineGlyph,
      at: number,
      glyphSize: number,
      below = 0,
    ) =>
      traceGlyph(
        recorder,
        glyph.getPath(0, 0, glyphSize).commands,
        (gx, gy) => ({
          x: x + m[0] * (at + gx) + m[2] * (below + gy),
          y: y + m[1] * (at + gx) + m[3] * (below + gy),
        }),
      );
    if (setter.features || rtl || isComplex(text)) {
      const shaped = shapeText(
        setter.faces,
        text,
        size,
        setter.features ?? {
          ...PLAIN_FEATURES,
          variation: textAxes(style?.props ?? props),
        },
        spacing,
        rtl,
      );
      if ('missing' in shaped) {
        return { problem: 'missing-letter', letter: shaped.missing };
      }
      for (const { glyph, x, y, size } of shaped.glyphs) {
        trace(glyph, x, size, y);
      }
      return null;
    }
    const measures = setter.measurer(size);
    const axes = textAxes(style?.props ?? props);
    let prefix = '';
    for (const char of text) {
      prefix += char;
      if (isUnseen(char)) continue;
      const found = glyphOf(setter.faces, char);
      if (!found) {
        if (/\s/.test(char)) continue;
        return { problem: 'missing-letter', letter: char };
      }
      // A variable font at the text's weight, as the canvas draws it.
      const glyph = variedGlyph(found.face.font, found.glyph, axes);
      const { face } = found;
      const advance =
        ((glyph.advanceWidth ?? 0) * size) / face.font.unitsPerEm + spacing;
      // Where the letter starts: the width up to and with it, less its own
      // advance, so kerning before it counts as the canvas sets it.
      trace(glyph, measures.measureText(prefix).width - advance, size);
    }
    return null;
  };
  const measures = layer.measurer(px);
  const down =
    layer.measurer.baseline?.(px) ?? topToBaseline(faces[0].font, px);
  const pieces: PlannedPiece[] =
    plan.pieces ??
    plan.lines.map((line) => {
      const width = measures.measureText(line.text).width;
      const start =
        plan.align === 'left'
          ? line.x
          : plan.align === 'right'
            ? line.x - width
            : line.x - width / 2;
      return { text: line.text, x: start, y: line.y + down, m: STRAIGHT };
    });
  for (const piece of pieces) {
    const { text, x, y, m, s, rtl } = piece;
    const problem = letters(text, x, y, m, s, rtl);
    if (problem) return problem;
  }
  // Underlines and strikethroughs, as bars in their letters' color.
  for (const rule of plan.rules ?? []) {
    const recorder = recorderOf(plan.styles?.[rule.s]?.color ?? '');
    recorder.moveTo(rule.x, rule.y);
    recorder.lineTo(rule.x + rule.width, rule.y);
    recorder.lineTo(rule.x + rule.width, rule.y + rule.height);
    recorder.lineTo(rule.x, rule.y + rule.height);
    recorder.closePath();
  }
  const bend = warpPoint(plan);
  const levels = new Set<number>();
  for (const { y, m, s } of bend ? [] : pieces) {
    if (m.some((each, i) => each !== STRAIGHT[i])) continue;
    const style = s !== undefined ? plan.styles?.[s] : undefined;
    const { font } = setterOf(style?.props ?? props).faces[0];
    levels.add(y);
    for (const letter of ['x', 'H']) {
      const ink = glyphInk(font, letter, style?.px ?? px);
      if (ink) levels.add(y - ink.top);
    }
  }
  const step = px / 8;
  const map = (point: PathXY) => {
    const [x, y] = bend ? bend(point.x, point.y) : [point.x, point.y];
    return { x, y };
  };
  // Bent by the warp, the box behind too: no longer a rectangle.
  const finish = (recorder: PathRecorder): PathData => {
    const path = recorder.subpaths.filter(
      (subpath) => subpath.points.length > 1,
    );
    return bend ? bendPath(path, map, step) : path;
  };
  const colored = [...recorders].map(([color, recorder]) => ({
    color,
    path: finish(recorder),
  }));
  const path = colored.flatMap((part) => part.path);
  let backgroundPath: PathData | null = null;
  if (bend && plan.background) {
    const box = new PathRecorder();
    const { x, y, width, height, radius } = plan.background;
    box.roundRect(x, y, width, height, radius);
    backgroundPath = bendPath(box.subpaths, map, step);
  }
  const parts = plan.styles ? colored.filter((part) => part.path.length) : null;
  return {
    cx: plan.cx,
    cy: plan.cy,
    angle: plan.angle,
    px,
    path,
    background: backgroundPath ? null : plan.background,
    ...(backgroundPath ? { backgroundPath } : {}),
    block: plan.block,
    ...(levels.size ? { levels: [...levels].sort((a, b) => a - b) } : {}),
    ...(parts && new Set(parts.map((part) => part.color)).size > 1
      ? { parts }
      : {}),
  };
}

/** What of its letters others line up with, in the picture's pixels; null for text turned aslant, or with no ink. */
export function snapLettersOf(outline: TextOutline): SnapLetters | null {
  if (Math.abs(Math.sin(outline.angle)) > 1e-6 || Math.cos(outline.angle) < 0) {
    return null;
  }
  const { x, y, width, height } = pathExtent(outline.path);
  if (!(width > 0) || !(height > 0)) return null;
  const box = { x: x + outline.cx, y: y + outline.cy, width, height };
  return {
    box,
    x: [box.x, box.x + width],
    y: (outline.levels ?? [y, y + height]).map((each) => each + outline.cy),
  };
}
