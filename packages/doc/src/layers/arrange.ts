// Laying several items out at once (docs/bench/README.md: a model worked
// out a logo's geometry itself over seven scripts). Each item (a step, or a
// layer standing for what is on it) keeps its own shape; the arrangement
// only says where its box goes, and `transformSteps` moves it there.

import type { Rect, Size } from '@photo/engine';

import type { PhotoDocument } from '../document';
import { chained, type Edit } from '../edit';
import { placedBounds, transformSteps } from './transform';

/** How items are laid out. */
export type Arrangement =
  /** In rows of `columns` (by default as square as it goes), each centered in its cell. */
  | { kind: 'grid'; columns?: number }
  /** Side by side (row) or one under another (column), in the order given. */
  | { kind: 'row' | 'column'; align?: 'start' | 'center' | 'end' }
  /**
   * Evenly round a circle, the first at `start` degrees (0 is the top,
   * clockwise). `radius` is a share of the area's shorter side (by default
   * as large as fits); `turn` turns each to face out, as letters on a ring.
   */
  | { kind: 'circle'; radius?: number; start?: number; turn?: boolean }
  /** All of them, as they sit together, centered. */
  | { kind: 'center' };

export type ArrangeOptions = {
  /** The area to arrange in, 0–1 of the canvas; the whole canvas by default. */
  within?: Rect;
  /** Room between items, a share of the canvas's shorter side (0.02 by default). */
  gap?: number;
  /** The canvas in pixels, so circles are round and gaps even on any frame. */
  size?: Size;
};

const CANVAS: Rect = { x: 0, y: 0, width: 1, height: 1 };
const SQUARE: Size = { width: 1, height: 1 };

const LABELS: Record<Arrangement['kind'], string> = {
  grid: 'Arrange in a grid',
  row: 'Arrange in a row',
  column: 'Arrange in a column',
  circle: 'Arrange in a circle',
  center: 'Center',
};

/** Where one item's box goes, and how far it turns. */
type Move = { ids: string[]; from: Rect; to: Rect; rotation?: number };

/** A box of `from`'s shape, at most `w` × `h` (never larger), centered on `cx`, `cy`. */
function fitted(from: Rect, cx: number, cy: number, w: number, h: number) {
  const k = Math.min(1, w / from.width, h / from.height);
  const width = from.width * k;
  const height = from.height * k;
  return { x: cx - width / 2, y: cy - height / 2, width, height };
}

function grid(
  items: { id: string; from: Rect }[],
  columns: number,
  area: Rect,
  gap: { x: number; y: number },
): Move[] {
  const rows = Math.ceil(items.length / columns);
  const cellW = (area.width - gap.x * (columns - 1)) / columns;
  const cellH = (area.height - gap.y * (rows - 1)) / rows;
  return items.map(({ id, from }, i) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    const cx = area.x + column * (cellW + gap.x) + cellW / 2;
    const cy = area.y + row * (cellH + gap.y) + cellH / 2;
    return { ids: [id], from, to: fitted(from, cx, cy, cellW, cellH) };
  });
}

function line(
  items: { id: string; from: Rect }[],
  across: boolean,
  align: 'start' | 'center' | 'end',
  area: Rect,
  gap: number,
): Move[] {
  const main = across ? 'width' : 'height';
  const cross = across ? 'height' : 'width';
  const room = area[main] - gap * (items.length - 1);
  const used = items.reduce((sum, { from }) => sum + from[main], 0);
  // Too long for the area: all shrink alike, the gaps stay.
  const tallest = Math.max(...items.map(({ from }) => from[cross]));
  const k = Math.min(1, room / used, area[cross] / tallest);
  let at =
    (across ? area.x : area.y) +
    (area[main] - (used * k + gap * (items.length - 1))) / 2;
  return items.map(({ id, from }) => {
    const length = from[main] * k;
    const breadth = from[cross] * k;
    const start = across ? area.y : area.x;
    const side =
      align === 'start'
        ? start
        : align === 'end'
          ? start + area[cross] - breadth
          : start + (area[cross] - breadth) / 2;
    const to = across
      ? { x: at, y: side, width: length, height: breadth }
      : { x: side, y: at, width: breadth, height: length };
    at += length + gap;
    return { ids: [id], from, to };
  });
}

function circle(
  items: { id: string; from: Rect }[],
  how: Extract<Arrangement, { kind: 'circle' }>,
  area: Rect,
  size: Size,
): Move[] {
  // In pixels, so the circle is round on any frame.
  const cx = (area.x + area.width / 2) * size.width;
  const cy = (area.y + area.height / 2) * size.height;
  const short = Math.min(area.width * size.width, area.height * size.height);
  const reach = Math.max(
    ...items.map(({ from }) =>
      Math.hypot(from.width * size.width, from.height * size.height),
    ),
  );
  const radius =
    how.radius !== undefined
      ? how.radius * short
      : Math.max(0, short / 2 - reach / 2);
  const start = how.start ?? 0;
  return items.map(({ id, from }, i) => {
    const degrees = start + (360 * i) / items.length;
    const angle = (degrees * Math.PI) / 180;
    const x = (cx + radius * Math.sin(angle)) / size.width;
    const y = (cy - radius * Math.cos(angle)) / size.height;
    return {
      ids: [id],
      from,
      to: { ...from, x: x - from.width / 2, y: y - from.height / 2 },
      ...(how.turn ? { rotation: degrees } : {}),
    };
  });
}

/**
 * Lays the boxes of `ids` (steps, or layers standing for what is on them)
 * out together: a grid, a row, a column, a circle, or centered as they
 * sit. Each keeps its shape (shrunk to fit only when it must); the boxes
 * move with `transformSteps`. One undo; null when nothing moves.
 */
export function arrangeSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: Arrangement,
  { within = CANVAS, gap = 0.02, size = SQUARE }: ArrangeOptions = {},
): Edit | null {
  const items = ids.flatMap((id) => {
    const from = placedBounds(photo, [id], size);
    return from && from.width > 0 && from.height > 0 ? [{ id, from }] : [];
  });
  if (!items.length) return null;
  const short = Math.min(size.width, size.height);
  const gaps = {
    x: (gap * short) / size.width,
    y: (gap * short) / size.height,
  };
  let moves: Move[];
  switch (how.kind) {
    case 'grid':
      moves = grid(
        items,
        Math.max(
          1,
          Math.min(
            items.length,
            Math.round(how.columns ?? Math.ceil(Math.sqrt(items.length))),
          ),
        ),
        within,
        gaps,
      );
      break;
    case 'row':
    case 'column':
      moves = line(
        items,
        how.kind === 'row',
        how.align ?? 'center',
        within,
        how.kind === 'row' ? gaps.x : gaps.y,
      );
      break;
    case 'circle':
      moves = circle(items, how, within, size);
      break;
    case 'center': {
      const from = placedBounds(
        photo,
        items.map(({ id }) => id),
        size,
      ) as Rect;
      moves = [
        {
          ids: items.map(({ id }) => id),
          from,
          to: {
            ...from,
            x: within.x + (within.width - from.width) / 2,
            y: within.y + (within.height - from.height) / 2,
          },
        },
      ];
      break;
    }
  }
  const made = chained(
    photo,
    moves.map(
      ({ ids: moved, from, to, rotation }) =>
        (now) =>
          transformSteps(now, moved, { from, to, rotation, size }),
    ),
  );
  return made && { ...made, label: LABELS[how.kind] };
}
