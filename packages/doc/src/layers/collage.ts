import { collagePlan, LAYOUTS, MAX_CANVAS, type Size } from '@photo/engine';

import type { ExportStep } from '../files/export-settings';
import {
  type PrintPhoto,
  type PrintSlot,
  placementOf,
  wholeBox,
} from '../files/print';

/*
 * Photos laid out in one picture: a grid, a strip, one big beside small
 * ones, all joined at their own shapes, or all of them in rows that end
 * together. Pure, as Print's pages: the pictures come out as the engine's
 * layers on blank ones, which the editor draws and writes.
 */

/** The layouts: the engine's, and `all`, every photo at its own shape in rows. */
export const COLLAGE_LAYOUTS = ['all', ...Object.keys(LAYOUTS)] as const;

/** A cell's shape, or in `all` the whole picture's; `photo`: the first photo's. */
export const COLLAGE_SHAPES = [
  'photo',
  '1:1',
  '4:5',
  '3:4',
  '4:3',
  '3:2',
  '16:9',
] as const;

export type CollageSettings = {
  /** One of `COLLAGE_LAYOUTS`. */
  layout: string;
  shape: (typeof COLLAGE_SHAPES)[number];
  /** `cover`: a photo fills its cell, cut to it. */
  fit: 'cover' | 'contain';
  /** The picture's width, in pixels. */
  width: number;
  /** Between the photos, round them (% of the width), and their corners (% of a photo's shorter side). */
  gap: number;
  margin: number;
  radius: number;
  background: string;
  format: 'jpeg' | 'png';
  /** 1–100. */
  quality: number;
};

export const DEFAULT_COLLAGE: CollageSettings = {
  layout: 'all',
  shape: '1:1',
  fit: 'cover',
  width: 2400,
  gap: 1.5,
  margin: 3,
  radius: 0,
  background: '#ffffff',
  format: 'jpeg',
  quality: 90,
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

/** Settings as given made whole on top of `base`. */
export function normalizeCollage(
  value: unknown,
  base: CollageSettings = DEFAULT_COLLAGE,
): CollageSettings {
  const given = isObject(value) ? value : {};
  return {
    layout: oneOf(COLLAGE_LAYOUTS, given.layout, base.layout),
    shape: oneOf(COLLAGE_SHAPES, given.shape, base.shape),
    fit: oneOf(['cover', 'contain'] as const, given.fit, base.fit),
    width: Math.round(num(given.width, base.width, 200, MAX_CANVAS)),
    gap: num(given.gap, base.gap, 0, 10),
    margin: num(given.margin, base.margin, 0, 15),
    radius: num(given.radius, base.radius, 0, 50),
    background:
      typeof given.background === 'string' &&
      /^#[0-9a-f]{6}$/i.test(given.background)
        ? given.background.toLowerCase()
        : base.background,
    format: oneOf(['jpeg', 'png'] as const, given.format, base.format),
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
  };
}

/** One picture: its pixels, what is on it as layers, and where each photo went. */
export type CollagePage = Size & {
  background: string;
  steps: ExportStep[];
  slots: PrintSlot[];
};

type Box = { x: number; y: number; width: number; height: number };
type Placed = Size & { boxes: (Box & { photo: number })[] };

/** How many photos a layout takes; null: as many as there are. */
export const collageRoom = (layout: string): number | null =>
  LAYOUTS[layout]?.cells.length || null;

/**
 * Photos shaped `shapes` in `count` rows, in order, each row about as long
 * as the others: which photo each row ends before.
 */
function rowsOf(shapes: readonly number[], most: number): number[][] {
  const n = shapes.length;
  const upTo = [0];
  for (const shape of shapes) upTo.push(upTo[upTo.length - 1] + shape);
  /** The longest row's length with the first `j` photos in `rows` rows, and where the last of them starts. */
  let least = upTo.map((sum) => sum);
  const starts: number[][] = [upTo.map(() => 0)];
  const all: number[][] = [];
  const ends = (rows: number) => {
    const out = [n];
    for (let r = rows - 1, j = n; r > 0; r--) {
      j = starts[r][j];
      out.unshift(j);
    }
    return out;
  };
  all.push(ends(1));
  for (let rows = 2; rows <= Math.min(n, most); rows++) {
    const next = new Array<number>(n + 1).fill(Number.POSITIVE_INFINITY);
    const from = new Array<number>(n + 1).fill(0);
    for (let j = rows; j <= n; j++) {
      for (let i = rows - 1; i < j; i++) {
        const longest = Math.max(least[i], upTo[j] - upTo[i]);
        if (longest < next[j]) {
          next[j] = longest;
          from[j] = i;
        }
      }
    }
    least = next;
    starts.push(from);
    all.push(ends(rows));
  }
  return all;
}

/** Every photo at its own shape, in rows as wide as the picture, as many rows as bring it nearest `aspect`. */
function allRows(
  sizes: readonly Size[],
  { width, gap, margin }: { width: number; gap: number; margin: number },
  aspect: number,
): Placed {
  const inner = width - 2 * margin;
  const shapes = sizes.map((size) => size.width / Math.max(1, size.height));
  let best: Placed | null = null;
  let off = Number.POSITIVE_INFINITY;
  for (const ends of rowsOf(shapes, sizes.length)) {
    const boxes: Placed['boxes'] = [];
    let y = margin;
    let from = 0;
    let fits = true;
    for (const end of ends) {
      let sum = 0;
      for (let k = from; k < end; k++) sum += shapes[k];
      const height = (inner - gap * (end - from - 1)) / sum;
      if (height < 1) fits = false;
      let x = margin;
      for (let k = from; k < end; k++) {
        boxes.push({ x, y, width: shapes[k] * height, height, photo: k });
        x += shapes[k] * height + gap;
      }
      y += height + gap;
      from = end;
    }
    const height = y - gap + margin;
    const away = Math.abs(Math.log(width / height / aspect));
    if (fits && away < off) {
      off = away;
      best = { width, height, boxes };
    }
  }
  if (!best) throw new Error('The gaps leave no room for photos.');
  return best;
}

const aspectOf = (shape: CollageSettings['shape'], first: Size): number => {
  if (shape === 'photo') return first.width / Math.max(1, first.height);
  const [w, h] = shape.split(':').map(Number);
  return w / h;
};

/** Where the photos go in a picture `width` wide. */
function placed(
  settings: CollageSettings,
  sizes: readonly Size[],
  width: number,
): Placed {
  const { layout, shape, fit, gap, margin } = settings;
  if (layout === 'all') {
    return allRows(
      sizes,
      { width, gap: (width * gap) / 100, margin: (width * margin) / 100 },
      aspectOf(shape, sizes[0]),
    );
  }
  const plan = collagePlan(
    [...sizes],
    {
      layout,
      photos: [],
      cell: shape,
      fit,
      width,
      gap,
      padding: margin,
      radius: 0,
      background: settings.background,
    },
    1,
  );
  return {
    width: plan.width,
    height: plan.height,
    boxes: plan.cells.flatMap(({ box: { x, y, w, h }, image }) =>
      image === null ? [] : [{ x, y, width: w, height: h, photo: image }],
    ),
  };
}

/**
 * The pictures of `photos`, in order: as many as the layout needs to take
 * them all. `most`: the longest side one may be (a canvas's, a screen's):
 * past it, it is smaller.
 */
export function collagePages(
  settings: CollageSettings,
  photos: readonly PrintPhoto[],
  most: number = MAX_CANVAS,
): CollagePage[] {
  if (!photos.length) return [];
  const room = collageRoom(settings.layout) ?? photos.length;
  const pages: CollagePage[] = [];
  for (let from = 0; from < photos.length; from += room) {
    const here = photos.slice(from, from + room);
    const sizes = here.map(({ size }) => size);
    const asked = placed(settings, sizes, settings.width);
    const scale = Math.min(1, most / Math.max(asked.width, asked.height));
    const made =
      scale < 1 ? placed(settings, sizes, settings.width * scale) : asked;
    const page = {
      width: Math.max(1, Math.round(made.width)),
      height: Math.max(1, Math.round(made.height)),
    };
    const slots = made.boxes.map(({ photo, ...box }) => ({
      ...wholeBox(box),
      photo: from + photo,
    }));
    // A cell its photo doesn't fill is cut to it only where it does.
    const fit =
      settings.layout === 'all' || LAYOUTS[settings.layout]?.join
        ? 'stretch'
        : settings.fit;
    pages.push({
      ...page,
      background: settings.background,
      slots,
      steps: slots.map(({ photo, ...box }) => ({
        toolId: 'layer:image',
        values: {
          photos: [photos[photo].id],
          placement: placementOf(box, page),
          fit,
          radius: settings.radius,
        },
      })),
    });
  }
  return pages;
}
