import { sameData } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { samePicture } from '../jobs';
import { blendValue } from '../layers/blend';
import type { History } from './history';

/*
 * What was done to a photo as a video: the moments its picture was another,
 * which of them each frame shows or is between, what a photo between two of
 * them is, and where the picture is looked at from. Pure: the editor draws.
 */

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** A photo as it was after an edit. */
export type ReplayMoment = {
  document: Steps;
  /** What the edit was called, in English; null for the photo as the history begins. */
  label: string | null;
};

/**
 * The photo after each edit done to it, the first as its history begins,
 * the last as it is now: without those that changed nothing of its picture.
 * What was undone is no part of how it was made.
 */
export function replayMoments(
  history: Pick<
    History<{
      id: string;
      label: string;
      before: PhotoDocument;
      after: PhotoDocument;
    }>,
    'undo' | 'redo'
  >,
  now: PhotoDocument,
): ReplayMoment[] {
  const { undo, redo } = history;
  const first = undo[0]?.before ?? redo.at(-1)?.before ?? now;
  const moments: ReplayMoment[] = [{ document: first, label: null }];
  const add = (document: Steps, label: string | null) => {
    const last = moments[moments.length - 1];
    if (samePicture(last.document, document)) last.document = document;
    else moments.push({ document, label });
  };
  for (const { after, label } of undo) add(after, label);
  add(now, null);
  return moments;
}

/** What a frame shows: moment `from`, or how far (0–1) it is on the way to `to`. */
export type ReplayFrame = { from: number; to: number; way: number };

export type ReplayTiming = { seconds: number; fps: number };

/** Seconds the photo as it is now stays at the end, and as it began at the start, at most. */
const END = 2;
const START = 0.8;
/** The longest a moment takes to become the next. */
const CHANGE = 0.7;

/**
 * The frames of a video `seconds` long over `count` moments, all of them
 * given as long: more of them than frames, as many as there are frames for,
 * evenly and always the last; the last one stays a while.
 */
export function replayFrames(
  count: number,
  { seconds, fps }: ReplayTiming,
): ReplayFrame[] {
  const total = Math.max(1, Math.round(seconds * fps));
  const last = Math.max(0, count - 1);
  const still = (at: number): ReplayFrame => ({ from: at, to: at, way: 0 });
  if (!last) return Array.from({ length: total }, () => still(0));
  // Always a frame of the last alone, and of the first where there is room.
  const end = Math.max(1, Math.round(Math.min(END, seconds * 0.15) * fps));
  const start = Math.round(Math.min(START, seconds * 0.05) * fps);
  const going = Math.max(0, total - start - end);
  /** Frames each change has, its stay after it with it. */
  const each = going / last;
  const change = Math.min(each, CHANGE * fps);
  return Array.from({ length: total }, (_, f): ReplayFrame => {
    if (f < start) return still(0);
    if (f >= total - end) return still(last);
    const at = (f - start + 1) / each;
    const from = Math.min(last - 1, Math.floor(at));
    // Too fast to be on the way anywhere: where it got to.
    if (change < 2) return still(Math.min(last, Math.round(at)));
    const into = (at - from) * each;
    const way = Math.min(1, into / change);
    return way >= 1
      ? still(from + 1)
      : { from, to: from + 1, way: way * way * (3 - 2 * way) };
  });
}

type Stroke = { points: number[] };
const isStroke = (value: unknown): value is Stroke =>
  typeof value === 'object' &&
  value !== null &&
  Array.isArray((value as Stroke).points);
const isStrokes = (value: unknown): value is Stroke[] =>
  Array.isArray(value) && value.every(isStroke);

/** Strokes with those that came last drawn `way` of their length; null when they are not the ones before and more. */
function strokesBetween(a: Stroke[], b: Stroke[], way: number) {
  if (b.length <= a.length) return null;
  if (!a.every((stroke, i) => sameData(stroke, b[i]))) return null;
  const more = b.slice(a.length);
  const whole = more.reduce((sum, { points }) => sum + points.length, 0);
  let left = Math.ceil((whole * way) / 2) * 2;
  const drawn: Stroke[] = [];
  for (const stroke of more) {
    if (left <= 0) break;
    const points = stroke.points.slice(0, left);
    left -= stroke.points.length;
    drawn.push(
      points.length === stroke.points.length
        ? stroke
        : cutTo(stroke, points.length / 2),
    );
  }
  return [...a, ...drawn];
}

/** What a stroke has for each of its points (its pressure, its tilt), for its first `count`. */
const cutTo = (stroke: Stroke, count: number): Stroke => {
  const points = stroke.points.length / 2;
  return Object.fromEntries(
    Object.entries(stroke).map(([key, value]) => {
      const each = Array.isArray(value) ? value.length / points : 0;
      return [
        key,
        each === 1 || each === 2 ? value.slice(0, each * count) : value,
      ];
    }),
  ) as Stroke;
};

/** Values that go through what is between them; any other is the one or the other. */
const goes = (a: unknown, b: unknown): boolean => {
  if (typeof a === 'number' && typeof b === 'number') return true;
  if (typeof a === 'string' && typeof b === 'string') {
    return /^#[0-9a-f]{6}$/i.test(a) && /^#[0-9a-f]{6}$/i.test(b);
  }
  return (
    typeof a === 'object' &&
    typeof b === 'object' &&
    !!a &&
    !!b &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  );
};

/** What of a change is between its two ends, for a step: drawn, moved, or set; null when its picture only becomes the other. */
function stepBetween(a: Step, b: Step, way: number): Step | null {
  if (
    a.toolId !== b.toolId ||
    a.enabled !== b.enabled ||
    a.groupId !== b.groupId ||
    !sameData(a.overrides, b.overrides)
  ) {
    return null;
  }
  const values: Record<string, unknown> = { ...b.values };
  const keys = new Set([...Object.keys(a.values), ...Object.keys(b.values)]);
  for (const key of keys) {
    const [was, is] = [a.values[key], b.values[key]];
    if (sameData(was, is)) continue;
    if (isStrokes(is) && (was === undefined || isStrokes(was))) {
      const between = strokesBetween(was ?? [], is, way);
      if (!between) return null;
      values[key] = between;
    } else if (goes(was, is)) values[key] = blendValue(was, is, way);
    else return null;
  }
  return { ...b, values };
}

/** A step's values that are strokes, with any drawn. */
const strokesOf = (values: Step['values']): [string, Stroke[]][] =>
  Object.entries(values).flatMap(([key, value]) =>
    isStrokes(value) && value.length ? [[key, value]] : [],
  );

/** A step that came, its strokes drawn `way` of their length. */
const drawnSoFar = (step: Step, way: number): Step => ({
  ...step,
  values: {
    ...step.values,
    ...Object.fromEntries(
      strokesOf(step.values).map(([key, strokes]) => [
        key,
        strokesBetween([], strokes, way) ?? strokes,
      ]),
    ),
  },
});

/**
 * The photo `way` (0–1) of the way from one moment to the next, when that is
 * something: a stroke drawn so far, a shape moved so far, a value so high.
 * Null when it isn't (a layer came, its text was written anew): the one
 * picture fades into the other.
 */
export function documentBetween(
  from: Steps,
  to: Steps,
  way: number,
): Steps | null {
  const was = new Map(from.steps.map((step) => [step.id, step]));
  const fresh = to.steps.filter((step) => !was.has(step.id));
  // One went, or what they are on changed.
  if (to.steps.length - fresh.length < from.steps.length) return null;
  if (!fresh.length && !sameData(from.groups, to.groups)) return null;
  // What came is drawn as it came, or is only there.
  if (fresh.length && !fresh.some(({ values }) => strokesOf(values).length)) {
    return null;
  }
  const steps: Step[] = [];
  for (const step of to.steps) {
    const before = was.get(step.id);
    const between =
      before === step
        ? step
        : before
          ? stepBetween(before, step, way)
          : drawnSoFar(step, way);
    if (!between) return null;
    steps.push(between);
  }
  return { steps, groups: to.groups };
}

/** What is seen of the picture: 0–1 of it. */
export type ReplayView = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const WHOLE: ReplayView = { x: 0, y: 0, width: 1, height: 1 };
/** The closest it is looked at: this much of its width and height. */
const CLOSEST = 0.5;
/** Room left round what changed, a share of it. */
const ROOM = 0.35;
/** The farthest the view goes from one frame to the next, a share of the picture. */
const PACE = 0.02;

/** The view that shows where a moment's picture is another than the last one's (null: nowhere, or all of it). */
export function viewOf(changed: ReplayView | null): ReplayView {
  if (!changed) return WHOLE;
  const side = Math.min(
    1,
    Math.max(
      CLOSEST,
      changed.width * (1 + ROOM * 2),
      changed.height * (1 + ROOM * 2),
    ),
  );
  const at = (start: number, length: number) =>
    Math.min(1 - side, Math.max(0, start + length / 2 - side / 2));
  return {
    x: at(changed.x, changed.width),
    y: at(changed.y, changed.height),
    width: side,
    height: side,
  };
}

/**
 * Where each frame is looked at from, by where its moments changed: on the
 * way there as they come, never faster than `PACE` a frame, and back to all
 * of the picture by the end.
 */
export function replayViews(
  frames: readonly ReplayFrame[],
  changed: readonly (ReplayView | null)[],
): ReplayView[] {
  const last = changed.length - 1;
  const targets = changed.map((each, i) =>
    i === last || i === 0 ? WHOLE : viewOf(each),
  );
  // Back at all of it as the last moment comes: how long that takes at most.
  const back = Math.ceil(CLOSEST / PACE);
  const end = frames.findIndex(({ from }) => from === last);
  let now = WHOLE;
  return frames.map(({ to }, f) => {
    const goal =
      end >= 0 && f >= end - back ? WHOLE : targets[Math.min(to, last)];
    const towards = (a: number, b: number) =>
      a + Math.max(-PACE, Math.min(PACE, (b - a) * 0.12));
    const width = towards(now.width, goal.width);
    const near = Math.abs(goal.width - width) < 0.001;
    const side = near ? goal.width : width;
    const inside = (value: number) => Math.min(1 - side, Math.max(0, value));
    now = {
      x: inside(towards(now.x, goal.x)),
      y: inside(towards(now.y, goal.y)),
      width: side,
      height: side,
    };
    return now;
  });
}
