// A design's layout checked by its numbers (docs/desktop-strategy.md §1, C0
// item 4): what sits where on the canvas, and what looks wrong about it —
// text running out of its box or off the canvas, things on top of text,
// items crowding an edge or lost outside the canvas. Pure geometry: the
// pixels (contrast, colors) are measured by whoever renders.

import {
  fitAspect,
  getLayerSpec,
  isDistorted,
  type LayerData,
  materialize,
  type Placement,
  type Size,
  wrappedTextFit,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { placedBox } from './align';
import type { PhotoDocument, Step } from './document';
import { isStepOn, zoneSpans } from './read';
import { turnedBounds } from './transform';

/** Width over height of an open photo's picture, by id; 0 when unknown. */
export type PictureAspect = (photoId: string) => number;

/**
 * The width over height of what a layer draws in its box when that is not
 * the box's own: a picture drawn whole (its photo's, from `pictureAspect`)
 * or text that fills its box (measured where text can be). 0 when it
 * takes the box's shape.
 */
export function drawnAspect(
  layer: LayerData,
  pictureAspect?: PictureAspect,
): number {
  const handles = getLayerSpec(layer.kind)?.handles;
  if (handles?.type !== 'transform') return 0;
  const pictures = handles.shapeOf
    ? (layer.props[handles.shapeOf] as string[] | undefined)
    : undefined;
  if (layer.props.fit === 'contain' && pictures?.[0]) {
    return pictureAspect?.(pictures[0]) ?? 0;
  }
  return handles.aspect ? handles.aspect(layer.props) : 0;
}

/**
 * The box a step draws in, as drawn: `box` (its stored or anchored one)
 * fitted to the shape of what it holds, in a frame of `frame` pixels. A
 * bent picture fills its box, whatever its shape. The canvas's handles
 * and the layout check measure the same box.
 */
export function drawnPlacement(
  step: Step,
  box: Placement,
  frame: Size,
  pictureAspect?: PictureAspect,
): Placement {
  const tool = getTool(step.toolId);
  const [layer] = tool ? materialize(tool, step) : [];
  const aspect = layer ? drawnAspect(layer, pictureAspect) : 0;
  return aspect > 0 && !isDistorted(box)
    ? { ...box, ...fitAspect(box, aspect, frame) }
    : box;
}

/** A step drawn in a box on the canvas, as it is drawn. */
export type PlacedItem = {
  step: Step;
  /** Its first layer, with every prop: what it draws and how. */
  layer: LayerData;
  /**
   * Its box as drawn (`drawnPlacement`) in 0–1 units of the canvas (it may
   * reach past it), turned by `rotation`°.
   */
  box: Placement;
  /** Text: the share of its box its lines run past the bottom (0 when they fit), and whether a word broke. */
  text?: { overflow: number; broken: boolean };
};

/**
 * What the visible layers draw in boxes, bottom to top: text, shapes,
 * images and fills placed anywhere, and text in a fixed spot (where it can
 * be measured). `frame` is the canvas in pixels, as the layers draw on it;
 * `pictureAspect` gives the shape of the photos images draw whole.
 */
export function placedItems(
  photo: PhotoDocument,
  frame: Size,
  pictureAspect?: PictureAspect,
): PlacedItem[] {
  const [start, end] = zoneSpans(photo).layer;
  return photo.steps.slice(start, end).flatMap((step): PlacedItem[] => {
    if (!isStepOn(photo, step)) return [];
    const tool = getTool(step.toolId);
    if (!tool) return [];
    const [layer] = materialize(tool, step);
    if (!layer) return [];
    const handles = getLayerSpec(layer.kind)?.handles;
    const stored =
      placedBox(step)?.box ??
      (handles?.type === 'transform'
        ? handles.anchor?.box(layer.props, frame)
        : null);
    if (!stored) return [];
    const box = drawnPlacement(step, stored, frame, pictureAspect);
    if (layer.kind !== 'text') return [{ step, layer, box }];
    const fit = wrappedTextFit(layer.props, frame);
    return [
      {
        step,
        layer,
        box,
        text: {
          overflow: fit ? Math.max(0, fit.height / box.height - 1) : 0,
          broken: fit?.broken ?? false,
        },
      },
    ];
  });
}

/** An item as the layout check takes it. */
export type LayoutItem = {
  id: string;
  box: Placement;
  /** Text, with how far it runs past its box (a share of the box's height). */
  text?: { overflow: number; broken: boolean };
};

/** What looks wrong about a layout. Shares and gaps are whole percents. */
export type LayoutFinding =
  /** Nothing of it is on the canvas. */
  | { issue: 'outside'; id: string }
  /** Part of it is cut off by the canvas: text at all, anything else mostly. */
  | { issue: 'clipped'; id: string; off: number }
  /** Wrapped text runs past the bottom of its box, by this share of the box. */
  | { issue: 'overflow'; id: string; by: number }
  /** A word is wider than the text's box, so it breaks mid-word. */
  | { issue: 'broken-word'; id: string }
  /** Two items cover each other: this share of the smaller one. */
  | { issue: 'overlap'; ids: [string, string]; share: number }
  /** Closer to the canvas edge than the margin, by this gap (% of the shorter side). */
  | { issue: 'edge'; id: string; gap: number };

type Bounds = { left: number; top: number; right: number; bottom: number };

/** The upright box around what an item draws (turned, slanted, bent), in pixels of the frame. */
function boundsOf({ box, text }: LayoutItem, frame: Size): Bounds {
  // Wrapped text that runs past its box takes the room it is drawn in.
  const drawn = { ...box, height: box.height * (1 + (text?.overflow ?? 0)) };
  const { x, y, width, height } = turnedBounds(drawn, frame);
  return {
    left: x * frame.width,
    top: y * frame.height,
    right: (x + width) * frame.width,
    bottom: (y + height) * frame.height,
  };
}

const areaOf = (b: Bounds) =>
  Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

const meet = (a: Bounds, b: Bounds): Bounds => ({
  left: Math.max(a.left, b.left),
  top: Math.max(a.top, b.top),
  right: Math.min(a.right, b.right),
  bottom: Math.min(a.bottom, b.bottom),
});

const percent = (share: number) => Math.round(share * 100);

/**
 * Checks a layout: items bottom to top on a frame of `frame` pixels, with
 * `margin` (a share of the shorter side) as the room an item should keep
 * from an edge unless it bleeds off it. Whatever is outside comes first,
 * then what is cut, then overlaps, then crowded edges.
 */
export function layoutFindings(
  items: readonly LayoutItem[],
  frame: Size,
  margin = 0.03,
): LayoutFinding[] {
  const canvas: Bounds = {
    left: 0,
    top: 0,
    right: frame.width,
    bottom: frame.height,
  };
  const short = Math.min(frame.width, frame.height);
  const bounds = items.map((item) => boundsOf(item, frame));
  const outside: LayoutFinding[] = [];
  const cut: LayoutFinding[] = [];
  const overlaps: LayoutFinding[] = [];
  const edges: LayoutFinding[] = [];
  items.forEach((item, i) => {
    const b = bounds[i];
    const area = areaOf(b);
    const shown = area > 0 ? areaOf(meet(b, canvas)) / area : 0;
    if (shown <= 0) {
      outside.push({ issue: 'outside', id: item.id });
      return;
    }
    if (item.text && item.text.overflow > 0.02) {
      cut.push({
        issue: 'overflow',
        id: item.id,
        by: percent(item.text.overflow),
      });
    }
    if (item.text?.broken) cut.push({ issue: 'broken-word', id: item.id });
    const off = 1 - shown;
    if (item.text ? off > 0.005 : off > 0.5) {
      cut.push({
        issue: 'clipped',
        id: item.id,
        off: Math.max(1, percent(off)),
      });
      return;
    }
    if (off > 0.005) return;
    const gap = Math.min(
      b.left,
      b.top,
      frame.width - b.right,
      frame.height - b.bottom,
    );
    // Touching an edge is a choice (a band, a background); nearly is not.
    if (gap > 0.5 && gap < margin * short) {
      edges.push({
        issue: 'edge',
        id: item.id,
        gap: Math.round((gap / short) * 1000) / 10,
      });
    }
  });
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      const common = areaOf(meet(bounds[i], bounds[j]));
      if (!common) continue;
      const smaller = Math.min(areaOf(bounds[i]), areaOf(bounds[j]));
      const share = smaller > 0 ? common / smaller : 0;
      const textOf = [a, b].filter((item) => item.text);
      const flagged =
        textOf.length === 2
          ? share > 0.02
          : textOf.length === 1
            ? // Text on a bar or a badge sits inside it: that is the design.
              share > 0.02 && common / areaOf(bounds[a.text ? i : j]) < 0.98
            : share > 0.1 && share < 0.9;
      if (flagged) {
        overlaps.push({
          issue: 'overlap',
          ids: [a.id, b.id],
          share: percent(share),
        });
      }
    }
  }
  return [...outside, ...cut, ...overlaps, ...edges];
}
