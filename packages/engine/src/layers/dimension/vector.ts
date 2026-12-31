import {
  type DimensionKind,
  type DimensionLayout,
  type DimensionSettings,
  type DimensionUnit,
  dimensionGrip,
  dimensionLayout,
  formatDimension,
  offsetTo,
  pixelsIn,
} from '../../core/graph/dimension';
import { estimateWidth } from '../../core/graph/graph-layout';
import { mapPath, type PathData, tracePath } from '../../core/path/vector-path';
import type { Line, Size } from '../../core/types';
import { isDeviceFont } from '../text/device-faces';
import { readableFont } from '../text/fonts';
import { outlineWords } from '../text/labels';
import { NO_FILL, type VectorLayer, type VectorMark } from '../vector';

/*
 * A dimension as vectors: its lines stroked, its arrowheads and dots
 * filled, and its measurement as its letters' outlines (the font's files)
 * turned along it. The canvas paints these same marks; where the words
 * can't be outlined (a device font without its face, a missing letter)
 * it writes them itself, and a vector file has the dimension as a picture.
 */

/** The weight a dimension's words are set in. */
export const DIMENSION_WEIGHT = 400;

type Values = Record<string, unknown>;

const lineIn = (line: unknown, image: Size) => {
  const { x1, y1, x2, y2 } = line as Line;
  return {
    x1: x1 * image.width,
    y1: y1 * image.height,
    x2: x2 * image.width,
    y2: y2 * image.height,
  };
};

const shortOf = ({ width, height }: Size) =>
  Math.max(1, Math.min(width, height));

/** What a dimension's values say, in pixels of an image `image` big. */
function settingsOf(props: Values, image: Size): DimensionSettings {
  const short = shortOf(image);
  const of = (key: string) => (Number(props[key]) / 100) * short;
  return {
    kind: String(props.dimension) as DimensionKind,
    line: lineIn(props.line, image),
    arm: lineIn(props.arm, image),
    offset: of('offset'),
    direction: String(props.direction) as DimensionSettings['direction'],
    measure: String(props.measure) as DimensionSettings['measure'],
    ends: String(props.ends) as DimensionSettings['ends'],
    endSize: of('endSize'),
    lineWidth: of('lineWidth'),
    extensions: props.extensions !== false,
    fontPx: of('fontSize'),
    textPosition: String(props.textPosition) as 'above' | 'below',
  };
}

/** Where its line is pulled farther out or nearer, in pixels of the image; null where it isn't. */
export const gripOf = (props: Values, image: Size) =>
  dimensionGrip(settingsOf(props, image));

/** Its `offset` (a share of the shorter side, %) when its line is pulled to a place. */
export const offsetAt = (
  props: Values,
  image: Size,
  at: { x: number; y: number },
) => (100 * offsetTo(settingsOf(props, image), at)) / shortOf(image);

/** How long what it measures is in its units, as drawn: before its scale. Degrees for an angle. */
export function dimensionAmount(props: Values, image: Size): number {
  const { value } = dimensionLayout(settingsOf(props, image));
  return props.dimension === 'angular'
    ? value
    : pixelsIn(value, String(props.unit) as DimensionUnit, Number(props.ppi));
}

/** A dimension in an image `image` pixels big, drawn at `scale` of its own pixels (a preview's). */
export function dimensionOf(
  props: Values,
  image: Size,
  scale = 1,
): { layout: DimensionLayout; text: string; px: number } {
  const settings = settingsOf(props, image);
  const { kind } = settings;
  const measured = dimensionLayout(settings);
  const text = formatDimension(
    kind === 'angular' ? measured.value : measured.value / (scale || 1),
    {
      kind,
      unit: String(props.unit) as DimensionUnit,
      ppi: Number(props.ppi),
      precision: Number(props.precision),
      scale: Number(props.scale) || 1,
      showUnit: props.showUnit !== false,
      prefix: String(props.prefix ?? ''),
      suffix: String(props.suffix ?? ''),
    },
  );
  // An angle's words stand clear of its arc by their width.
  const layout =
    kind === 'angular'
      ? dimensionLayout({
          ...settings,
          textWidth: estimateWidth(text, settings.fontPx),
        })
      : measured;
  return { layout, text, px: settings.fontPx };
}

/** The words' outline, around their middle, as `load` gives it. */
export type DimensionWords = { word: PathData };

/** The words' outline put on their place on the dimension, turned along it. */
function placedWords(word: PathData, layout: DimensionLayout): PathData {
  const { x, y, angle } = layout.label;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return mapPath(word, (p) => ({
    x: x + p.x * cos - p.y * sin,
    y: y + p.x * sin + p.y * cos,
  }));
}

/** A dimension's marks, in pixels of the image: lines, ends, then its words when outlined. */
export function dimensionMarks(
  props: Values,
  layout: DimensionLayout,
  px: number,
  word: PathData | null,
): VectorMark[] {
  const color = String(props.color);
  const marks: VectorMark[] = [];
  const placed = word?.length ? placedWords(word, layout) : null;
  const halo = String(props.halo ?? 'transparent');
  if (halo !== 'transparent') {
    // Round the lines and the letters alike: a share of the words' size.
    const words = (px * Number(props.fontSize)) / Number(props.lineWidth);
    const round = Math.max(px, words * 0.1);
    const mark = (path: PathData, width: number, filled: boolean) =>
      marks.push({
        trace: (to) => tracePath(to, path, (p) => p),
        fill: filled ? { type: 'color', color: halo } : NO_FILL,
        stroke: { color: halo, width, join: 'round', cap: 'round' },
      });
    if (layout.strokes.length) mark(layout.strokes, px + 2 * round, false);
    if (layout.fills.length) mark(layout.fills, 2 * round, true);
    if (placed) mark(placed, 2 * round, true);
  }
  if (layout.strokes.length) {
    marks.push({
      trace: (to) => tracePath(to, layout.strokes, (p) => p),
      fill: NO_FILL,
      stroke: { color, width: px, join: 'miter' },
    });
  }
  if (layout.fills.length) {
    marks.push({
      trace: (to) => tracePath(to, layout.fills, (p) => p),
      fill: { type: 'color', color },
    });
  }
  if (placed) {
    marks.push({
      trace: (to) => tracePath(to, placed, (p) => p),
      fill: { type: 'color', color: String(props.textColor) },
    });
  }
  return marks;
}

const lineWidthOf = (props: Values, image: Size) =>
  (Number(props.lineWidth) / 100) *
  Math.max(1, Math.min(image.width, image.height));

/** Words' outline around their middle, `px` big, in `font`; null when it can't be had. */
export async function wordsOf(
  font: unknown,
  text: string,
  px: number,
): Promise<DimensionWords | null> {
  if (!text.trim()) return { word: [] };
  const words = await outlineWords(font, DIMENSION_WEIGHT, [
    { text, x: 0, y: 0, px, align: 'center', valign: 'middle' },
  ]);
  return words ? { word: words[0] } : null;
}

export const dimensionVector: VectorLayer = {
  can: (props) => readableFont(props.font) || isDeviceFont(props.font),
  load(props, image) {
    const { text, px } = dimensionOf(props, image);
    return wordsOf(props.font, text, px);
  },
  draw(props, image, loaded) {
    const { layout } = dimensionOf(props, image);
    return {
      place: null,
      marks: dimensionMarks(
        props,
        layout,
        lineWidthOf(props, image),
        (loaded as DimensionWords | undefined)?.word ?? null,
      ),
    };
  },
};
