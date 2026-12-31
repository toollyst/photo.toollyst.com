import {
  type DimensionKind,
  type DimensionLayout,
  type DimensionSettings,
  dimensionLayout,
  formatDimension,
} from '../../core/graph/dimension';
import { estimateWidth } from '../../core/graph/graph-layout';
import type { Unit } from '../../core/graph/units';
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

/** A dimension in an image `image` pixels big, drawn at `scale` of its own pixels (a preview's). */
export function dimensionOf(
  props: Values,
  image: Size,
  scale = 1,
): { layout: DimensionLayout; text: string; px: number } {
  const short = Math.max(1, Math.min(image.width, image.height));
  const of = (key: string) => (Number(props[key]) / 100) * short;
  const kind = String(props.dimension) as DimensionKind;
  const settings: DimensionSettings = {
    kind,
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
  const measured = dimensionLayout(settings);
  const text = formatDimension(
    kind === 'angular' ? measured.value : measured.value / (scale || 1),
    {
      kind,
      unit: String(props.unit) as Exclude<Unit, '%'>,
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
  if (word?.length) {
    const placed = placedWords(word, layout);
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
