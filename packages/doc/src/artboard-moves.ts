import type { Artboard, Rect, Size } from '@photo/engine';

import { thingsOf } from './align';
import {
  ARTBOARD_GAP,
  artboardsOf,
  type CanvasSize,
  canvasSize,
  freeArtboardName,
  resizeCanvas,
  setArtboards,
} from './artboards';
import type { PhotoDocument } from './document';
import { chained, type Edit } from './edit';
import { duplicateLayers } from './layer-list';
import { groupChain, zoneSpans } from './read';
import { moveAll, movedBy, type ThingsMove } from './transform';

/*
 * Pages moved, copied and laid out by hand with what is on them, as
 * Illustrator's Artboard tool does. What is on a page is what lies mostly
 * on it, shown or hidden, locked or not: a page's art stays its art. What
 * lies across several (a background behind them all) is no page's, and
 * stays. Pixels of the canvas; pure.
 */

/** How much of a thing is on a page for it to be that page's. */
const MOSTLY = 0.5;

type XY = { x: number; y: number };

const lapOf = (box: Rect, board: Rect) => {
  const across =
    Math.min(box.x + box.width, board.x + board.width) -
    Math.max(box.x, board.x);
  const down =
    Math.min(box.y + box.height, board.y + board.height) -
    Math.max(box.y, board.y);
  return across > 0 && down > 0 ? across * down : 0;
};

/** The same picture with nothing locked: a page's art goes with it all the same. */
function unlocked(photo: PhotoDocument): PhotoDocument {
  const free = <T extends { locked?: boolean }>(of: T): T =>
    of.locked ? { ...of, locked: undefined } : of;
  return {
    ...photo,
    steps: photo.steps.map(free),
    groups: Object.fromEntries(
      Object.entries(photo.groups).map(([id, group]) => [id, free(group)]),
    ),
  };
}

/** The steps with `moves` made, the locked ones too, each locked as it was; null when nothing moves. */
function carried(
  photo: PhotoDocument,
  moves: readonly ThingsMove[],
  frame: Size,
) {
  const free = unlocked(photo);
  const gone = moves.length ? moveAll(free, moves, frame) : null;
  return (
    gone &&
    gone.steps.map((step, i) => {
      const was = photo.steps[i];
      if (step === free.steps[i]) return was;
      return was.locked ? { ...step, locked: was.locked } : step;
    })
  );
}

/** What is on each page: the layers and loose steps mostly on it, the outermost of each, bottom first. */
export function onArtboards(
  photo: PhotoDocument,
  drawnFrame: Size,
): string[][] {
  const boards = artboardsOf(photo)?.boards ?? [];
  const frame = canvasSize(photo, drawnFrame);
  const outermost = new Set(
    photo.steps
      .slice(...zoneSpans(photo).layer)
      .map((step) => groupChain(photo.groups, step.groupId).at(-1) ?? step.id),
  );
  const out: string[][] = boards.map(() => []);
  for (const { id, box } of thingsOf(unlocked(photo), [...outermost], {
    frame,
  })) {
    const seen = {
      x: box.x * frame.width,
      y: box.y * frame.height,
      width: box.width * frame.width,
      height: box.height * frame.height,
    };
    const whole = seen.width * seen.height;
    const laps = boards.map((board) => lapOf(seen, board));
    const most = Math.max(...laps, 0);
    if (most > MOSTLY * whole) out[laps.indexOf(most)].push(id);
  }
  return out;
}

/** Each of `boards` moved by `by`, what is on it with it (`art`); null when nothing moves. */
function moved(
  photo: PhotoDocument,
  drawnFrame: Size,
  by: ReadonlyMap<number, XY>,
  art: boolean,
): Edit | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const frame = canvasSize(photo, drawnFrame);
  const next = boards.map((board, i) => {
    const { x = 0, y = 0 } = by.get(i) ?? {};
    return x || y ? { ...board, x: board.x + x, y: board.y + y } : board;
  });
  const on = art ? onArtboards(photo, drawnFrame) : [];
  const moves: ThingsMove[] = on.flatMap((ids, i) => {
    const { x = 0, y = 0 } = by.get(i) ?? {};
    return ids.length && (x || y)
      ? [{ ids, ...movedBy(x / frame.width, y / frame.height) }]
      : [];
  });
  const steps = carried(photo, moves, frame) ?? photo.steps;
  const edit = setArtboards({ ...photo, steps }, next);
  return edit && { ...edit, selection: photo.selection };
}

const rounded = ({ x, y }: XY): XY => ({ x: Math.round(x), y: Math.round(y) });

/** Moves pages `which` (places from 0) by so many pixels, what is on them with them unless `art` is false. */
export function moveArtboards(
  photo: PhotoDocument,
  drawnFrame: Size,
  which: readonly number[],
  by: XY,
  { art = true }: { art?: boolean } = {},
): Edit | null {
  const whole = rounded(by);
  const edit = moved(
    photo,
    drawnFrame,
    new Map(which.map((i) => [i, whole])),
    art,
  );
  return (
    edit && {
      ...edit,
      label: 'Move artboard',
      key: `artboards:${[...which].sort().join(',')}`,
      live: true,
    }
  );
}

/** Copies pages `which`, so many pixels away, with what is on them; the result is where the copies are among the pages. */
export function copyArtboards(
  photo: PhotoDocument,
  drawnFrame: Size,
  which: readonly number[],
  by: XY,
  { art = true }: { art?: boolean } = {},
): Edit<number[]> | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const picked = which.filter((i) => boards[i]);
  if (!picked.length) return null;
  const frame = canvasSize(photo, drawnFrame);
  const { x, y } = rounded(by);
  const on = art ? onArtboards(photo, drawnFrame) : [];
  const all: Artboard[] = [...boards];
  for (const i of picked) {
    all.push({
      ...boards[i],
      name: freeArtboardName(all),
      x: boards[i].x + x,
      y: boards[i].y + y,
    });
  }
  const ids = picked.flatMap((i) => on[i] ?? []);
  const copies = ids.length ? duplicateLayers(photo, ids) : null;
  const with_ = copies
    ? { ...photo, steps: copies.steps, groups: copies.groups ?? photo.groups }
    : photo;
  const steps =
    (copies &&
      carried(
        with_,
        [
          {
            ids: copies.result,
            ...movedBy(x / frame.width, y / frame.height),
          },
        ],
        frame,
      )) ??
    with_.steps;
  const edit = setArtboards({ ...with_, steps }, all);
  return (
    edit && {
      ...edit,
      ...(copies?.groups ? { groups: copies.groups } : {}),
      ...(copies?.assets ? { assets: copies.assets } : {}),
      selection: photo.selection,
      label: 'Copy artboard',
      result: picked.map((_, i) => boards.length + i),
    }
  );
}

/** Lays every page out in rows of `columns`, in their order and `gap` pixels apart, what is on them with them. */
export function layOutArtboards(
  photo: PhotoDocument,
  drawnFrame: Size,
  {
    columns,
    gap = ARTBOARD_GAP,
    art = true,
  }: { columns: number; gap?: number; art?: boolean },
): Edit | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  if (!boards.length) return null;
  const across = Math.max(1, Math.round(columns));
  const room = Math.max(0, Math.round(gap));
  const column = (of: readonly Artboard[]) =>
    Math.max(0, ...of.map(({ width }) => width));
  const widths = Array.from({ length: across }, (_, c) =>
    column(boards.filter((_, i) => i % across === c)),
  );
  const by = new Map<number, XY>();
  let top = 0;
  for (let row = 0; row * across < boards.length; row++) {
    const these = boards.slice(row * across, (row + 1) * across);
    let left = 0;
    these.forEach((board, c) => {
      by.set(row * across + c, { x: left - board.x, y: top - board.y });
      left += widths[c] + room;
    });
    top += Math.max(...these.map(({ height }) => height)) + room;
  }
  const edit = moved(photo, drawnFrame, by, art);
  return (
    edit && {
      ...edit,
      label: 'Lay out artboards',
      key: 'artboards:layout',
      live: true,
    }
  );
}

/** Pages `which` another size, each from its top left. */
export function sizeArtboards(
  photo: PhotoDocument,
  which: readonly number[],
  { width, height }: Partial<Size>,
): Edit | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const edit = setArtboards(
    photo,
    boards.map((board, i) =>
      which.includes(i)
        ? {
            ...board,
            ...(width ? { width } : {}),
            ...(height ? { height } : {}),
          }
        : board,
    ),
  );
  return edit && { ...edit, label: 'Change artboard' };
}

/** A page's place among them: the order they are laid out and saved in. */
export function orderArtboard(
  photo: PhotoDocument,
  from: number,
  to: number,
): Edit | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  if (!boards[from] || !boards[to] || from === to) return null;
  const next = boards.filter((_, i) => i !== from);
  next.splice(to, 0, boards[from]);
  const edit = setArtboards(photo, next);
  return edit && { ...edit, label: 'Reorder artboards' };
}

/**
 * The canvas grown on each side by as much as a page reaches past it, its
 * new space `color`; what is on it stays where it is. Null when every page
 * is on the canvas.
 */
export function holdArtboards(
  photo: PhotoDocument,
  drawnFrame: Size,
  color?: string,
): Edit<CanvasSize> | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const frame = canvasSize(photo, drawnFrame);
  const left = Math.max(0, ...boards.map(({ x }) => -x));
  const top = Math.max(0, ...boards.map(({ y }) => -y));
  const right = Math.max(
    0,
    ...boards.map(({ x, width }) => x + width - frame.width),
  );
  const bottom = Math.max(
    0,
    ...boards.map(({ y, height }) => y + height - frame.height),
  );
  if (!left && !top && !right && !bottom) return null;
  let result: CanvasSize = frame;
  const grow =
    (across: number, down: number, anchor: string) => (now: PhotoDocument) => {
      if (!across && !down) return null;
      const made = resizeCanvas(now, result, {
        width: result.width + across,
        height: result.height + down,
        anchor,
        ...(color ? { color } : {}),
      });
      if (made) result = made.result;
      return made;
    };
  const edit = chained(photo, [
    grow(left, top, 'bottom-right'),
    grow(right, bottom, 'top-left'),
  ]);
  return edit && { ...edit, label: 'Canvas size', result };
}
