import { getLayerSpec, type Placement, type Size } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { followed } from './followed';
import { drawnPlacement, type PictureAspect } from './layout';
import { placeBox } from './linked-mask';
import { inGroup, isStepLocked } from './read';
import { stepLayers } from './step-layers';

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
 * (`selection`, one item: the canvas), the `canvas`, or one of them, the
 * key object, which stays put (its step or group id). `spacing` (0–1 of
 * the frame along the way they go) spaces them exactly that far apart
 * when distributing equal room, from the key object or the first. With
 * `frame` (the picture the layers draw on, in pixels), what is drawn lines
 * up, as Illustrator aligns what shows: text filling its box and pictures
 * drawn whole take their own shape in it (`pictureAspect` gives a
 * picture's).
 */
export type AlignOptions = {
  to?: 'selection' | 'canvas' | (string & {});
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

/**
 * The steps named, a group's id naming the steps in it, that have a box. A
 * locked one stays put, for an agent as on the canvas.
 */
export function placedOf(
  photo: PhotoDocument,
  ids: readonly string[],
): Placed[] {
  const wanted = new Set(ids);
  return photo.steps.flatMap((step) => {
    const named =
      wanted.has(step.id) ||
      [...wanted].some((id) => photo.groups[id] && inGroup(photo, step, id));
    if (!named || isStepLocked(photo, step)) return [];
    const placed = placedBox(step);
    return placed ? [{ step, ...placed }] : [];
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

/** The steps a key object (a step's or group's id) stands for. */
const keyStepsOf = (photo: PhotoDocument, items: Placed[], key: string) =>
  new Set(
    items
      .filter(
        ({ step }) =>
          step.id === key || (!!photo.groups[key] && inGroup(photo, step, key)),
      )
      .map(({ step }) => step.id),
  );

/** The box around boxes, as edges. */
const edgesOf = (items: Placed[]) => ({
  left: Math.min(...items.map(({ box }) => box.x)),
  top: Math.min(...items.map(({ box }) => box.y)),
  right: Math.max(...items.map(({ box }) => box.x + box.width)),
  bottom: Math.max(...items.map(({ box }) => box.y + box.height)),
});

/**
 * Lines up the boxes of `ids` (steps or groups): one to the canvas, two or
 * more to the box around them all, or to the canvas or a key object as
 * `options.to` says (the key stays put). Distributing spaces three or more
 * evenly between the outermost two, by the room between them or by an
 * edge; with `options.spacing`, two or more exactly that far apart.
 * Rotated boxes line up by their unturned box. Null when there is nothing
 * to move.
 */
export function alignSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: Alignment,
  { to = 'selection', spacing, frame, pictureAspect }: AlignOptions = {},
): Edit | null {
  // Lined up as drawn; each stored box then moves as its drawn one does.
  const stored = new Map<string, Placement>();
  // A key object lines the others up whether or not it is named among them.
  const named = to !== 'selection' && to !== 'canvas' ? [...ids, to] : ids;
  const items = placedOf(photo, named).map((item) => {
    stored.set(item.step.id, item.box);
    return frame
      ? {
          ...item,
          box: drawnPlacement(item.step, item.box, frame, pictureAspect),
        }
      : item;
  });
  if (!items.length) return null;
  const distribute = how.startsWith('distribute');
  const spaced = spacing !== undefined && !EDGES[how];
  if (distribute && items.length < (spaced ? 2 : 3)) return null;
  const key =
    to !== 'selection' && to !== 'canvas' ? keyStepsOf(photo, items, to) : null;
  if (key && !key.size) return null;
  const keyItems = key ? items.filter(({ step }) => key.has(step.id)) : [];
  const bounds =
    to === 'canvas' || (items.length === 1 && !key)
      ? { left: 0, top: 0, right: 1, bottom: 1 }
      : edgesOf(key && !distribute ? keyItems : items);
  const moved = new Map<string, Placement>();
  const edges = EDGES[how];
  if (edges) {
    const { across, at } = edges;
    const start = across ? 'x' : 'y';
    const size = across ? 'width' : 'height';
    const ref = ({ box }: Placed) => box[start] + box[size] * at;
    const sorted = [...items].sort((a, b) => ref(a) - ref(b));
    const first = ref(sorted[0]);
    const pitch =
      (ref(sorted[sorted.length - 1]) - first) / (sorted.length - 1);
    sorted.forEach(({ step, box }, k) => {
      moved.set(step.id, {
        ...box,
        [start]: first + pitch * k - box[size] * at,
      });
    });
  } else if (distribute) {
    const across = how === 'distribute-horizontal';
    const start = across ? 'x' : 'y';
    const size = across ? 'width' : 'height';
    const sorted = [...items].sort((a, b) => a.box[start] - b.box[start]);
    if (spaced) {
      // Exactly `spacing` apart, out from the key object (or the first).
      const anchor = Math.max(
        0,
        key ? sorted.findIndex(({ step }) => key.has(step.id)) : 0,
      );
      let at = sorted[anchor].box[start];
      for (let k = anchor; k < sorted.length; k++) {
        moved.set(sorted[k].step.id, { ...sorted[k].box, [start]: at });
        at += sorted[k].box[size] + spacing;
      }
      at = sorted[anchor].box[start];
      for (let k = anchor - 1; k >= 0; k--) {
        at -= sorted[k].box[size] + spacing;
        moved.set(sorted[k].step.id, { ...sorted[k].box, [start]: at });
      }
    } else {
      const span = across
        ? bounds.right - bounds.left
        : bounds.bottom - bounds.top;
      const filled = sorted.reduce((sum, { box }) => sum + box[size], 0);
      const gap = (span - filled) / (sorted.length - 1);
      let at = across ? bounds.left : bounds.top;
      for (const { step, box } of sorted) {
        moved.set(step.id, { ...box, [start]: at });
        at += box[size] + gap;
      }
    }
  } else {
    for (const { step, box } of items) {
      if (key?.has(step.id)) continue;
      const next = { ...box };
      if (how === 'left') next.x = bounds.left;
      if (how === 'right') next.x = bounds.right - box.width;
      if (how === 'center') {
        next.x = (bounds.left + bounds.right) / 2 - box.width / 2;
      }
      if (how === 'top') next.y = bounds.top;
      if (how === 'bottom') next.y = bounds.bottom - box.height;
      if (how === 'middle') {
        next.y = (bounds.top + bounds.bottom) / 2 - box.height / 2;
      }
      moved.set(step.id, next);
    }
  }
  const unchanged = items.every(({ step, box }) => {
    const next = moved.get(step.id);
    return (
      !next ||
      (Math.abs(next.x - box.x) < 1e-9 && Math.abs(next.y - box.y) < 1e-9)
    );
  });
  if (unchanged) return null;
  const paths = new Map(items.map(({ step, path }) => [step.id, path]));
  const drawnOf = new Map(items.map(({ step, box }) => [step.id, box]));
  return {
    label: LABELS[how],
    steps: followed(
      photo,
      photo.steps.map((step) => {
        const next = moved.get(step.id);
        const path = paths.get(step.id);
        const tool = getTool(step.toolId);
        const from = stored.get(step.id);
        const drawn = drawnOf.get(step.id);
        if (!next || !path || !tool || !from || !drawn) return step;
        const box =
          drawn === from
            ? next
            : {
                ...from,
                x: from.x + next.x - drawn.x,
                y: from.y + next.y - drawn.y,
              };
        // Moved only: a mask over the whole picture goes with it.
        return placeBox(step, path, from, box);
      }),
    ),
    selection: photo.selection,
    result: undefined,
  };
}
