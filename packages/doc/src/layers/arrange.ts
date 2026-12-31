// Laying several items out at once (docs/bench/README.md: a model worked
// out a logo's geometry itself over seven scripts). Each item (a step, or a
// layer standing for what is on it) keeps its own shape; the arrangement
// only says where its box goes, and `moveAll` moves it there.

import type { Rect, Size } from '@photo/engine';
import type { PictureAspect } from '../canvas/layout';
import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { type Thing, thingsOf } from './align';
import { groupMove, moveAll, transformBox, unionOf } from './transform';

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
  /**
   * The area to arrange in, 0–1 of the canvas; the whole canvas by default.
   * `here`: round the middle of where they are, as much room as they need,
   * so none is shrunk.
   */
  within?: Rect | 'here';
  /** Room between items, a share of the canvas's shorter side (0.02 by default). */
  gap?: number;
  /** The canvas in pixels, so circles are round and gaps even on any frame. */
  size?: Size;
  /** The shape of the photos images draw whole. */
  pictureAspect?: PictureAspect;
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

/** The room an arrangement takes with everything as big as it is, round the middle of `around`. */
function roomFor(
  how: Arrangement,
  boxes: readonly Rect[],
  gap: { x: number; y: number },
  { width: W, height: H }: Size,
  around: Rect,
): Rect {
  const widest = Math.max(...boxes.map((box) => box.width));
  const tallest = Math.max(...boxes.map((box) => box.height));
  const sum = (side: 'width' | 'height', space: number) =>
    boxes.reduce((all, box) => all + box[side], 0) + space * (boxes.length - 1);
  let width = around.width;
  let height = around.height;
  if (how.kind === 'grid') {
    const columns = columnsOf(how, boxes.length);
    const rows = Math.ceil(boxes.length / columns);
    width = widest * columns + gap.x * (columns - 1);
    height = tallest * rows + gap.y * (rows - 1);
  } else if (how.kind === 'row') {
    width = sum('width', gap.x);
    height = tallest;
  } else if (how.kind === 'column') {
    width = widest;
    height = sum('height', gap.y);
  } else if (how.kind === 'circle') {
    // Each as far across as its corners reach, side by side round the ring.
    const reach = Math.max(
      ...boxes.map((box) => Math.hypot(box.width * W, box.height * H)),
    );
    const chord = reach + gap.x * W;
    const ring =
      boxes.length > 1 ? chord / (2 * Math.sin(Math.PI / boxes.length)) : 0;
    const side = 2 * ring + reach;
    width = side / W;
    height = side / H;
  }
  return {
    x: around.x + (around.width - width) / 2,
    y: around.y + (around.height - height) / 2,
    width,
    height,
  };
}

/** How many columns a grid of `count` has: as asked, else as square as it goes. */
const columnsOf = (
  { columns }: Extract<Arrangement, { kind: 'grid' }>,
  count: number,
) =>
  Math.max(
    1,
    Math.min(count, Math.round(columns ?? Math.ceil(Math.sqrt(count)))),
  );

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
 * sit. Each keeps its shape (shrunk to fit only when it must). One undo; null when nothing moves.
 */
export function arrangeSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  how: Arrangement,
  {
    within: asked = CANVAS,
    gap = 0.02,
    size,
    pictureAspect,
  }: ArrangeOptions = {},
): Edit | null {
  const items = thingsOf(photo, ids, { frame: size, pictureAspect }).flatMap(
    ({ id, box: from }) =>
      from.width > 0 && from.height > 0 ? [{ id, from }] : [],
  );
  if (!items.length) return null;
  const { width, height } = size ?? SQUARE;
  const short = Math.min(width, height);
  const gaps = {
    x: (gap * short) / width,
    y: (gap * short) / height,
  };
  const within =
    asked === 'here'
      ? roomFor(
          how,
          items.map(({ from }) => from),
          gaps,
          { width, height },
          unionOf(items.map(({ from }) => from)) as Rect,
        )
      : asked;
  let moves: Move[];
  switch (how.kind) {
    case 'grid':
      moves = grid(items, columnsOf(how, items.length), within, gaps);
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
      moves = circle(items, how, within, { width, height });
      break;
    case 'center': {
      const from = unionOf(items.map(({ from }) => from)) as Rect;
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
  const made = moveAll(
    photo,
    moves.map(({ ids: moved, from, to, rotation }) => {
      const go = { from, to, rotation, size };
      return {
        ids: moved,
        box: (box) => transformBox(box, go),
        point: groupMove(go),
      };
    }),
    size,
  );
  return (
    made && {
      label: LABELS[how.kind],
      steps: made.steps,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/**
 * The things of `ids` as they are read where they are: in rows from the
 * top, each from the left (one beside the middle of another is in its
 * row). What an arrangement made by hand puts first.
 */
export function readingOrder(
  photo: PhotoDocument,
  ids: readonly string[],
  options: Pick<ArrangeOptions, 'size' | 'pictureAspect'> = {},
): string[] {
  const things = thingsOf(photo, ids, {
    frame: options.size,
    pictureAspect: options.pictureAspect,
  }).sort((a, b) => a.box.y + a.box.height / 2 - b.box.y - b.box.height / 2);
  const rows: { top: number; bottom: number; things: Thing[] }[] = [];
  for (const thing of things) {
    const top = thing.box.y;
    const bottom = top + thing.box.height;
    const row = rows.at(-1);
    // The middle of either is beside the other.
    const beside =
      row &&
      ((top + bottom) / 2 < row.bottom || top < (row.top + row.bottom) / 2);
    if (beside) row.things.push(thing);
    else rows.push({ top, bottom, things: [thing] });
  }
  return rows.flatMap(({ things: row }) =>
    row.sort((a, b) => a.box.x - b.box.x).map(({ id }) => id),
  );
}
