import {
  getLayerSpec,
  movesPicture,
  type Placement,
  placementBounds,
  type Rect,
  type Size,
} from '@photo/engine';

import { artboardsOf } from '../canvas/artboards';
import { drawnPlacement, type PictureAspect } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { BOARD_TOOL, groupChain, keepIndex, ownStepOf, stepOf } from '../read';
import { stepLayers } from '../step-layers';
import { isHeld } from './locks';
import { moveAll, movedBy } from './transform';

/** Lining items up, as Illustrator's Align does. */
export type Alignment =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  /** Equal room between them, side by side or top to bottom (three or more). */
  | 'distribute-horizontal'
  | 'distribute-vertical'
  /** Their left edges, centers, right edges … evenly apart (three or more). */
  | 'distribute-left'
  | 'distribute-centers'
  | 'distribute-right'
  | 'distribute-top'
  | 'distribute-middles'
  | 'distribute-bottom';

/**
 * What they line up to, as Illustrator's Align To: the box around them all
 * (`selection`, one item: the canvas), the `canvas`, the `artboard` they
 * are on (or one, by its name), or one of them, the key object, which stays
 * put (its step or group id). `spacing` (0–1 of the frame along the way
 * they go) spaces them exactly that far apart when distributing equal
 * room, from the key object or the first. `frame` is the picture the
 * layers draw on, in pixels: with it what shows lines up, text filling its
 * box and pictures drawn whole taking their own shape in it
 * (`pictureAspect` gives a picture's), and turned boxes are measured true
 * on a frame that is not square.
 */
export type AlignOptions = {
  to?: 'selection' | 'canvas' | 'artboard' | (string & {});
  spacing?: number;
  frame?: Size;
  pictureAspect?: PictureAspect;
};

/** Which edge each distributing by edges reads, and along which axis. */
const EDGES: Partial<Record<Alignment, { across: boolean; at: number }>> = {
  'distribute-left': { across: true, at: 0 },
  'distribute-centers': { across: true, at: 0.5 },
  'distribute-right': { across: true, at: 1 },
  'distribute-top': { across: false, at: 0 },
  'distribute-middles': { across: false, at: 0.5 },
  'distribute-bottom': { across: false, at: 1 },
};

/** A step drawn in a box that can be moved: where the box is and which prop holds it. */
export type Placed = { step: Step; path: string; box: Placement };

/**
 * The box a step draws in, when it has one that moves: the first layer's
 * transform handle (text, shapes, images, fills). Text in a fixed spot
 * (bottom right …) has no box of its own and is left as it is.
 */
export function placedBox(step: Step): Omit<Placed, 'step'> | null {
  const [first] = stepLayers(step) ?? [];
  if (!first) return null;
  const handles = getLayerSpec(first.kind)?.handles;
  if (handles?.type !== 'transform') return null;
  if (
    handles.anchor &&
    first.props[handles.anchor.prop] !== handles.anchor.free
  ) {
    return null;
  }
  const box = first.props[handles.prop] as Placement | undefined;
  return box ? { path: `${first.id}.${handles.prop}`, box } : null;
}

/** The layer a board's own step stands for; any other id as it is. */
export const layerOf = (photo: PhotoDocument, id: string) => {
  if (photo.groups[id]) return id;
  const step = stepOf(photo, id);
  return step?.toolId === BOARD_TOOL && step.groupId ? step.groupId : id;
};

/**
 * What the ids named reach, step by step: which of them it goes with (the
 * outermost), and the box to move. A layer that shows what is on it moved
 * (a smart object) goes by its own box, as the one picture it is: what is
 * on it is left out. A step without a box is there too (`placed` null): a
 * layer's own mask goes with the layer. A locked one stays put, for an
 * agent as on the canvas.
 */
export function reachOf(
  photo: PhotoDocument,
  ids: readonly string[],
): Map<string, { of: string; placed: Placed | null }> {
  // Thousands of steps, each asking which layers it is on.
  keepIndex(photo);
  const wanted = new Set(ids.map((id) => layerOf(photo, id)));
  const pictures = new Map<string, Placed | null>();
  /** A layer's own box, when it moves what is on it, or came as one picture. */
  const pictureOf = (groupId: string) => {
    let found = pictures.get(groupId);
    if (found !== undefined) return found;
    found = null;
    const own = ownStepOf(photo, groupId);
    const [layer] = own ? (stepLayers(own) ?? []) : [];
    const box = layer?.props.placement as Placement | undefined;
    if (
      own &&
      box &&
      (photo.groups[groupId]?.from?.picture ||
        movesPicture(box, layer.props.source as Rect | undefined))
    ) {
      found = { step: own, path: `${layer.id}.placement`, box };
    }
    pictures.set(groupId, found);
    return found;
  };
  const out = new Map<string, { of: string; placed: Placed | null }>();
  for (const step of photo.steps) {
    const chain = groupChain(photo.groups, step.groupId);
    const at = chain.findLastIndex((id) => wanted.has(id));
    const of = at >= 0 ? chain[at] : wanted.has(step.id) ? step.id : null;
    if (of === null || isHeld(photo, step, 'place')) continue;
    const picture = chain
      .slice(0, at + 1)
      .findLast((id) => pictureOf(id) !== null);
    if (picture !== undefined) {
      const placed = pictureOf(picture);
      if (placed?.step.id === step.id) out.set(step.id, { of, placed });
      continue;
    }
    const box = placedBox(step);
    out.set(step.id, { of, placed: box && { step, ...box } });
  }
  return out;
}

/** The boxes that move of the steps named, a group's id naming the steps in it. */
export const placedOf = (
  photo: PhotoDocument,
  ids: readonly string[],
): Placed[] =>
  [...reachOf(photo, ids).values()].flatMap(({ placed }) => placed ?? []);

/** One thing as it is lined up: a step, or a layer with all that is on it. */
export type Thing = {
  id: string;
  /** What moves with it. */
  items: Placed[];
  /** The upright box round what shows of it, 0–1 of the frame. */
  box: Rect;
};

const SQUARE: Size = { width: 1, height: 1 };

/** The things `ids` name, in that order: each once, and none that is on another of them. */
export function thingsOf(
  photo: PhotoDocument,
  ids: readonly string[],
  { frame, pictureAspect }: Pick<AlignOptions, 'frame' | 'pictureAspect'> = {},
): Thing[] {
  const items = new Map<string, Placed[]>();
  for (const { of, placed } of reachOf(photo, ids).values()) {
    if (!placed) continue;
    const together = items.get(of);
    if (together) together.push(placed);
    else items.set(of, [placed]);
  }
  return [...new Set(ids.map((id) => layerOf(photo, id)))].flatMap((id) => {
    const own = items.get(id);
    if (!own) return [];
    let [left, top] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
    let [right, bottom] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const { step, box } of own) {
      const drawn = frame
        ? drawnPlacement(step, box, frame, pictureAspect)
        : box;
      const { x, y, width, height } = placementBounds(drawn, frame ?? SQUARE);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + width);
      bottom = Math.max(bottom, y + height);
    }
    const box = { x: left, y: top, width: right - left, height: bottom - top };
    return [{ id, items: own, box }];
  });
}

const LABELS: Record<Alignment, string> = {
  left: 'Align left',
  center: 'Align centers',
  right: 'Align right',
  top: 'Align top',
  middle: 'Align middles',
  bottom: 'Align bottom',
  'distribute-horizontal': 'Distribute across',
  'distribute-vertical': 'Distribute down',
  'distribute-left': 'Distribute left edges',
  'distribute-centers': 'Distribute centers',
  'distribute-right': 'Distribute right edges',
  'distribute-top': 'Distribute top edges',
  'distribute-middles': 'Distribute middles',
  'distribute-bottom': 'Distribute bottom edges',
};

type Axis = 'x' | 'y';
/** Where a thing starts on an axis, and how long it is there. */
const span = (box: Rect, axis: Axis) =>
  axis === 'x'
    ? { from: box.x, size: box.width }
    : { from: box.y, size: box.height };

/** The box around boxes. */
const around = (boxes: readonly Rect[]): Rect => {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

/** The artboard a box is on, 0–1 of the frame: the one it covers most of, else the nearest. */
function artboardUnder(
  photo: PhotoDocument,
  box: Rect,
  frame: Size,
  name?: string,
): Rect | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  let best: { rect: Rect; shared: number; far: number } | null = null;
  for (const board of boards) {
    const rect = {
      x: board.x / frame.width,
      y: board.y / frame.height,
      width: board.width / frame.width,
      height: board.height / frame.height,
    };
    if (name !== undefined) {
      if (board.name === name) return rect;
      continue;
    }
    const lap = (axis: Axis) => {
      const [a, b] = [span(box, axis), span(rect, axis)];
      return (
        Math.min(a.from + a.size, b.from + b.size) - Math.max(a.from, b.from)
      );
    };
    const [w, h] = [lap('x'), lap('y')];
    const shared = w > 0 && h > 0 ? w * h : 0;
    const far = Math.hypot(
      Math.max(0, -w) * frame.width,
      Math.max(0, -h) * frame.height,
    );
    if (
      !best ||
      shared > best.shared ||
      (shared === best.shared && far < best.far)
    ) {
      best = { rect, shared, far };
    }
  }
  return best?.rect ?? null;
}

/**
 * How far each goes along an axis when spaced: `at` null by the room
 * between them, else by that share of each. `area` is what they are spread
 * across from edge to edge; without it the outermost two stay.
 */
function spread(
  things: readonly Thing[],
  axis: Axis,
  at: number | null,
  { area, spacing, key }: { area?: Rect; spacing?: number; key?: string },
): Map<string, number> {
  const share = at ?? 0;
  const refOf = ({ box }: Thing) => {
    const { from, size } = span(box, axis);
    return from + size * share;
  };
  const sorted = [...things].sort((a, b) => refOf(a) - refOf(b));
  const goes = new Map<string, number>();
  const first = span(sorted[0].box, axis);
  const last = span(sorted[sorted.length - 1].box, axis);
  const ends = area
    ? span(area, axis)
    : { from: first.from, size: last.from + last.size - first.from };
  if (at !== null) {
    const start = ends.from + first.size * at;
    const end = ends.from + ends.size - last.size * (1 - at);
    const pitch = (end - start) / (sorted.length - 1);
    sorted.forEach((thing, k) => {
      goes.set(thing.id, start + pitch * k - refOf(thing));
    });
    return goes;
  }
  const filled = sorted.reduce((sum, { box }) => sum + span(box, axis).size, 0);
  const gap = spacing ?? (ends.size - filled) / (sorted.length - 1);
  // Exactly `spacing` apart: out from the one that stays, else the first.
  const stays =
    spacing === undefined
      ? 0
      : Math.max(
          0,
          sorted.findIndex(({ id }) => id === key),
        );
  let next =
    spacing === undefined ? ends.from : span(sorted[stays].box, axis).from;
  for (let k = stays; k < sorted.length; k++) {
    const { from, size } = span(sorted[k].box, axis);
    goes.set(sorted[k].id, next - from);
    next += size + gap;
  }
  next = span(sorted[stays].box, axis).from;
  for (let k = stays - 1; k >= 0; k--) {
    const { from, size } = span(sorted[k].box, axis);
    next -= size + gap;
    goes.set(sorted[k].id, next - from);
  }
  return goes;
}

/** Which way each lining up goes, and the part of the things that meets the same part of what they line up to. */
const SIDES: Partial<Record<Alignment, { axis: Axis; at: number }>> = {
  left: { axis: 'x', at: 0 },
  center: { axis: 'x', at: 0.5 },
  right: { axis: 'x', at: 1 },
  top: { axis: 'y', at: 0 },
  middle: { axis: 'y', at: 0.5 },
  bottom: { axis: 'y', at: 1 },
};

/**
 * Lines up what shows of `ids` (steps, or layers with all that is on them,
 * each as one thing): one to the canvas, two or more to the box around
 * them all, or to the canvas, an artboard or a key object as `options.to`
 * says (the key stays put). Distributing spaces three or more evenly
 * between the outermost two (two or more from edge to edge of the canvas
 * or artboard), by the room between them or by an edge; with
 * `options.spacing`, two or more exactly that far apart. A turned, slanted
 * or bent one goes by the upright box round what shows. Null when there is
 * nothing to move.
 */
export function alignSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: Alignment,
  { to = 'selection', spacing, frame, pictureAspect }: AlignOptions = {},
): Edit | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const board = boards.some(({ name }) => name === to) ? to : undefined;
  const key =
    to === 'selection' || to === 'canvas' || to === 'artboard' || board
      ? undefined
      : layerOf(photo, to);
  // A key object lines the others up whether or not it is named among them.
  const things = thingsOf(photo, key ? [...ids, key] : ids, {
    frame,
    pictureAspect,
  });
  if (!things.length) return null;
  const keyThing = key ? things.find(({ id }) => id === key) : undefined;
  if (key && !keyThing) return null;
  const all = around(things.map(({ box }) => box));
  const area =
    to === 'canvas'
      ? { x: 0, y: 0, width: 1, height: 1 }
      : (to === 'artboard' || board) && frame
        ? (artboardUnder(photo, all, frame, board) ?? undefined)
        : undefined;
  if ((to === 'artboard' || board) && !area) return null;
  const side = SIDES[how];
  let axis: Axis;
  let goes: Map<string, number>;
  if (side) {
    axis = side.axis;
    const target = span(
      area ??
        keyThing?.box ??
        (things.length === 1 ? { x: 0, y: 0, width: 1, height: 1 } : all),
      axis,
    );
    goes = new Map(
      things.map(({ id, box }) => {
        const { from, size } = span(box, axis);
        return [
          id,
          target.from + target.size * side.at - from - size * side.at,
        ];
      }),
    );
  } else {
    const edges = EDGES[how];
    const spaced = spacing !== undefined && !edges;
    if (things.length < (spaced || area ? 2 : 3)) return null;
    axis = (edges ? edges.across : how === 'distribute-horizontal') ? 'x' : 'y';
    goes = spread(things, axis, edges ? edges.at : null, {
      area,
      ...(spaced ? { spacing } : {}),
      key,
    });
  }
  if (keyThing && side) goes.delete(keyThing.id);
  const made = moveAll(
    photo,
    things.flatMap(({ id }) => {
      const by = goes.get(id) ?? 0;
      if (Math.abs(by) < 1e-9) return [];
      return [
        { ids: [id], ...movedBy(axis === 'x' ? by : 0, axis === 'y' ? by : 0) },
      ];
    }),
    frame,
  );
  return (
    made && {
      label: LABELS[how],
      steps: made.steps,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/**
 * The room between things along an axis, when it is the same between all
 * of them (within a hundredth of a pixel), in pixels of the frame; null
 * when it is not, or there are fewer than two.
 */
export function spacingOf(
  photo: PhotoDocument,
  ids: readonly string[],
  axis: 'x' | 'y',
  frame: Size,
  pictureAspect?: PictureAspect,
): number | null {
  const spans = thingsOf(photo, ids, { frame, pictureAspect })
    .map(({ box }) => span(box, axis))
    .sort((a, b) => a.from - b.from);
  if (spans.length < 2) return null;
  const length = axis === 'x' ? frame.width : frame.height;
  const gaps = spans
    .slice(1)
    .map((each, k) => (each.from - spans[k].from - spans[k].size) * length);
  const [first] = gaps;
  return gaps.every((gap) => Math.abs(gap - first) < 0.01) ? first : null;
}
