import { parseGraphData } from '../../core/graph/graph-data';
import {
  type GraphLayout,
  type GraphOptions,
  type GraphType,
  graphLayout,
} from '../../core/graph/graph-layout';
import { type PathData, tracePath } from '../../core/path/vector-path';
import { placementBox } from '../../core/place/geometry';
import type { Placement, Size } from '../../core/types';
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

/** The layout's outlines as marks, in pixels around the box's middle. */
export function graphMarks(
  layout: GraphLayout,
  box: Size,
  words: PathData[] | null,
  textColor: string,
): VectorMark[] {
  const shift = (point: { x: number; y: number }) => ({
    x: point.x - box.width / 2,
    y: point.y - box.height / 2,
  });
  const marks: VectorMark[] = layout.items.map((item) => ({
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
  }));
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
  can: (props) => googleFamily(props.font) !== null || !writesWords(props),
  async load(props, image): Promise<GraphWords | null> {
    const box = graphBox(props, image);
    const { labels } = layoutOf(props, box);
    if (!labels.length) return { words: [] };
    const words = await outlineWords(props.font, GRAPH_WEIGHT, labels);
    return words ? { words } : null;
  },
  draw(props, image, loaded) {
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
      ),
    };
  },
};
