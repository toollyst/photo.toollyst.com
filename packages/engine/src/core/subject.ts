import type { Rect, Size } from './types';

/*
 * Geometry around the subject the cutout model finds: the box it takes, a
 * frame made around that box (product photos: the same margin in every
 * photo of a batch), and the soft shadow it stands on. Pure: the worker's
 * layers draw with these.
 */

/** How likely each cell belongs to the subject, 0–1, on a size × size grid over the image. */
export type SubjectGrid = { size: number; data: ArrayLike<number> };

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

/**
 * The box (0–1 of the image) around what is clearly subject, or null when
 * the grid finds none. A few stray cells at a side don't stretch it.
 */
export function subjectBox({ size, data }: SubjectGrid): Rect | null {
  const columns = new Uint32Array(size);
  const rows = new Uint32Array(size);
  let total = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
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
  return {
    x: left / size,
    y: top / size,
    width: (right + 1 - left) / size,
    height: (bottom + 1 - top) / size,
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

/** A subject the model saw at more than this share of its input (its longer side) needs no closer look. */
const SEEN_LARGE = 0.6;

/** Room round the subject in a closer look, a share of its box each side. */
const ROOM = 0.12;

/**
 * Where to show the model the photo again, closer (0–1 of the image): the
 * subject's box with room round it, inside the image; or null when the
 * model already saw the subject large. A model sees the whole photo squeezed
 * to its small input, so a small subject's edge was seen in few cells.
 */
export function lookAgainAt(box: Rect): Rect | null {
  if (Math.max(box.width, box.height) > SEEN_LARGE) return null;
  const padX = box.width * ROOM + 0.02;
  const padY = box.height * ROOM + 0.02;
  const x = Math.max(0, box.x - padX);
  const y = Math.max(0, box.y - padY);
  return {
    x,
    y,
    width: Math.min(1, box.x + box.width + padX) - x,
    height: Math.min(1, box.y + box.height + padY) - y,
  };
}

/** The grid's likelihood at (u, v), 0–1 of the image, between its cells. */
function sampleGrid({ size, data }: SubjectGrid, u: number, v: number) {
  const x = Math.min(size - 1, Math.max(0, u * size - 0.5));
  const y = Math.min(size - 1, Math.max(0, v * size - 0.5));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const top = data[y0 * size + x0] * (1 - fx) + data[y0 * size + x1] * fx;
  const bottom = data[y1 * size + x0] * (1 - fx) + data[y1 * size + x1] * fx;
  return top * (1 - fy) + bottom * fy;
}

/** How far into a closer look its crop fades in from a side inside the image, a share of the crop. */
const FADE = 0.06;

/** The finest grid a closer look is put on. */
const MOST_CELLS = 2048;

/**
 * One grid from the model's two looks: the `close` look (over `crop`, 0–1
 * of the image) inside its crop, fading in from its sides that lie inside
 * the image, and the `first` look everywhere else; fine enough that the
 * close look keeps its detail.
 */
export function closerLook(
  first: SubjectGrid,
  close: SubjectGrid,
  crop: Rect,
): SubjectGrid {
  const size = Math.min(
    MOST_CELLS,
    Math.max(
      first.size,
      Math.ceil(close.size / Math.max(crop.width, crop.height)),
    ),
  );
  const data = new Float32Array(size * size);
  const open = {
    left: crop.x > 0,
    top: crop.y > 0,
    right: crop.x + crop.width < 1,
    bottom: crop.y + crop.height < 1,
  };
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    const cv = (v - crop.y) / crop.height;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const cu = (u - crop.x) / crop.width;
      const base = sampleGrid(first, u, v);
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
  return { size, data };
}
