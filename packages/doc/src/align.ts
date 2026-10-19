import {
  editRequest,
  getLayerSpec,
  materialize,
  type Placement,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { inGroup, isStepLocked } from './read';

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
  | 'distribute-vertical';

/** A step drawn in a box that can be moved: where the box is and which prop holds it. */
export type Placed = { step: Step; path: string; box: Placement };

/**
 * The box a step draws in, when it has one that moves: the first layer's
 * transform handle (text, shapes, images, fills). Text in a fixed spot
 * (bottom right …) has no box of its own and is left as it is.
 */
export function placedBox(step: Step): Omit<Placed, 'step'> | null {
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const [first] = materialize(tool, step);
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
      [...wanted].some(
        (id) => photo.groups[id] && inGroup(photo.groups, step, id),
      );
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
};

/**
 * Lines up the boxes of `ids` (steps or groups): one to the canvas, two or
 * more to the box around them all. Distributing spaces three or more
 * evenly between the outermost two. Rotated boxes line up by their unturned
 * box. Null when there is nothing to move.
 */
export function alignSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: Alignment,
): Edit | null {
  const items = placedOf(photo, ids);
  if (!items.length) return null;
  const distribute = how.startsWith('distribute');
  if (distribute && items.length < 3) return null;
  const bounds =
    items.length === 1
      ? { left: 0, top: 0, right: 1, bottom: 1 }
      : {
          left: Math.min(...items.map(({ box }) => box.x)),
          top: Math.min(...items.map(({ box }) => box.y)),
          right: Math.max(...items.map(({ box }) => box.x + box.width)),
          bottom: Math.max(...items.map(({ box }) => box.y + box.height)),
        };
  const moved = new Map<string, Placement>();
  if (distribute) {
    const across = how === 'distribute-horizontal';
    const start = across ? 'x' : 'y';
    const size = across ? 'width' : 'height';
    const sorted = [...items].sort((a, b) => a.box[start] - b.box[start]);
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
  } else {
    for (const { step, box } of items) {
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
      next && Math.abs(next.x - box.x) < 1e-9 && Math.abs(next.y - box.y) < 1e-9
    );
  });
  if (unchanged) return null;
  const paths = new Map(items.map(({ step, path }) => [step.id, path]));
  return {
    label: LABELS[how],
    steps: photo.steps.map((step) => {
      const next = moved.get(step.id);
      const path = paths.get(step.id);
      const tool = getTool(step.toolId);
      return next && path && tool
        ? { ...step, ...editRequest(tool, step, path, next) }
        : step;
    }),
    selection: photo.selection,
    result: undefined,
  };
}
