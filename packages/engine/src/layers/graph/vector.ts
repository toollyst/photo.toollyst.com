import { hexOfRgb, rgbOfHex } from '../../core/color/color-space';
import { parseGraphData } from '../../core/graph/graph-data';
import {
  type DesignOptions,
  designFor,
  designPlaces,
  designsOf,
} from '../../core/graph/graph-design';
import {
  type GraphItem,
  type GraphLayout,
  type GraphOptions,
  type GraphType,
  graphLayout,
} from '../../core/graph/graph-layout';
import { type AlongMap, colorizeRgb } from '../../core/path/path-brushes';
import {
  type PathData,
  type PathXY,
  tracePath,
} from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { Placement, Rect, Size } from '../../core/types';
import {
  artMarks,
  type BrushArt,
  type BrushArtLookup,
  graphArtIds,
} from '../brushes';
import { googleFamily } from '../text/fonts';
import { outlineWords } from '../text/labels';
import { NO_FILL, type VectorLayer, type VectorMark } from '../vector';

/*
 * A graph as vectors: its layout's outlines with their paint, and its words
 * as their letters' outlines from the font's files (a Google family). The
 * canvas paints these same marks; only a graph whose words can't be
 * outlined (a device font, or a letter the font lacks) goes into vector
 * files as a picture, and the canvas then writes its words itself.
 */

/** The weight a graph's words are set in. */
export const GRAPH_WEIGHT = 400;

/** A graph's layout in its box, `box` pixels big. */
export function layoutOf(
  props: Record<string, unknown>,
  box: Size,
): GraphLayout {
  const short = Math.max(1, Math.min(box.width, box.height));
  const options: GraphOptions = {
    type: String(props.graph) as GraphType,
    colors: String(props.colors ?? ''),
    legend: String(props.legend) as GraphOptions['legend'],
    labels: props.labels !== false,
    values: props.values === true,
    prefix: String(props.prefix ?? ''),
    suffix: String(props.suffix ?? ''),
    thousands: props.thousands !== false,
    axis: {
      auto: props.axisAuto !== false,
      min: Number(props.axisMin),
      max: Number(props.axisMax),
      divisions: Number(props.divisions) || 5,
    },
    grid: props.grid !== false,
    columnWidth: Number(props.columnWidth),
    clusterWidth: Number(props.clusterWidth),
    lineWidth: (Number(props.lineWidth) / 100) * short,
    markers: props.markers !== false,
    connect: props.connect !== false,
    sort: String(props.sort) as GraphOptions['sort'],
    wedgeNames: props.wedgeNames === true,
    fontPx: (Number(props.fontSize) / 100) * short,
    textColor: String(props.textColor),
    gridColor: String(props.gridColor),
    background: String(props.background),
    outline: String(props.outline),
    outlineWidth: (Number(props.outlineWidth) / 100) * short,
  };
  return graphLayout(parseGraphData(String(props.data ?? '')), options, box);
}

/** The box a graph's layout is in, in an image `image` pixels big. */
export const graphBox = (props: Record<string, unknown>, image: Size) =>
  placementBox(props.placement as Placement, image);

/** Whether a graph writes any words at all (at any size it says the same). */
export const writesWords = (props: Record<string, unknown>) =>
  layoutOf(props, { width: 1000, height: 1000 }).labels.length > 0;

/** The words' outlines a graph's vectors take (`load`): one per word, in order. */
export type GraphWords = { words: PathData[] };

/** What a graph's columns are made of: each series' picture, and how it fills one. */
export type Design = DesignOptions & {
  art: (series: number) => BrushArt | null;
  /** In its series' color. */
  tinted: boolean;
};

/** A graph's pictures, found by `art`; null when its columns are plain. */
export function designOf(
  props: Record<string, unknown>,
  art?: BrushArtLookup,
): Design | null {
  if (!art || !graphArtIds(props).length) return null;
  const designs = designsOf(props.design);
  return {
    fit: props.designFit as DesignOptions['fit'],
    each: Number(props.designEach) || 0,
    at: Number(props.designSlide ?? 50),
    tinted: props.designTint === true,
    art: (series) => {
      const id = designFor(designs, series);
      return id ? art(id) : null;
    },
  };
}

/** A column made of its series' picture; null when it has none (it is a plain one then). */
function designMarks(
  { stand, series = 0, fill }: GraphItem,
  design: Design,
  shift: (point: PathXY) => PathXY,
): VectorMark[] | null {
  const art = stand && design.art(series);
  if (!stand || !art) return null;
  const { width, height } = art.bounds;
  const places = designPlaces(stand, width / (height || 1), design, height);
  const color = rgbOfHex(String(fill ?? '#000000'));
  const recolor = (own: string) =>
    design.tinted && own.startsWith('#')
      ? hexOfRgb(colorizeRgb(rgbOfHex(own), 'tints', color, color))
      : own;
  const whole: { map: AlongMap; rigid: boolean }[] = [];
  const marks: VectorMark[] = [];
  const painting = (
    laid: { map: AlongMap; rigid: boolean }[],
    picture: NonNullable<BrushArt['picture']>,
  ): VectorMark => ({
    trace: () => {},
    fill: NO_FILL,
    painted: {
      type: 'picture',
      picture,
      places: laid,
      colorize: design.tinted ? 'tints' : 'none',
      stroke: String(fill ?? '#000000'),
    },
  });
  // Pulled at one place its lines bend there; else it only moves and grows.
  const rigid = design.fit !== 'slide';
  for (const { map, scale, within } of places) {
    const to: AlongMap = (u, v) => shift(map(u, v));
    const clip = within && rectPath(within, shift);
    if (art.marks) {
      for (const mark of artMarks(art, to, rigid, scale, recolor)) {
        marks.push(
          clip
            ? { ...mark, clip: (tracer) => tracePath(tracer, clip, (p) => p) }
            : mark,
        );
      }
    } else if (art.picture) {
      if (!clip) whole.push({ map: to, rigid });
      else {
        marks.push({
          ...painting([{ map: to, rigid }], art.picture),
          clip: (tracer) => tracePath(tracer, clip, (p) => p),
        });
      }
    }
  }
  if (whole.length && art.picture) marks.unshift(painting(whole, art.picture));
  return marks;
}

const rectPath = (
  { x, y, width, height }: Rect,
  shift: (point: PathXY) => PathXY,
): PathData => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + width, y },
      { x: x + width, y: y + height },
      { x, y: y + height },
    ].map(shift),
  },
];

/** The layout's outlines as marks, in pixels around the box's middle. */
export function graphMarks(
  layout: GraphLayout,
  box: Size,
  words: PathData[] | null,
  textColor: string,
  design?: Design | null,
): VectorMark[] {
  const shift = (point: { x: number; y: number }) => ({
    x: point.x - box.width / 2,
    y: point.y - box.height / 2,
  });
  const marks: VectorMark[] = layout.items.flatMap((item): VectorMark[] => {
    const filled = design && designMarks(item, design, shift);
    if (filled) return filled;
    return [
      {
        trace: (to) => tracePath(to, item.path, shift),
        fill: item.fill ? { type: 'color', color: item.fill } : NO_FILL,
        ...(item.stroke
          ? {
              stroke: {
                color: item.stroke.color,
                width: item.stroke.width,
                ...(item.stroke.join ? { join: item.stroke.join } : {}),
                ...(item.stroke.cap ? { cap: item.stroke.cap } : {}),
              },
            }
          : {}),
      },
    ];
  });
  // The words, a mark for each color they are in (most in the text color).
  const byColor = new Map<string, PathData>();
  words?.forEach((word, i) => {
    const color = layout.labels[i]?.color ?? textColor;
    byColor.set(color, [...(byColor.get(color) ?? []), ...word]);
  });
  for (const [color, letters] of byColor) {
    if (!letters.length) continue;
    marks.push({
      trace: (to) => tracePath(to, letters, shift),
      fill: { type: 'color', color },
    });
  }
  return marks;
}

export const graphVector: VectorLayer = {
  can: (props, isVector) =>
    (googleFamily(props.font) !== null || !writesWords(props)) &&
    graphArtIds(props).every((id) => isVector?.(id) ?? false),
  async load(props, image): Promise<GraphWords | null> {
    const box = graphBox(props, image);
    const { labels } = layoutOf(props, box);
    if (!labels.length) return { words: [] };
    const words = await outlineWords(props.font, GRAPH_WEIGHT, labels);
    return words ? { words } : null;
  },
  draw(props, image, loaded, art) {
    const box = graphBox(props, image);
    const layout = layoutOf(props, box);
    return {
      place: {
        placement: props.placement as Placement,
        cx: box.cx,
        cy: box.cy,
      },
      marks: graphMarks(
        layout,
        box,
        (loaded as GraphWords | undefined)?.words ?? null,
        String(props.textColor),
        designOf(props, art),
      ),
    };
  },
};
