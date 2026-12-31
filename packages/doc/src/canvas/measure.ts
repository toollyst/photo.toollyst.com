import {
  type AreaMeasure,
  DEFAULT_PPI,
  fromPixels,
  type LineMeasure,
  levelTurn,
  lineMeasure,
  type MeasurePoint,
  type Size,
  type Unit,
} from '@photo/engine';

import type { CountGroup, DocumentLayout, PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { setToolProp } from '../edits';
import { withLayout } from './guides';
import { measuredIn } from './measure-records';

/*
 * Measuring as Photoshop does it: the Ruler tool's line (its length and
 * angle in the document's units, and Straighten Layer, which turns the
 * canvas so it is level), a selection's measurements in those units, and
 * the Count tool's numbered marks in groups, kept in the layout over the
 * picture and never drawn in it. Each change one undo.
 */

const tidy = (value: number) => Math.round(value * 1000) / 1000;

/**
 * The Ruler between two points (0–1 of the picture as it shows, `frame`
 * its size in pixels): across, down and its length in the document's
 * units, and its angle counterclockwise from level.
 */
export function measureLine(
  photo: Pick<PhotoDocument, 'layout'>,
  a: MeasurePoint,
  b: MeasurePoint,
  frame: Size,
): LineMeasure & { unit: string } {
  const px = (p: MeasurePoint) => ({
    x: p.x * frame.width,
    y: p.y * frame.height,
  });
  const line = lineMeasure(px(a), px(b));
  const { unit, pixel } = measuredIn(photo);
  const say = (v: number) => tidy(v * pixel);
  return {
    dx: say(line.dx),
    dy: say(line.dy),
    length: say(line.length),
    angle: line.angle,
    unit,
  };
}

/** A selection's measurements (pixels) in the document's units: lengths as lengths, the area squared. */
export function measuredInUnits(
  photo: Pick<PhotoDocument, 'layout'>,
  measured: AreaMeasure,
): AreaMeasure & { unit: string } {
  const { unit, pixel } = measuredIn(photo);
  const say = (v: number) => tidy(v * pixel);
  return {
    ...measured,
    area: tidy(measured.area * pixel * pixel),
    perimeter: say(measured.perimeter),
    bounds: {
      x: say(measured.bounds.x),
      y: say(measured.bounds.y),
      width: say(measured.bounds.width),
      height: say(measured.bounds.height),
    },
    ...(measured.integratedDensity === undefined
      ? {}
      : {
          integratedDensity: tidy(measured.integratedDensity * pixel * pixel),
        }),
    unit,
  };
}

/**
 * Straighten Layer for the picture: the canvas turned (its Rotate and flip
 * step's Straighten, added when it has none) so the line between `a` and
 * `b` (0–1 of the picture as it shows) is level, or upright when it is
 * nearer upright. The turn made; null when it is level already or the
 * line is a point.
 */
export function straightenAlong(
  photo: PhotoDocument,
  a: MeasurePoint,
  b: MeasurePoint,
  frame: Size,
  others: string[] = [],
): Edit<number> | null {
  const dx = (b.x - a.x) * frame.width;
  const dy = (b.y - a.y) * frame.height;
  if (!dx && !dy) return null;
  const turn = levelTurn(lineMeasure({ x: 0, y: 0 }, { x: dx, y: dy }).angle);
  if (!turn) return null;
  const now = photo.steps.find(
    (step) => step.toolId === 'layer:transform' && !step.groupId,
  );
  const angle = Number(now?.values.angle ?? 0);
  const next = Math.max(
    -45,
    Math.min(45, Math.round((angle + turn) * 100) / 100),
  );
  if (next === angle) return null;
  const made = setToolProp(photo, {
    toolId: 'layer:transform',
    path: 'layer.angle',
    value: next,
    index: 0,
    others,
  });
  if (!made) return null;
  const { key: _key, live: _live, ...edit } = made;
  return { ...edit, label: 'Straighten', result: next - angle };
}

/* ---------- the Count tool ---------- */

/** The colors new count groups take in turn. */
const COUNT_COLORS = ['#ff0000', '#00a0ff', '#00c050', '#ff8c00', '#c040ff'];

const countsOf = (photo: Pick<PhotoDocument, 'layout'>) =>
  photo.layout?.counts ?? [];

const withCounts = (
  photo: PhotoDocument,
  counts: CountGroup[],
  label: string,
) => {
  const { counts: _old, ...rest } = photo.layout ?? {};
  const layout: DocumentLayout = counts.length ? { ...rest, counts } : rest;
  return { layout, label };
};

/** A new count group (Photoshop's names them "Count Group n"); its id. */
export function addCountGroup(
  photo: PhotoDocument,
  given: { name?: string; color?: string } = {},
): Edit<string> | null {
  const counts = countsOf(photo);
  const id = crypto.randomUUID();
  const group: CountGroup = {
    id,
    name: given.name?.trim() || `Count Group ${counts.length + 1}`,
    color: given.color ?? COUNT_COLORS[counts.length % COUNT_COLORS.length],
    visible: true,
    marker: 4,
    label: 12,
    points: [],
  };
  const { layout, label } = withCounts(
    photo,
    [...counts, group],
    'New count group',
  );
  return withLayout(photo, label, layout, id);
}

/**
 * Marks counted at points (canvas pixels), numbered on from the group's
 * last: in `group`, or the last group (a new one when there is none).
 * The group and the numbers given.
 */
export function addCounts(
  photo: PhotoDocument,
  points: MeasurePoint[],
  group?: string,
): Edit<{ group: string; numbers: number[] }> | null {
  if (!points.length) return null;
  let counts = countsOf(photo);
  let target = group
    ? counts.find((each) => each.id === group || each.name === group)
    : counts.at(-1);
  if (group && !target) return null;
  if (!target) {
    const made = addCountGroup(photo);
    counts = made?.layout?.counts ?? [];
    target = counts[0];
    if (!target) return null;
  }
  const from = target.points.length;
  const id = target.id;
  const next = counts.map((each) =>
    each.id === id
      ? {
          ...each,
          points: [
            ...each.points,
            ...points.map((p) => ({
              x: Math.round(p.x * 100) / 100,
              y: Math.round(p.y * 100) / 100,
            })),
          ],
        }
      : each,
  );
  const { layout } = withCounts(photo, next, 'Count');
  return withLayout(photo, 'Count', layout, {
    group: id,
    numbers: points.map((_, i) => from + i + 1),
  });
}

/** A count (its number, 1 first) put elsewhere, in canvas pixels: one drag is one undo. */
export function moveCount(
  photo: PhotoDocument,
  group: string,
  number: number,
  to: MeasurePoint,
): Edit<true> | null {
  const counts = countsOf(photo);
  const target = counts.find((each) => each.id === group);
  if (!target?.points[number - 1]) return null;
  const at = {
    x: Math.round(to.x * 100) / 100,
    y: Math.round(to.y * 100) / 100,
  };
  const next = counts.map((each) =>
    each === target
      ? {
          ...each,
          points: each.points.map((p, i) => (i === number - 1 ? at : p)),
        }
      : each,
  );
  const { layout } = withCounts(photo, next, 'Move count');
  return withLayout(
    photo,
    'Move count',
    layout,
    true,
    `count:${group}:${number}`,
  );
}

/** A count taken away by its number (1 first); the ones after it move up one. */
export function removeCount(
  photo: PhotoDocument,
  group: string,
  number: number,
): Edit<true> | null {
  const counts = countsOf(photo);
  const target = counts.find(
    (each) => each.id === group || each.name === group,
  );
  if (!target || number < 1 || number > target.points.length) return null;
  const next = counts.map((each) =>
    each === target
      ? { ...each, points: each.points.filter((_, i) => i !== number - 1) }
      : each,
  );
  const { layout } = withCounts(photo, next, 'Remove count');
  return withLayout(photo, 'Remove count', layout, true);
}

/** Clears a group's counts (Photoshop's Clear), or every group's; the groups stay. */
export function clearCounts(
  photo: PhotoDocument,
  group?: string,
): Edit<true> | null {
  const counts = countsOf(photo);
  const next = counts.map((each) =>
    !group || each.id === group || each.name === group
      ? { ...each, points: [] }
      : each,
  );
  const { layout } = withCounts(photo, next, 'Clear counts');
  return withLayout(photo, 'Clear counts', layout, true);
}

/** A count group renamed, recolored, shown or hidden, its marker or numbers resized (pixels), or (`remove`) taken away. */
export function changeCountGroup(
  photo: PhotoDocument,
  group: string,
  change: {
    name?: string;
    color?: string;
    visible?: boolean;
    marker?: number;
    label?: number;
    remove?: boolean;
  },
): Edit<true> | null {
  const counts = countsOf(photo);
  const target = counts.find(
    (each) => each.id === group || each.name === group,
  );
  if (!target) return null;
  const next = change.remove
    ? counts.filter((each) => each !== target)
    : counts.map((each) =>
        each === target
          ? {
              ...each,
              ...(change.name?.trim() ? { name: change.name.trim() } : {}),
              ...(change.color ? { color: change.color } : {}),
              ...(change.visible === undefined
                ? {}
                : { visible: change.visible }),
              ...(change.marker === undefined
                ? {}
                : {
                    marker: Math.max(
                      1,
                      Math.min(10, Math.round(change.marker)),
                    ),
                  }),
              ...(change.label === undefined
                ? {}
                : {
                    label: Math.max(8, Math.min(72, Math.round(change.label))),
                  }),
            }
          : each,
      );
  const label = change.remove ? 'Delete count group' : 'Change count group';
  const { layout } = withCounts(photo, next, label);
  return withLayout(photo, label, layout, true);
}
