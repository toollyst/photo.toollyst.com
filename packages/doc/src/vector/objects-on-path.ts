// Illustrator's Objects on Path: things spread evenly along a path, kept
// there while the path or they change. Which path and which things are
// kept in the layout; the things' boxes stay real values, so drawing,
// files and reading know nothing of it: each settle puts them back on the
// path. Deleting the path or one of them, or Release, leaves them where
// they are and forgets it.

import type { Size } from '@photo/engine';

import type { DocumentLayout, PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isStepLocked } from '../read';
import { stepWalk } from './paths';

export type ObjectsOnPath = {
  id: string;
  /** The path (or shape) they are on. */
  path: string;
  /** What is on it, in order along it. */
  ids: string[];
  /** Where the first is, % of the way along. */
  start: number;
  /** Each turned with the path where it is. */
  rotate: boolean;
  /** Which of each one's edges is on the path. */
  align: 'center' | 'top' | 'bottom';
  /** Each one's own turn, before the path's. */
  turns: number[];
  /** The picture's size when they were put on, for the path's outline. */
  frame: Size;
};

type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
};

const isBox = (value: unknown): value is Box =>
  typeof value === 'object' &&
  value !== null &&
  ['x', 'y', 'width', 'height'].every((key) =>
    Number.isFinite((value as Record<string, unknown>)[key]),
  );

const round = (n: number) => Math.round(n * 100000) / 100000;

const onPathOf = (photo: Pick<PhotoDocument, 'layout'>): ObjectsOnPath[] =>
  photo.layout?.onPath ?? [];

/** The layout with these (none: without them). */
function withOnPath(
  photo: Pick<PhotoDocument, 'layout'>,
  onPath: ObjectsOnPath[],
): DocumentLayout {
  const { onPath: _old, ...rest } = photo.layout ?? {};
  return onPath.length ? { ...rest, onPath } : rest;
}

/**
 * The steps with what is on the path put on it: evenly from `start`
 * (round a closed path, end to end on an open one), turned with it when
 * asked. Null when the path has no length.
 */
function placed(photo: PhotoDocument, on: ObjectsOnPath): Step[] | null {
  const walk = stepWalk(photo, on.path, on.frame);
  if (!walk || walk.length <= 0) return null;
  const { frame } = on;
  const n = on.ids.length;
  const from = (Math.min(100, Math.max(0, on.start)) / 100) * walk.length;
  const distance = (i: number) =>
    walk.closed
      ? from + (i * walk.length) / n
      : n < 2
        ? from
        : from + (i * (walk.length - from)) / (n - 1);
  const where = new Map<string, Box>();
  on.ids.forEach((id, i) => {
    const step = photo.steps.find((each) => each.id === id);
    const box = step?.values.placement;
    if (!isBox(box)) return;
    const at = walk.at(Math.min(walk.length, distance(i)));
    const turn = on.rotate ? (at.angle * 180) / Math.PI : 0;
    // Down from the path: across it when turned with it, else the page's.
    const down = on.rotate
      ? { x: -Math.sin(at.angle), y: Math.cos(at.angle) }
      : { x: 0, y: 1 };
    const half = (box.height * frame.height) / 2;
    const shift = on.align === 'top' ? half : on.align === 'bottom' ? -half : 0;
    const cx = at.x + down.x * shift;
    const cy = at.y + down.y * shift;
    where.set(id, {
      ...box,
      x: round(cx / frame.width - box.width / 2),
      y: round(cy / frame.height - box.height / 2),
      rotation: round((on.turns[i] ?? 0) + turn),
    });
  });
  return photo.steps.map((step) => {
    const box = where.get(step.id);
    if (!box) return step;
    const now = step.values.placement as Box;
    const same = (['x', 'y', 'rotation'] as const).every(
      (key) => (now[key] ?? 0) === box[key],
    );
    return same
      ? step
      : { ...step, values: { ...step.values, placement: box } };
  });
}

/**
 * The document after an edit with what is on paths put back on them: each
 * whose path or things the edit changed. One whose path or thing went is
 * forgotten, the rest left where they are.
 */
export function withObjectsOnPath(
  before: PhotoDocument,
  after: PhotoDocument,
): PhotoDocument {
  const all = onPathOf(after);
  if (!all.length) return after;
  const prior = new Map(before.steps.map((step) => [step.id, step]));
  const was = new Map(onPathOf(before).map((on) => [on.id, on]));
  let steps = after.steps;
  const kept: ObjectsOnPath[] = [];
  let changed = false;
  // The steps by id, made again only when placing changed them.
  let now = new Map(steps.map((step) => [step.id, step]));
  for (const on of all) {
    if (!now.has(on.path) || on.ids.some((id) => !now.has(id))) {
      changed = true;
      continue;
    }
    const touched =
      was.get(on.id) !== on ||
      [on.path, ...on.ids].some((id) => prior.get(id) !== now.get(id));
    const made = touched ? placed({ ...after, steps }, on) : steps;
    if (!made) {
      changed = true;
      continue;
    }
    if (made !== steps) now = new Map(made.map((step) => [step.id, step]));
    steps = made;
    kept.push(on);
  }
  if (!changed && steps === after.steps) return after;
  const layout = withOnPath(after, kept);
  const { layout: _old, ...rest } = after;
  return {
    ...rest,
    steps,
    ...(Object.keys(layout).length ? { layout } : {}),
  };
}

/** What is on a path: by its id, its path's, or one of the things'. */
export function objectsOnPathOf(
  photo: Pick<PhotoDocument, 'layout'>,
  id: string,
): ObjectsOnPath | undefined {
  return onPathOf(photo).find(
    (on) => on.id === id || on.path === id || on.ids.includes(id),
  );
}

/**
 * The line of what is picked (`ids`) that the rest would go on: the longest
 * path, or, with none, the longest edge of a shape. Null: nothing has one.
 */
export function lineAmong(
  photo: Pick<PhotoDocument, 'steps'>,
  ids: readonly string[],
  frame: Size,
): string | null {
  const lines = ids.flatMap((id) => {
    const step = photo.steps.find((each) => each.id === id);
    const walk = step && stepWalk(photo, id, frame);
    return walk
      ? [{ id, length: walk.length, path: step.toolId === 'layer:path' }]
      : [];
  });
  const paths = lines.filter(({ path }) => path);
  return (
    (paths.length ? paths : lines).sort((a, b) => b.length - a.length)[0]?.id ??
    null
  );
}

export type OnPathOptions = {
  start?: number;
  rotate?: boolean;
  align?: ObjectsOnPath['align'];
};

/**
 * Puts things (`ids`: layers with a box, unlocked) on the path `path`,
 * evenly along it in order, kept there as it or they change. Off any path
 * they were on. One undo; their ids. Null when fewer than one can go or
 * the path has no length.
 */
export function putOnPath(
  photo: PhotoDocument,
  {
    ids,
    path,
    start = 0,
    rotate = false,
    align = 'center',
  }: { ids: readonly string[]; path: string } & OnPathOptions,
  frame: Size,
): Edit<string[]> | null {
  const things = ids.flatMap((id) => {
    const step = photo.steps.find((each) => each.id === id);
    return step &&
      id !== path &&
      isBox(step.values.placement) &&
      !isStepLocked(photo, step)
      ? [step]
      : [];
  });
  if (!things.length || !stepWalk(photo, path, frame)) return null;
  const chosen = new Set(things.map((step) => step.id));
  const others = onPathOf(photo)
    .map((on) => {
      const left = on.ids.filter((id) => !chosen.has(id));
      return left.length === on.ids.length
        ? on
        : {
            ...on,
            ids: left,
            turns: on.turns.filter((_, i) => !chosen.has(on.ids[i])),
          };
    })
    .filter((on) => on.ids.length);
  const on: ObjectsOnPath = {
    id: crypto.randomUUID(),
    path,
    ids: [...chosen],
    start: Math.min(100, Math.max(0, start)),
    rotate,
    align,
    turns: things.map((step) => (step.values.placement as Box).rotation ?? 0),
    frame,
  };
  const steps = placed(photo, on);
  if (!steps) return null;
  return {
    label: 'Objects on path',
    steps,
    selection: photo.selection,
    layout: withOnPath(photo, [...others, on]),
    result: on.ids,
  };
}

/**
 * Changes how things sit on their path (by its id, the path's or one of
 * theirs): where the first is, turned with it, which edge is on it. One
 * undo; their ids. Null when nothing changes.
 */
export function changeOnPath(
  photo: PhotoDocument,
  id: string,
  change: OnPathOptions,
): Edit<string[]> | null {
  const on = objectsOnPathOf(photo, id);
  if (!on) return null;
  const next: ObjectsOnPath = {
    ...on,
    ...(change.start !== undefined
      ? { start: Math.min(100, Math.max(0, change.start)) }
      : {}),
    ...(change.rotate !== undefined ? { rotate: change.rotate } : {}),
    ...(change.align ? { align: change.align } : {}),
  };
  if (JSON.stringify(next) === JSON.stringify(on)) return null;
  const steps = placed(photo, next);
  if (!steps) return null;
  return {
    label: 'Objects on path',
    steps,
    selection: photo.selection,
    layout: withOnPath(
      photo,
      onPathOf(photo).map((each) => (each === on ? next : each)),
    ),
    result: next.ids,
  };
}

/**
 * Releases things from their path (by its id, the path's or one of
 * theirs): left where they are, no longer kept there. One undo; their ids.
 */
export function releaseFromPath(
  photo: PhotoDocument,
  id: string,
): Edit<string[]> | null {
  const on = objectsOnPathOf(photo, id);
  if (!on) return null;
  return {
    label: 'Release from path',
    steps: photo.steps,
    selection: photo.selection,
    layout: withOnPath(
      photo,
      onPathOf(photo).filter((each) => each !== on),
    ),
    result: on.ids,
  };
}
