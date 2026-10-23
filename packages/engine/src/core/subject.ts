import { fromView, inView } from './model-view';
import type { Rect, Size } from './types';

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
 * `core/model-view.ts`; it may reach past the image's edges).
 */
export type SubjectGrid = {
  size: number;
  rows?: number;
  data: ArrayLike<number>;
  view?: Rect;
};

/** The whole image, in its 0–1 units. */
const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** A cell counts as subject from this likelihood on. */
const SUBJECT = 0.5;

/** Specks at a side, together less than this share of the subject, are not its edge. */
const SPECKS = 0.001;

/** The first and last index whose running total passes `trim` from each end. */
function span(counts: Uint32Array, trim: number): [number, number] {
  let first = 0;
  for (let sum = 0; first < counts.length; first++) {
    sum += counts[first];
    if (sum > trim) break;
  }
  let last = counts.length - 1;
  for (let sum = 0; last > first; last--) {
    sum += counts[last];
    if (sum > trim) break;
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

/**
 * One grid from the model's two looks, over the part of the image the
 * first looked at (its `view` inside the image: no cells past its edges,
 * where there is nothing): the `close` look (over `crop`, 0–1 of the image; it may reach
 * past its edges) inside its crop, fading in from its sides that lie
 * inside the image, and the `first` look everywhere else; its cells as
 * fine as the close look's and square in the image's pixels (`image`, its
 * size; a square view unless given), so the close look keeps its detail
 * on a long image too.
 */
export function closerLook(
  first: SubjectGrid,
  close: SubjectGrid,
  crop: Rect,
  image?: Size,
): SubjectGrid {
  const seenIn = first.view ?? WHOLE;
  // The grid covers what the first look saw of the image.
  const left = Math.max(0, seenIn.x);
  const top = Math.max(0, seenIn.y);
  const view = {
    x: left,
    y: top,
    width: Math.min(1, seenIn.x + seenIn.width) - left,
    height: Math.min(1, seenIn.y + seenIn.height) - top,
  };
  // Its sides in the image's pixels, its longer 1 (or a square).
  const wide = image ? view.width * image.width : 1;
  const tall = image ? view.height * image.height : 1;
  const across = wide / Math.max(wide, tall);
  const down = tall / Math.max(wide, tall);
  // The close look's longer side in those units: its cells' longer side
  // is that over its size.
  const seen = Math.max(
    (crop.width / view.width) * across,
    (crop.height / view.height) * down,
  );
  // At least as fine as the first look over it.
  let size = Math.max(
    Math.ceil((first.size * view.width) / seenIn.width),
    Math.ceil((close.size * across) / seen),
  );
  let rows = Math.max(
    Math.ceil(((first.rows ?? first.size) * view.height) / seenIn.height),
    Math.ceil((close.size * down) / seen),
  );
  const fit = MOST_CELLS / Math.sqrt(size * rows);
  if (fit < 1) {
    size = Math.max(1, Math.floor(size * fit));
    rows = Math.max(1, Math.floor(rows * fit));
  }
  const data = new Float32Array(size * rows);
  const open = {
    left: crop.x > 0,
    top: crop.y > 0,
    right: crop.x + crop.width < 1,
    bottom: crop.y + crop.height < 1,
  };
  for (let y = 0; y < rows; y++) {
    const v = (y + 0.5) / rows;
    const cv = (view.y + v * view.height - crop.y) / crop.height;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const cu = (view.x + u * view.width - crop.x) / crop.width;
      const base = sampleGrid(
        first,
        (view.x + u * view.width - seenIn.x) / seenIn.width,
        (view.y + v * view.height - seenIn.y) / seenIn.height,
      );
      let weight = 0;
      if (cu >= 0 && cu <= 1 && cv >= 0 && cv <= 1) {
        const near = Math.min(
          open.left ? cu : 1,
          open.right ? 1 - cu : 1,
          open.top ? cv : 1,
          open.bottom ? 1 - cv : 1,
        );
        weight = Math.min(1, near / FADE);
      }
      data[y * size + x] =
        weight > 0
          ? base * (1 - weight) + sampleGrid(close, cu, cv) * weight
          : base;
    }
  }
  return {
    size,
    ...(rows === size ? {} : { rows }),
    data,
    ...(first.view ? { view } : {}),
  };
}
