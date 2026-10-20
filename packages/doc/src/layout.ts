// A design's layout checked by its numbers (docs/desktop-strategy.md §1, C0
// item 4): what sits where on the canvas, and what looks wrong about it —
// text running out of its box or off the canvas, things on top of text,
// items crowding an edge or lost outside the canvas. Pure geometry: the
// pixels (contrast, colors) are measured by whoever renders.

import {
  type Artboard,
  fitAspect,
  getLayerSpec,
  isDistorted,
  type LayerData,
  materialize,
  movesPicture,
  oversetText,
  type Placement,
  pathTextFit,
  pictureMap,
  placementOutline,
  type Rect,
  type Size,
  valuesOf,
  wrappedTextFit,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { placedBox } from './align';
import { artboardAt } from './artboards';
import type { PhotoDocument, Step } from './document';
import { BOARD_TOOL, groupChain, isStepOn, ownStepOf, zoneSpans } from './read';
import { withWraps } from './text-wrap';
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

/**
 * A box on layers that move what is on them (smart objects), where it
 * shows: its outline through each one's transform, the innermost first,
 * as an upright box round it. Others as they are.
 */
function shownBox(
  photo: PhotoDocument,
  step: Step,
  box: Placement,
  frame: Size,
): Placement {
  const board = getTool(BOARD_TOOL);
  if (!board) return box;
  const maps = groupChain(photo.groups, step.groupId).flatMap((id) => {
    // A layer's own transform is its box already.
    if (step.toolId === BOARD_TOOL && step.groupId === id) return [];
    const own = ownStepOf(photo, id);
    if (!own) return [];
    const { placement, source } = valuesOf(board, own);
    const area = source as Rect;
    if (!movesPicture(placement as Placement, area)) return [];
    const map = pictureMap(placement as Placement, frame);
    return [
      ([x, y]: [number, number]): [number, number] =>
        map(
          (x / frame.width - area.x) / area.width,
          (y / frame.height - area.y) / area.height,
        ),
    ];
  });
  if (!maps.length) return box;
  const points = placementOutline(box, frame, 8).map((point) =>
    maps.reduce((at, map) => map(at), point),
  );
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left / frame.width,
    y: top / frame.height,
    width: (Math.max(...xs) - left) / frame.width,
    height: (Math.max(...ys) - top) / frame.height,
    rotation: 0,
  };
}

/** A step drawn in a box on the canvas, as it is drawn. */
export type PlacedItem = {
  step: Step;
  /** Its first layer, with every prop: what it draws and how. */
  layer: LayerData;
  /**
   * Its box as drawn (`drawnPlacement`) in 0–1 units of the canvas (it may
   * reach past it), turned by `rotation`°; on a smart object, the upright
   * box round where it shows.
   */
  box: Placement;
  /** Text: the share of its box its lines run past the bottom (0 when they fit), and whether a word broke. */
  text?: {
    overflow: number;
    broken: boolean;
    hidden?: number;
    overset?: number;
  };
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
    const [layer] = withWraps(photo, step, materialize(tool, step));
    if (!layer) return [];
    const handles = getLayerSpec(layer.kind)?.handles;
    const stored =
      placedBox(step)?.box ??
      (handles?.type === 'transform'
        ? handles.anchor?.box(layer.props, frame)
        : null);
    if (!stored) return [];
    const drawn = drawnPlacement(step, stored, frame, pictureAspect);
    if (layer.kind !== 'text') {
      return [{ step, layer, box: shownBox(photo, step, drawn, frame) }];
    }
    const fit = wrappedTextFit(layer.props, frame);
    const onPath = pathTextFit(layer.props, frame);
    const hidden = onPath?.hidden ?? 0;
    // Text on a path takes up where its letters are, not its path's box.
    const box = onPath?.box ?? drawn;
    const overset = oversetText(layer.props, frame) ?? 0;
    return [
      {
        step,
        layer,
        box: shownBox(photo, step, box, frame),
        text: {
          overflow: fit ? Math.max(0, fit.height / box.height - 1) : 0,
          broken: fit?.broken ?? false,
          ...(hidden ? { hidden } : {}),
          ...(overset ? { overset } : {}),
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
  text?: {
    overflow: number;
    broken: boolean;
    hidden?: number;
    overset?: number;
  };
};

/** What looks wrong about a layout. Shares and gaps are whole percents. */
export type LayoutFinding =
  /** Nothing of it is on the canvas. */
  | { issue: 'outside'; id: string }
  /** Part of it is cut off by the canvas: text at all, anything else mostly. */
  | { issue: 'clipped'; id: string; off: number }
  /** On the canvas but on no artboard: no page shows it. */
  | { issue: 'off-artboard'; id: string }
  /**
   * Part of it is off the artboard it is on (`artboard`, its name), so
   * that page cuts it: text at all, anything else mostly.
   */
  | { issue: 'artboard-edge'; id: string; artboard: string; off: number }
  /** Wrapped text runs past the bottom of its box, by this share of the box. */
  | { issue: 'overflow'; id: string; by: number }
  /** Text on a path is longer than its path: these letters are left out. */
  | { issue: 'past-path'; id: string; letters: number }
  /** Area type or threaded text has more than its shape and boxes hold: these letters are left out. */
  | { issue: 'overset'; id: string; letters: number }
  /** A word is wider than the text's box, so it breaks mid-word. */
  | { issue: 'broken-word'; id: string }
  /** Two items cover each other: this share of the smaller one. */
  | { issue: 'overlap'; ids: [string, string]; share: number }
  /**
   * Closer to the edge of the canvas (or of its artboard) than the margin,
   * by this gap (% of that one's shorter side).
   */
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
 * How an item sits in a region it should keep within (the canvas, or the
 * artboard it is on): `off`, the share of it cut off when that counts
 * (text at all, anything else when mostly); `bleeds` when a little runs
 * off on purpose (a band, a background); else `gap`, its room to the
 * nearest edge in pixels.
 */
function sitting(
  item: LayoutItem,
  b: Bounds,
  region: Bounds,
): { off: number } | 'bleeds' | { gap: number } {
  const area = areaOf(b);
  const off = area > 0 ? 1 - areaOf(meet(b, region)) / area : 1;
  if (item.text ? off > 0.005 : off > 0.5) return { off };
  if (off > 0.005) return 'bleeds';
  return {
    gap: Math.min(
      b.left - region.left,
      b.top - region.top,
      region.right - b.right,
      region.bottom - b.bottom,
    ),
  };
}

/**
 * Checks a layout: items bottom to top on a frame of `frame` pixels, with
 * `margin` (a share of the shorter side) as the room an item should keep
 * from an edge unless it bleeds off it. With `artboards` (pixels of the
 * frame), each item keeps within the page it is on as it does within the
 * canvas, and its room is to that page's edges. Whatever is outside comes
 * first, then what is cut, then overlaps, then crowded edges.
 */
export function layoutFindings(
  items: readonly LayoutItem[],
  frame: Size,
  margin = 0.03,
  artboards: readonly Artboard[] = [],
): LayoutFinding[] {
  const canvas: Bounds = {
    left: 0,
    top: 0,
    right: frame.width,
    bottom: frame.height,
  };
  const pages = artboards.map(
    (board): Bounds => ({
      left: board.x,
      top: board.y,
      right: board.x + board.width,
      bottom: board.y + board.height,
    }),
  );
  const bounds = items.map((item) => boundsOf(item, frame));
  const outside: LayoutFinding[] = [];
  const cut: LayoutFinding[] = [];
  const overlaps: LayoutFinding[] = [];
  const edges: LayoutFinding[] = [];
  items.forEach((item, i) => {
    const b = bounds[i];
    if (areaOf(meet(b, canvas)) <= 0) {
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
    if (item.text?.hidden) {
      cut.push({ issue: 'past-path', id: item.id, letters: item.text.hidden });
    }
    if (item.text?.overset) {
      cut.push({ issue: 'overset', id: item.id, letters: item.text.overset });
    }
    if (item.text?.broken) cut.push({ issue: 'broken-word', id: item.id });
    let on = sitting(item, b, canvas);
    if (typeof on === 'object' && 'off' in on) {
      cut.push({
        issue: 'clipped',
        id: item.id,
        off: Math.max(1, percent(on.off)),
      });
      return;
    }
    let region = canvas;
    if (pages.length) {
      const page = artboardAt(artboards, {
        x: b.left,
        y: b.top,
        width: b.right - b.left,
        height: b.bottom - b.top,
      });
      if (page < 0) {
        outside.push({ issue: 'off-artboard', id: item.id });
        return;
      }
      region = pages[page];
      const there = sitting(item, b, region);
      if (typeof there === 'object' && 'off' in there) {
        cut.push({
          issue: 'artboard-edge',
          id: item.id,
          artboard: artboards[page].name,
          off: Math.max(1, percent(there.off)),
        });
        return;
      }
      if (on !== 'bleeds') on = there;
    }
    if (on === 'bleeds') return;
    const short = Math.min(
      region.right - region.left,
      region.bottom - region.top,
    );
    // Touching an edge is a choice (a band, a background); nearly is not.
    if (on.gap > 0.5 && on.gap < margin * short) {
      edges.push({
        issue: 'edge',
        id: item.id,
        gap: Math.round((on.gap / short) * 1000) / 10,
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
