import { fromView, inView, modelView } from '../model-view';
import type { Rect, Size } from '../types';

/*
 * Geometry around the subject the cutout model finds: the box it takes, a
 * frame made around that box (product photos: the same margin in every
 * photo of a batch), and the soft shadow it stands on. Pure: the worker's
 * layers draw with these.
 */

/**
 * How likely each cell belongs to the subject, 0–1, on a grid `size` cells
 * across and `rows` down (`size` unless said) over the image, or over the
 * part of it the model looked at (`view`, 0–1 of the image,
 * `core/model-view.ts`; it may reach past the image's edges). A closer
 * look finer than the grid holds over all of that keeps its cells over
 * its own part (`detail`), which then decides there.
 */
export type SubjectGrid = {
  size: number;
  rows?: number;
  data: ArrayLike<number>;
  view?: Rect;
  detail?: SubjectDetail;
};

/** Finer cells, `size` across and `rows` down, over `area` (0–1 of the image, inside it). */
export type SubjectDetail = {
  size: number;
  rows: number;
  data: ArrayLike<number>;
  area: Rect;
};

/** The whole image, in its 0–1 units. */
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** A cell counts as subject from this likelihood on. */
const SUBJECT = 0.5;

/** Specks at a side, together less than this share of the subject, are not its edge. */
const SPECKS = 0.001;

/**
 * A row (or column) with at least this share of the fullest one’s cells
 * is the subject, never a speck: on a fine grid (1024 cells) a straight
 * edge's row is under `SPECKS` of a tall subject.
 */
const SOLID = 0.05;

/**
 * The first and last index whose running total passes `trim` from each
 * end, or that is solid (`SOLID` of the fullest).
 */
function span(counts: Uint32Array, trim: number): [number, number] {
  let most = 0;
  for (const count of counts) most = Math.max(most, count);
  const solid = Math.max(1, most * SOLID);
  let first = 0;
  for (let sum = 0; first < counts.length; first++) {
    sum += counts[first];
    if (sum > trim || counts[first] >= solid) break;
  }
  let last = counts.length - 1;
  for (let sum = 0; last > first; last--) {
    sum += counts[last];
    if (sum > trim || counts[last] >= solid) break;
  }
  return [first, last];
}

/** Whether a cell's middle (`at` of `size` along a view from `start`, `length` long) is over the image. */
const overImage = (at: number, size: number, start: number, length: number) => {
  const u = start + ((at + 0.5) / size) * length;
  return u >= 0 && u <= 1;
};

/**
 * The box (0–1 of the image) around what is clearly subject, or null when
 * the grid finds none. A few stray cells at a side don't stretch it; cells
 * past the image's edges (in a view reaching past them) don't count.
 */
export function subjectBox({
  size,
  rows: down = size,
  data,
  view = WHOLE,
}: SubjectGrid): Rect | null {
  const columns = new Uint32Array(size);
  const rows = new Uint32Array(down);
  let total = 0;
  for (let y = 0; y < down; y++) {
    if (!overImage(y, down, view.y, view.height)) continue;
    for (let x = 0; x < size; x++) {
      if (!overImage(x, size, view.x, view.width)) continue;
      if (data[y * size + x] < SUBJECT) continue;
      columns[x]++;
      rows[y]++;
      total++;
    }
  }
  if (!total) return null;
  const trim = total * SPECKS;
  const [left, right] = span(columns, trim);
  const [top, bottom] = span(rows, trim);
  const box = fromView(
    {
      x: left / size,
      y: top / down,
      width: (right + 1 - left) / size,
      height: (bottom + 1 - top) / down,
    },
    view,
  );
  if (view === WHOLE) return box;
  // Inside the image.
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  return {
    x,
    y,
    width: Math.min(1, box.x + box.width) - x,
    height: Math.min(1, box.y + box.height) - y,
  };
}

export type SubjectFraming = {
  /** Width / height of the result; 0 keeps the image's. */
  aspect: number;
  /** Space around the subject, % of the result's shorter side. */
  margin: number;
  /** `bottom` stands the subject on the bottom margin (shoes, bottles). */
  align: 'center' | 'bottom';
};

/**
 * The smallest canvas of `aspect` that holds the subject's box with the
 * margin on every side, and where the image's top-left goes on it (px;
 * negative when the canvas cuts into the image). Sizes are in the image's
 * pixels, so a preview frames as the full-size image does.
 */
export function frameAround(
  image: Size,
  box: Rect,
  { aspect, margin, align }: SubjectFraming,
): Size & { x: number; y: number } {
  const ratio = aspect > 0 ? aspect : image.width / image.height;
  const part = Math.min(0.4, Math.max(0, margin / 100));
  // The margin is a share of the shorter side: height × min(ratio, 1).
  const share = 2 * part * Math.min(ratio, 1);
  const boxWidth = Math.max(1, box.width * image.width);
  const boxHeight = Math.max(1, box.height * image.height);
  const height = Math.max(boxWidth / (ratio - share), boxHeight / (1 - share));
  const width = height * ratio;
  const space = part * Math.min(width, height);
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    x: (width - boxWidth) / 2 - box.x * image.width,
    y:
      (align === 'bottom'
        ? height - space - boxHeight
        : (height - boxHeight) / 2) -
      box.y * image.height,
  };
}

/** A filled ellipse, blurred by `blur` px and drawn at `alpha`. */
export type ShadowPart = {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  blur: number;
  alpha: number;
};

export type ContactShadow = {
  /** How dark, 0–100. */
  strength: number;
  /** Its width, % of the subject's. */
  size: number;
  /** 0 a crisp edge, 100 a wide, soft one. */
  softness: number;
};

/** How far a blurred part shows past its edge, in blurs: what is left is too faint to see. */
const BLUR_REACH = 2.5;

/**
 * The shadow a subject casts on the surface it stands on, under its box
 * (px): a dark, tight core where it touches and a wider, lighter shade
 * around, both flat as a floor seen from the front. With space under the
 * foot (a product framed with a margin) it fades out above `floor`, the
 * picture's bottom edge (px), flatter when the space is short, never cut
 * by the edge; a subject the edge cuts has its shadow cut too. Empty at
 * strength 0.
 */
export function contactShadow(
  box: Rect,
  { strength, size, softness }: ContactShadow,
  floor = Number.POSITIVE_INFINITY,
): ShadowPart[] {
  const dark = Math.min(1, Math.max(0, strength / 100));
  const width = (box.width * size) / 100;
  if (!dark || width <= 0) return [];
  const soft = Math.min(1, Math.max(0, softness / 100));
  const cx = box.x + box.width / 2;
  const foot = box.y + box.height;
  const rx = width / 2;
  const tall = rx * 0.14;
  // The wide shade reaches furthest down: flatten both to end above the floor.
  const reach = tall * (1.15 + BLUR_REACH * (0.5 + 2 * soft));
  const room = floor - foot;
  const ry = room > 0 ? tall * Math.min(1, room / reach) : tall;
  // Only what is past the foot shows: the subject covers the rest.
  return [
    {
      cx,
      cy: foot + ry * 0.15,
      rx,
      ry,
      blur: ry * (0.5 + 2 * soft),
      alpha: dark * 0.5,
    },
    {
      cx,
      cy: foot,
      rx: rx * 0.75,
      ry: ry * 0.4,
      blur: ry * (0.1 + 0.4 * soft),
      alpha: dark * 0.9,
    },
  ];
}

/** A subject the model saw at more than this share of what it looked at (its longer side) needs no closer look. */
const SEEN_LARGE = 0.6;

/** Room round the subject in a closer look, a share of its box each side. */
const ROOM = 0.12;

/**
 * Where to show the model the photo again, closer (0–1 of the image): the
 * subject's box with room round it, inside the image; or null when the
 * model already saw the subject large in what it looked at (`seenIn`, the
 * view of its first look; the whole image unless said). A model sees the
 * whole photo at its small input, so a small subject's edge was seen in
 * few cells.
 */
export function lookAgainAt(box: Rect, seenIn: Rect = WHOLE): Rect | null {
  const seen = inView(box, seenIn);
  if (Math.max(seen.width, seen.height) > SEEN_LARGE) return null;
  const padX = box.width * ROOM + 0.02 * seenIn.width;
  const padY = box.height * ROOM + 0.02 * seenIn.height;
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padY);
  return {
    x,
    y,
    width: Math.min(1, box.x + box.width + padX) - x,
    height: Math.min(1, box.y + box.height + padY) - y,
  };
}

/** The grid's likelihood at (u, v), 0–1 of what it covers, between its cells. */
function sampleGrid(
  { size, rows = size, data }: SubjectGrid,
  u: number,
  v: number,
) {
  const x = Math.min(size - 1, Math.max(0, u * size - 0.5));
  const y = Math.min(rows - 1, Math.max(0, v * rows - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(rows - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const top = data[y0 * size + x0] * (1 - fx) + data[y0 * size + x1] * fx;
  const bottom = data[y1 * size + x0] * (1 - fx) + data[y1 * size + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

/** How far into a closer look its crop fades in from a side inside the image, a share of the crop. */
const FADE = 0.06;

/** The finest grid a closer look is put on: this many cells across a square one, as many in all for another. */
const MOST_CELLS = 2048;

/** A closer look whose cells are at most this many of the image's pixels (their longer side) is fine enough: about one. */
const FINE = 1.25;

/**
 * The most tiles a closer look is split into, each a run of the model: with
 * the first look and the closer one over all of it, 8 runs at most (about
 * 3 s each for the large model on a GPU, well under 1 s for the small one).
 */
export const MOST_TILES = 6;

/** How far neighbouring tiles overlap, a share of a tile's side: where one fades into the next. */
const OVERLAP = 0.125;

/**
 * How far round a closer look's cell its tiles may decide (in its cells):
 * a tile sees only part of the subject, so it sharpens the edges the look
 * over all of it found and never adds or takes away what that look was
 * sure of round there.
 */
const SPREAD = 2;

/**
 * One part of a closer look the model is shown on its own (0–1 of the
 * image), and how far it fades into the tiles beside it at each side
 * (0–1 of the image; 0 at the closer look's own edges).
 */
export type CloseTile = {
  area: Rect;
  fade: { left: number; top: number; right: number; bottom: number };
};

/** A tile and the model's look at it: `grid` over `view`, the tile widened as the model takes it. */
export type TileLook = CloseTile & { grid: SubjectGrid; view: Rect };

/** The part of `rect` inside the image. */
function insideImage(rect: Rect): Rect {
  const x = Math.max(0, rect.x);
  const y = Math.max(0, rect.y);
  return {
    x,
    y,
    width: Math.min(1, rect.x + rect.width) - x,
    height: Math.min(1, rect.y + rect.height) - y,
  };
}

/**
 * The tiles a closer look at `crop` (0–1 of an `image`-sized image; it may
 * reach past its edges) is split into, overlapping, so a model with a
 * `size` square input sees its part of the image in cells about a pixel
 * across (`FINE`): the fewest that do, else the finest of at most
 * `MOST_TILES`. None when one look at the crop is that fine already.
 */
export function closeTiles(crop: Rect, image: Size, size: number): CloseTile[] {
  const once = Math.max(crop.width * image.width, crop.height * image.height);
  if (once / size <= FINE) return [];
  const area = insideImage(crop);
  const wide = area.width * image.width;
  const tall = area.height * image.height;
  /** A tile's side, `count` of them along `length` px. */
  const side = (length: number, count: number) =>
    length / (count - (count - 1) * OVERLAP);
  type Layout = { across: number; down: number; cell: number };
  /** Fine enough in fewer tiles, else finer. */
  const better = (a: Layout, b: Layout) => {
    const tiles = a.across * a.down - b.across * b.down;
    if (a.cell <= FINE !== b.cell <= FINE) return a.cell <= FINE;
    if (a.cell <= FINE) return tiles < 0 || (tiles === 0 && a.cell < b.cell);
    return a.cell < b.cell || (a.cell === b.cell && tiles < 0);
  };
  let best: Layout | null = null;
  for (let across = 1; across <= MOST_TILES; across++) {
    for (let down = 1; across * down <= MOST_TILES; down++) {
      if (across * down < 2) continue;
      // A tile shown to the model: its shorter side widened, never its longer.
      const cell = Math.max(side(wide, across), side(tall, down)) / size;
      const layout = { across, down, cell };
      if (!best || better(layout, best)) best = layout;
    }
  }
  if (!best || best.cell >= once / size) return [];
  const { across, down } = best;
  const width = side(area.width, across);
  const height = side(area.height, down);
  const tiles: CloseTile[] = [];
  for (let row = 0; row < down; row++) {
    for (let column = 0; column < across; column++) {
      tiles.push({
        area: {
          x: area.x + column * width * (1 - OVERLAP),
          y: area.y + row * height * (1 - OVERLAP),
          width,
          height,
        },
        fade: {
          left: column > 0 ? width * OVERLAP : 0,
          right: column < across - 1 ? width * OVERLAP : 0,
          top: row > 0 ? height * OVERLAP : 0,
          bottom: row < down - 1 ? height * OVERLAP : 0,
        },
      });
    }
  }
  return tiles;
}

/** Where cells along one side fall on a grid there: each one's two nearest cells of it and the share of the second. */
type Axis = { low: Int32Array; high: Int32Array; share: Float32Array };

/** The middles of `count` cells along `start`…`start + length`. */
const middles = (count: number, start: number, length: number) =>
  Float64Array.from(
    { length: count },
    (_, i) => start + ((i + 0.5) / count) * length,
  );

/**
 * Where each of the cells at `at` (their middles along one side) falls on
 * `cells` cells along `from`…`from + span` (all 0–1 of the image), as
 * `sampleGrid` reads them: worked out once for a whole row or column.
 */
function axis(
  at: Float64Array,
  cells: number,
  from: number,
  span: number,
): Axis {
  const low = new Int32Array(at.length);
  const high = new Int32Array(at.length);
  const share = new Float32Array(at.length);
  for (let i = 0; i < at.length; i++) {
    const cell = Math.min(
      cells - 1,
      Math.max(0, ((at[i] - from) / span) * cells - 0.5),
    );
    low[i] = Math.floor(cell);
    high[i] = Math.min(cells - 1, low[i] + 1);
    share[i] = cell - low[i];
  }
  return { low, high, share };
}

/**
 * How far inside `from`…`from + span` each of the cells at `at` is, 0–1:
 * rising over `before` from its start and falling over `after` to its end
 * (0: none, a step there).
 */
function inside(
  at: Float64Array,
  from: number,
  span: number,
  before: number,
  after: number,
): Float32Array {
  const ramp = (distance: number, fade: number) =>
    fade > 0
      ? Math.min(1, Math.max(0, distance / fade))
      : distance >= 0
        ? 1
        : 0;
  return Float32Array.from(
    at,
    (u) => ramp(u - from, before) * ramp(from + span - u, after),
  );
}

/** A grid placed on another's columns (`x`) and lines (`y`): its likelihood at that one's cell (x, y). */
function read(
  grid: { data: ArrayLike<number>; size: number; x: Axis; y: Axis },
  x: number,
  y: number,
) {
  const { data, size } = grid;
  const x0 = grid.x.low[x];
  const x1 = grid.x.high[x];
  const fx = grid.x.share[x];
  const top = grid.y.low[y] * size;
  const bottom = grid.y.high[y] * size;
  const fy = grid.y.share[y];
  return (
    (data[top + x0] * (1 - fx) + data[top + x1] * fx) * (1 - fy) +
    (data[bottom + x0] * (1 - fx) + data[bottom + x1] * fx) * fy
  );
}

/** The least and most of each cell's neighbours `reach` cells round it. */
function spread(
  { size, rows = size, data }: SubjectGrid,
  reach: number,
): { low: SubjectGrid; high: SubjectGrid } {
  const low = new Float32Array(size * rows);
  const high = new Float32Array(size * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < size; x++) {
      let least = 1;
      let most = 0;
      for (
        let j = Math.max(0, y - reach);
        j <= Math.min(rows - 1, y + reach);
        j++
      ) {
        for (
          let i = Math.max(0, x - reach);
          i <= Math.min(size - 1, x + reach);
          i++
        ) {
          const value = data[j * size + i];
          least = Math.min(least, value);
          most = Math.max(most, value);
        }
      }
      low[y * size + x] = least;
      high[y * size + x] = most;
    }
  }
  return { low: { size, rows, data: low }, high: { size, rows, data: high } };
}

/**
 * One grid from the model's looks, over the part of the image the first
 * looked at (its `view` inside the image: no cells past its edges, where
 * there is nothing): the `close` look (over `crop`, 0–1 of the image; it
 * may reach past its edges) inside its crop, fading in from its sides that
 * lie inside the image, and the `first` look everywhere else. Inside the
 * crop its `tiles` (`closeTiles`) decide where they were shown, each fading
 * into the next over their overlap, within what the close look found round
 * there (`SPREAD`). Its cells are as fine as the finest look's, square in
 * the image's pixels (`image`, its size; a square view unless given) and
 * no finer than a pixel, so the close look keeps its detail on a long
 * image too; finer than the grid holds over the whole view, the crop's
 * part of the image keeps its own cells (`detail`).
 */
export function closerLook(
  first: SubjectGrid,
  close: SubjectGrid,
  crop: Rect,
  image?: Size,
  tiles: TileLook[] = [],
): SubjectGrid {
  const seenIn = first.view ?? WHOLE;
  // The grid covers what the first look saw of the image.
  const view = insideImage(seenIn);
  // Its sides in the image's pixels, its longer 1 (or a square).
  const wide = image ? view.width * image.width : 1;
  const tall = image ? view.height * image.height : 1;
  const across = wide / Math.max(wide, tall);
  const down = tall / Math.max(wide, tall);
  /** A rect's longer side in those units. */
  const longer = (rect: Rect) =>
    Math.max(
      (rect.width / view.width) * across,
      (rect.height / view.height) * down,
    );
  // The finest look's cells to a unit: the close one's or a tile's; never
  // finer than a pixel.
  let fine = close.size / longer(crop);
  for (const tile of tiles)
    fine = Math.max(fine, tile.grid.size / longer(tile.view));
  if (image) fine = Math.min(fine, Math.max(wide, tall));
  // At least as fine as the first look over it.
  let size = Math.max(
    Math.ceil((first.size * view.width) / seenIn.width),
    Math.ceil(fine * across),
  );
  let rows = Math.max(
    Math.ceil(((first.rows ?? first.size) * view.height) / seenIn.height),
    Math.ceil(fine * down),
  );
  const fit = MOST_CELLS / Math.sqrt(size * rows);
  if (fit < 1) {
    size = Math.max(1, Math.floor(size * fit));
    rows = Math.max(1, Math.floor(rows * fit));
  }
  // What the close look found round each of its cells: what tiles may choose between.
  const bounds = tiles.length ? spread(close, SPREAD) : null;
  /** The likelihood on a `columns` × `lines` grid over `area` (0–1 of the image). */
  const fill = (area: Rect, columns: number, lines: number) => {
    // Its cells' middles, 0–1 of the image.
    const xs = middles(columns, area.x, area.width);
    const ys = middles(lines, area.y, area.height);
    const placed = (grid: SubjectGrid, over: Rect) => ({
      data: grid.data,
      size: grid.size,
      x: axis(xs, grid.size, over.x, over.width),
      y: axis(ys, grid.rows ?? grid.size, over.y, over.height),
    });
    const base = placed(first, seenIn);
    const closer = placed(close, crop);
    // How far into the crop: it fades in from its sides inside the image.
    const fadeX = FADE * crop.width;
    const fadeY = FADE * crop.height;
    const inX = inside(
      xs,
      crop.x,
      crop.width,
      crop.x > 0 ? fadeX : 0,
      crop.x + crop.width < 1 ? fadeX : 0,
    );
    const inY = inside(
      ys,
      crop.y,
      crop.height,
      crop.y > 0 ? fadeY : 0,
      crop.y + crop.height < 1 ? fadeY : 0,
    );
    const parts = tiles.map(({ area: part, fade, grid, view: shown }) => ({
      ...placed(grid, shown),
      across: inside(xs, part.x, part.width, fade.left, fade.right),
      down: inside(ys, part.y, part.height, fade.top, fade.bottom),
    }));
    const low = bounds && { ...closer, data: bounds.low.data };
    const high = bounds && { ...closer, data: bounds.high.data };
    const out = new Float32Array(columns * lines);
    for (let y = 0; y < lines; y++) {
      for (let x = 0; x < columns; x++) {
        const seen = read(base, x, y);
        const weight = Math.min(inX[x], inY[y]);
        if (weight <= 0) {
          out[y * columns + x] = seen;
          continue;
        }
        let found = read(closer, x, y);
        if (low && high) {
          let sum = 0;
          let total = 0;
          for (const part of parts) {
            const w = part.across[x] * part.down[y];
            if (w <= 0) continue;
            sum += w * read(part, x, y);
            total += w;
          }
          if (total > 0) {
            found = Math.min(
              read(high, x, y),
              Math.max(read(low, x, y), sum / total),
            );
          }
        }
        out[y * columns + x] = seen * (1 - weight) + found * weight;
      }
    }
    return out;
  };
  const data = fill(view, size, rows);
  // Finer than the grid holds: the crop's part keeps its own cells.
  let detail: SubjectDetail | undefined;
  if (image && fit < 1) {
    const area = insideImage(crop);
    // Its cells as fine, in the image's pixels.
    const cell = Math.max(wide, tall) / fine;
    let columns = Math.ceil((area.width * image.width) / cell);
    let lines = Math.ceil((area.height * image.height) / cell);
    const room = MOST_CELLS / Math.sqrt(columns * lines);
    if (room < 1) {
      columns = Math.max(1, Math.floor(columns * room));
      lines = Math.max(1, Math.floor(lines * room));
    }
    // Only when finer than the grid there.
    if (columns > (size * area.width) / view.width) {
      detail = {
        size: columns,
        rows: lines,
        data: fill(area, columns, lines),
        area,
      };
    }
  }
  return {
    size,
    ...(rows === size ? {} : { rows }),
    data,
    ...(first.view ? { view } : {}),
    ...(detail ? { detail } : {}),
  };
}

/**
 * The model's look at `view` of the image (0–1 of it; it may reach past
 * its edges): a grid over that view. A tile's look (`like`, the look over
 * all of the part it is in) answers on that look's scale: a tile may be
 * all subject or all background.
 */
export type SubjectLook = (
  view: Rect,
  like?: SubjectGrid,
) => Promise<SubjectGrid>;

/**
 * How likely each part of an `image`-sized picture belongs to its subject,
 * from a model that sees a square (`look`), stretching it at most
 * `stretch` long: first the whole picture (a long one in a view widened
 * round it, `modelView`), then, when it saw the subject small, closer
 * round it (`lookAgainAt`), in tiles too when the model's cells there are
 * still coarser than about a pixel (`closeTiles`, `closerLook`). At most
 * 2 + `MOST_TILES` looks.
 */
export async function seeSubject(
  image: Size,
  look: SubjectLook,
  stretch: number,
): Promise<SubjectGrid & { view: Rect }> {
  const view = modelView(WHOLE, image, { stretch });
  const first = { ...(await look(view)), view };
  // A small subject was seen in few cells: show the model it again, closer.
  const box = subjectBox(first);
  const crop = box && lookAgainAt(box, view);
  if (!crop) return first;
  const closeView = modelView(crop, image, { stretch });
  const close = await look(closeView);
  const tiles: TileLook[] = [];
  for (const tile of closeTiles(closeView, image, close.size)) {
    const shown = modelView(tile.area, image, { stretch });
    tiles.push({ ...tile, view: shown, grid: await look(shown, close) });
  }
  const both = closerLook(first, close, closeView, image, tiles);
  return { ...both, view: both.view ?? view };
}

/**
 * The grid's likelihood at (u, v), 0–1 of the image, between its cells:
 * what `maskCanvas` draws there; 0 past its view.
 */
export function subjectAt(grid: SubjectGrid, u: number, v: number): number {
  const { view = WHOLE, detail } = grid;
  if (
    detail &&
    u >= detail.area.x &&
    u <= detail.area.x + detail.area.width &&
    v >= detail.area.y &&
    v <= detail.area.y + detail.area.height
  ) {
    return sampleGrid(
      detail,
      (u - detail.area.x) / detail.area.width,
      (v - detail.area.y) / detail.area.height,
    );
  }
  const x = (u - view.x) / view.width;
  const y = (v - view.y) / view.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return 0;
  return sampleGrid(grid, x, y);
}

/**
 * The whole pixels of a `width` × `height` image inside `area` (0–1 of
 * it): where a closer look's cells decide (`maskCanvas` draws them only
 * there); null when none is.
 */
export function wholePixelsIn(area: Rect, width: number, height: number) {
  const left = Math.ceil(area.x * width);
  const top = Math.ceil(area.y * height);
  const right = Math.floor((area.x + area.width) * width);
  const bottom = Math.floor((area.y + area.height) * height);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

/**
 * The grid's likelihood at each pixel of a `width` × `height` image
 * (0–1, row by row), unrounded: what `maskCanvas` draws, read at each
 * pixel's middle; its `detail` over the whole pixels inside its part, 0
 * past its view. What the GPU engine's subject mask is held to.
 */
export function subjectAlphas(
  grid: SubjectGrid,
  width: number,
  height: number,
): Float32Array {
  const { view = WHOLE, detail } = grid;
  const part = detail && wholePixelsIn(detail.area, width, height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const gy = (v - view.y) / view.height;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      if (
        detail &&
        part &&
        x >= part.left &&
        x < part.right &&
        y >= part.top &&
        y < part.bottom
      ) {
        out[y * width + x] = sampleGrid(
          detail,
          (u - detail.area.x) / detail.area.width,
          (v - detail.area.y) / detail.area.height,
        );
        continue;
      }
      const gx = (u - view.x) / view.width;
      if (gx < 0 || gx > 1 || gy < 0 || gy > 1) continue;
      out[y * width + x] = sampleGrid(grid, gx, gy);
    }
  }
  return out;
}
