// A design's layout checked by its numbers (docs/desktop-strategy.md §1, C0
// item 4): what sits where on the canvas, and what looks wrong about it —
// text running out of its box or off the canvas, things on top of text,
// items crowding an edge or lost outside the canvas. Pure geometry: the
// pixels (contrast, colors) are measured by whoever renders.

import {
  type Artboard,
  fitAspect,
  flowedTextFit,
  getLayerSpec,
  isDistorted,
  type LayerData,
  type Placement,
  pathTextFit,
  pictureMap,
  placementOutline,
  type Rect,
  type Size,
  wrappedTextFit,
} from '@photo/engine';
import type { PhotoDocument, Step } from '../document';
import { placedBox } from '../layers/align';
import { boardMove } from '../layers/board-move';
import { turnedBounds } from '../layers/transform';
import {
  BOARD_TOOL,
  groupChain,
  isStepOn,
  ownStepOf,
  zoneSpans,
} from '../read';
import { stepLayers } from '../step-layers';
import { withWraps } from '../text/text-wrap';
import { artboardAt } from './artboards';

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
  const [layer] = stepLayers(step) ?? [];
  const aspect = layer ? drawnAspect(layer, pictureAspect) : 0;
  return aspect > 0 && !isDistorted(box)
    ? { ...box, ...fitAspect(box, aspect, frame) }
    : box;
}

type Point = [number, number];

/**
 * The layers a step is on that move what is on them (smart objects), the
 * innermost first: each one's transform and the part of it that goes there.
 */
function movingBoards(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
): { placement: Placement; area: Rect }[] {
  return groupChain(photo.groups, step.groupId).flatMap((id) => {
    // A layer's own transform is its box already.
    if (step.toolId === BOARD_TOOL && step.groupId === id) return [];
    // At places of the photo already, after that layer moved its picture.
    if (step.onShown && step.groupId === id) return [];
    const own = ownStepOf(photo, id);
    const move = own && boardMove(own);
    return move ? [{ placement: move.placement, area: move.source }] : [];
  });
}

/**
 * Whether a step shows somewhere else than its box says: it is on a layer
 * that moves what is on it (a smart object). The canvas picks it where it
 * shows, but moves it only in its settings.
 */
export const showsThrough = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
) => movingBoards(photo, step).length > 0;

/**
 * Where a point of the frame (pixels) a step draws at shows, through the
 * layers that move what is on them (smart objects), the innermost first.
 * None when nothing moves it.
 */
function shownMaps(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  frame: Size,
): ((point: Point) => Point)[] {
  return movingBoards(photo, step).map(({ placement, area }) => {
    const map = pictureMap(placement, frame);
    return ([x, y]: Point): Point =>
      map(
        (x / frame.width - area.x) / area.width,
        (y / frame.height - area.y) / area.height,
      );
  });
}

/** Where a point a step draws at (pixels of the frame) shows, on layers that move what is on them; null on none. */
export function shownPoint(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  frame: Size,
): ((point: Point) => Point) | null {
  const maps = shownMaps(photo, step, frame);
  return maps.length
    ? (point) => maps.reduce((at, map) => map(at), point)
    : null;
}

/**
 * A box on layers that move what is on them (smart objects), where it
 * shows: its corners through each one's transform, the innermost first,
 * as the box turned along them (a line of a label in perspective leans
 * with its face). Others as they are.
 */
export function shownPlacement(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  box: Placement,
  frame: Size,
): Placement {
  const maps = shownMaps(photo, step, frame);
  if (!maps.length) return box;
  const [topLeft, topRight, bottomRight, bottomLeft] = placementOutline(
    box,
    frame,
    1,
  ).map((point) => maps.reduce((at, map) => map(at), point));
  const span = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const width = (span(topLeft, topRight) + span(bottomLeft, bottomRight)) / 2;
  const height = (span(topLeft, bottomLeft) + span(topRight, bottomRight)) / 2;
  const across = (side: 0 | 1) =>
    (topRight[side] - topLeft[side] + bottomRight[side] - bottomLeft[side]) / 2;
  const middle = (side: 0 | 1) =>
    (topLeft[side] + topRight[side] + bottomRight[side] + bottomLeft[side]) / 4;
  return {
    x: (middle(0) - width / 2) / frame.width,
    y: (middle(1) - height / 2) / frame.height,
    width: width / frame.width,
    height: height / frame.height,
    rotation:
      Math.round(((Math.atan2(across(1), across(0)) * 180) / Math.PI) * 10) /
      10,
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
  text?: TextFit;
};

/**
 * How text fits: the share of its box its lines run past the bottom (0
 * when they fit), whether a word broke, letters left past its path's end
 * or its frames; on a path or flowing, each piece's corners in 0–1 of the
 * canvas (`cells`: a ring of letters covers its ring, not the middle of its
 * box; lines wrapped round a layer leave it uncovered).
 */
export type TextFit = {
  overflow: number;
  broken: boolean;
  hidden?: number;
  overset?: number;
  cells?: Point[][];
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
  return photo.steps
    .slice(start, end)
    .flatMap((step) =>
      isStepOn(photo, step)
        ? (placedItem(photo, step, frame, pictureAspect) ?? [])
        : [],
    );
}

/** What one step draws in a box, shown or not (`placedItems`); null when it draws in none. */
export function placedItem(
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
  step: Step,
  frame: Size,
  pictureAspect?: PictureAspect,
): PlacedItem | null {
  const [layer] = withWraps(photo, step, stepLayers(step) ?? []);
  if (!layer) return null;
  const handles = getLayerSpec(layer.kind)?.handles;
  const stored =
    placedBox(step)?.box ??
    (handles?.type === 'transform'
      ? handles.anchor?.box(layer.props, frame)
      : null);
  if (!stored) return null;
  const drawn = drawnPlacement(step, stored, frame, pictureAspect);
  if (layer.kind !== 'text') {
    return { step, layer, box: shownPlacement(photo, step, drawn, frame) };
  }
  const fit = wrappedTextFit(layer.props, frame);
  const onPath = pathTextFit(layer.props, frame);
  const flowed = flowedTextFit(layer.props, frame);
  const hidden = onPath?.hidden ?? 0;
  // Text on a path takes up where its letters are, not its path's box.
  const box = onPath?.box ?? drawn;
  const overset = flowed?.hidden ?? 0;
  // Where the letters are: round a path, or the lines of flowed text
  // (wrapped round a layer, on into its next boxes).
  const pieces = onPath ?? flowed;
  const maps = pieces?.cells.length ? shownMaps(photo, step, frame) : [];
  const cells = pieces?.cells.map((cell) =>
    cell.map((point): Point => {
      const [x, y] = maps.reduce((at, map) => map(at), point);
      return [x / frame.width, y / frame.height];
    }),
  );
  return {
    step,
    layer,
    box: shownPlacement(photo, step, box, frame),
    text: {
      overflow: fit ? Math.max(0, fit.height / box.height - 1) : 0,
      broken: fit?.broken ?? false,
      ...(hidden ? { hidden } : {}),
      ...(overset ? { overset } : {}),
      ...(cells?.length ? { cells } : {}),
    },
  };
}

/** An item as the layout check takes it. */
export type LayoutItem = {
  id: string;
  box: Placement;
  /** Text, with how far it runs past its box (a share of the box's height). */
  text?: TextFit;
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
 * What an item covers in pixels as drawn, as convex pieces: its box's
 * corners, turned and slanted (text running past its box, taller); text
 * on a path or flowing, each piece's.
 */
function outlinesOf({ box, text }: LayoutItem, frame: Size): Point[][] {
  if (text?.cells?.length) {
    return text.cells.map((cell) =>
      cell.map(([x, y]): Point => [x * frame.width, y * frame.height]),
    );
  }
  const drawn = { ...box, height: box.height * (1 + (text?.overflow ?? 0)) };
  return [placementOutline(drawn, frame, 1)];
}

/** A polygon's area, signed by which way it winds. */
const signedArea = (polygon: readonly Point[]) =>
  polygon.reduce((sum, [x, y], i) => {
    const [nx, ny] = polygon[(i + 1) % polygon.length];
    return sum + x * ny - nx * y;
  }, 0) / 2;

const polygonArea = (polygon: readonly Point[]) =>
  Math.abs(signedArea(polygon));

/** The part of convex `subject` inside convex `clip` (Sutherland–Hodgman). */
function clipConvex(subject: Point[], clip: readonly Point[]): Point[] {
  const turn = Math.sign(signedArea(clip)) || 1;
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i += 1) {
    const a = clip[i];
    const b = clip[(i + 1) % clip.length];
    const side = ([x, y]: Point) =>
      turn * ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j += 1) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out;
}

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
  // Overlaps by the shapes drawn: turned and slanted boxes (a line of a
  // label in perspective), letters on a path, cover only what they cover.
  const outlines = items.map((item) => outlinesOf(item, frame));
  const areas = outlines.map((pieces) =>
    pieces.reduce((sum, piece) => sum + polygonArea(piece), 0),
  );
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      if (!areaOf(meet(bounds[i], bounds[j]))) continue;
      let common = 0;
      for (const piece of outlines[i]) {
        for (const other of outlines[j]) {
          common += polygonArea(clipConvex(piece, other));
        }
      }
      if (!common) continue;
      const smaller = Math.min(areas[i], areas[j]);
      const share = smaller > 0 ? common / smaller : 0;
      const textOf = [a, b].filter((item) => item.text);
      const flagged =
        textOf.length === 2
          ? share > 0.02
          : textOf.length === 1
            ? // Text on a bar or a badge sits inside it: that is the design.
              share > 0.02 && common / areas[a.text ? i : j] < 0.98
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
