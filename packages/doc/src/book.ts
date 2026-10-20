import { type ExportStep, filledTemplate } from './export-settings';
import {
  normalizePrintSettings,
  type PrintPage,
  type PrintPhoto,
  type PrintSettings,
  type PrintText,
  type PrintUnit,
  printPageSize,
  printPages,
  textOf,
  words,
} from './print';

/*
 * Lightroom's Book module as settings: a book of a size (Blurb's, or its
 * own), a cover with a title over its first photo, and pages laid out by
 * page layouts in turn (Auto Layout: one photo filling the page, one in
 * its margins, two, three, four, six), each photo with its caption, and
 * page numbers. Pure: each page is a Print page (`printPages` with that
 * layout's cells), so it comes out as the engine's layers the editor
 * draws and saves as one PDF or a JPEG a page.
 */

/** A page layout: its cells in 0–1 of the room inside the margins. */
export type BookLayout = {
  name: string;
  cells: { x: number; y: number; width: number; height: number }[];
  /** Out to the paper's edges, no margins (a full bleed). */
  bleed?: boolean;
};

const third = 1 / 3;

/** The page layouts, by name. */
export const BOOK_LAYOUTS: readonly BookLayout[] = [
  { name: 'full', cells: [{ x: 0, y: 0, width: 1, height: 1 }], bleed: true },
  { name: 'one', cells: [{ x: 0, y: 0, width: 1, height: 1 }] },
  {
    name: 'two-across',
    cells: [
      { x: 0, y: 0, width: 0.49, height: 1 },
      { x: 0.51, y: 0, width: 0.49, height: 1 },
    ],
  },
  {
    name: 'two-down',
    cells: [
      { x: 0, y: 0, width: 1, height: 0.49 },
      { x: 0, y: 0.51, width: 1, height: 0.49 },
    ],
  },
  {
    name: 'three',
    cells: [
      { x: 0, y: 0, width: 0.64, height: 1 },
      { x: 0.66, y: 0, width: 0.34, height: 0.49 },
      { x: 0.66, y: 0.51, width: 0.34, height: 0.49 },
    ],
  },
  {
    name: 'four',
    cells: [
      { x: 0, y: 0, width: 0.49, height: 0.49 },
      { x: 0.51, y: 0, width: 0.49, height: 0.49 },
      { x: 0, y: 0.51, width: 0.49, height: 0.49 },
      { x: 0.51, y: 0.51, width: 0.49, height: 0.49 },
    ],
  },
  {
    name: 'six',
    cells: Array.from({ length: 6 }, (_, i) => ({
      x: (i % 2) * 0.51,
      y: Math.floor(i / 2) * (third + 0.01),
      width: 0.49,
      height: third - 0.01,
    })),
  },
];

/** Blurb's book sizes, in inches. */
export const BOOK_SIZES = {
  'small-square': { width: 7, height: 7 },
  'standard-portrait': { width: 8, height: 10 },
  'standard-landscape': { width: 10, height: 8 },
  'large-landscape': { width: 13, height: 11 },
  'large-square': { width: 12, height: 12 },
} as const;

export type BookSize = keyof typeof BOOK_SIZES;

export type BookSettings = {
  /** A size of Blurb's, or the page of its own. */
  size: BookSize | { width: number; height: number; unit: PrintUnit };
  ppi: number;
  /** All round, in the page's unit (inches for a size of Blurb's). */
  margin: number;
  background: string;
  /** `fill`: a photo covers its cell. */
  fit: 'fit' | 'fill';
  /** The layouts the pages take in turn, by name. */
  layouts: string[];
  /** The first page: the first photo out to the edges and the title over it. */
  cover: { title: string; color: string } | null;
  /** Under each photo. */
  caption: PrintText | null;
  pageNumbers: boolean;
  format: 'pdf' | 'jpeg';
  quality: number;
};

export const DEFAULT_BOOK: BookSettings = {
  size: 'standard-landscape',
  ppi: 300,
  margin: 0.5,
  background: '#ffffff',
  fit: 'fit',
  layouts: ['one', 'two-across'],
  cover: null,
  caption: null,
  pageNumbers: true,
  format: 'pdf',
  quality: 90,
};

export const MAX_BOOK_PAGES = 240;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const color = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;

const LAYOUT_NAMES = BOOK_LAYOUTS.map((layout) => layout.name);

/**
 * Settings as given (an agent's partial ones) made whole on top of
 * `base`: unknown values fall back, numbers are kept in range.
 */
export function normalizeBookSettings(
  value: unknown,
  base: BookSettings = DEFAULT_BOOK,
): BookSettings {
  const given = isObject(value) ? value : {};
  const size =
    typeof given.size === 'string' && given.size in BOOK_SIZES
      ? (given.size as BookSize)
      : isObject(given.size)
        ? {
            width: num(given.size.width, 8, 0.5, 100),
            height: num(given.size.height, 10, 0.5, 100),
            unit: (['in', 'cm', 'mm'] as const).includes(
              given.size.unit as PrintUnit,
            )
              ? (given.size.unit as PrintUnit)
              : 'in',
          }
        : base.size;
  const layouts = Array.isArray(given.layouts)
    ? given.layouts.filter(
        (name): name is string =>
          typeof name === 'string' && LAYOUT_NAMES.includes(name),
      )
    : base.layouts;
  const cover = given.cover;
  return {
    size,
    ppi: Math.round(num(given.ppi, base.ppi, 36, 1200)),
    margin: num(given.margin, base.margin, 0, 10),
    background: color(given.background, base.background),
    fit: given.fit === 'fill' || given.fit === 'fit' ? given.fit : base.fit,
    layouts: layouts.length ? layouts.slice(0, 50) : ['one'],
    cover:
      cover === null
        ? null
        : isObject(cover)
          ? {
              title:
                typeof cover.title === 'string'
                  ? cover.title.slice(0, 200)
                  : (base.cover?.title ?? ''),
              color: color(cover.color, base.cover?.color ?? '#ffffff'),
            }
          : base.cover,
    caption:
      given.caption === undefined
        ? base.caption
        : textOf(given.caption, base.caption),
    pageNumbers:
      typeof given.pageNumbers === 'boolean'
        ? given.pageNumbers
        : base.pageNumbers,
    format:
      given.format === 'jpeg' || given.format === 'pdf'
        ? given.format
        : base.format,
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
  };
}

/** The page as Print has it. */
function pageOf(settings: BookSettings): PrintSettings['page'] {
  return typeof settings.size === 'string'
    ? { ...BOOK_SIZES[settings.size], unit: 'in' }
    : settings.size;
}

/** Print's settings a book's pages share, before a layout's cells. */
function printBase(settings: BookSettings): PrintSettings {
  const all = settings.margin;
  return normalizePrintSettings({
    page: pageOf(settings),
    ppi: settings.ppi,
    margins: { top: all, right: all, bottom: all, left: all },
    layout: 'cells',
    background: settings.background,
    fit: settings.fit,
    caption: settings.caption,
    format: 'jpeg',
    quality: settings.quality,
  });
}

/** A layout's cells in the page's unit, inside its margins (or out to the edges). */
function layoutSettings(
  base: PrintSettings,
  layout: BookLayout,
): PrintSettings {
  const margins = layout.bleed
    ? { top: 0, right: 0, bottom: 0, left: 0 }
    : base.margins;
  const across = base.page.width - margins.left - margins.right;
  const down = base.page.height - margins.top - margins.bottom;
  return {
    ...base,
    margins,
    cells: layout.cells.map((cell) => ({
      x: cell.x * across,
      y: cell.y * down,
      width: cell.width * across,
      height: cell.height * down,
    })),
    ...(layout.bleed ? { fit: 'fill' as const, caption: null } : {}),
  };
}

/**
 * The pages of a book of `photos`, in order: the cover (the first photo
 * out to the edges, the title over it), then pages taking the layouts in
 * turn, each as many photos as it has cells, numbered from the first
 * after the cover. Empty when there are no photos.
 */
export function bookPages(
  settings: BookSettings,
  photos: readonly PrintPhoto[],
): PrintPage[] {
  if (!photos.length) return [];
  const base = printBase(settings);
  const size = printPageSize(base);
  const pages: PrintPage[] = [];
  let next = 0;
  if (settings.cover) {
    const full = BOOK_LAYOUTS[0];
    const [cover] = printPages(layoutSettings(base, full), [photos[0]]);
    if (cover) {
      const title = filledTemplate(settings.cover.title, photos[0].facts, 1);
      const band = size.height * 0.2;
      const steps: ExportStep[] = title.trim()
        ? [
            words(
              title,
              {
                x: 0,
                y: size.height * 0.62,
                width: size.width,
                height: band,
              },
              size,
              // A tenth of the page's height, in points.
              {
                size: ((size.height / 10) * 72) / size.ppi,
                color: settings.cover.color,
              },
              'center',
            ),
          ]
        : [];
      // The words before the page is encoded.
      const at = cover.steps.length - 1;
      pages.push({
        ...cover,
        steps: [
          ...cover.steps.slice(0, at),
          ...steps,
          ...cover.steps.slice(at),
        ],
        slots: cover.slots,
      });
      next = 1;
    }
  }
  const layouts = settings.layouts
    .map((name) => BOOK_LAYOUTS.find((layout) => layout.name === name))
    .filter((layout): layout is BookLayout => !!layout);
  let turn = 0;
  while (next < photos.length && pages.length < MAX_BOOK_PAGES) {
    const layout = layouts[turn % layouts.length] ?? BOOK_LAYOUTS[1];
    turn += 1;
    const these = photos.slice(next, next + layout.cells.length);
    const [page] = printPages(layoutSettings(base, layout), these);
    if (!page) break;
    pages.push({
      ...page,
      slots: page.slots.map((slot) => ({ ...slot, photo: slot.photo + next })),
    });
    next += these.length;
  }
  if (settings.pageNumbers) {
    const first = settings.cover ? 1 : 0;
    // In the bottom margin, or the bottom of the page when it has none.
    const margin = settings.margin * unitInches(base.page.unit) * size.ppi;
    const points = 8;
    const height = (points / 72) * size.ppi * 1.5;
    const y = size.height - Math.max(margin, height) / 2 - height / 2;
    for (let p = first; p < pages.length; p++) {
      const page = pages[p];
      const number = words(
        String(p - first + 1),
        { x: 0, y, width: size.width, height },
        size,
        { size: points, color: '#666666' },
        'center',
      );
      const at = page.steps.length - 1;
      pages[p] = {
        ...page,
        steps: [...page.steps.slice(0, at), number, ...page.steps.slice(at)],
      };
    }
  }
  return pages;
}

const unitInches = (unit: PrintUnit) =>
  unit === 'in' ? 1 : unit === 'cm' ? 1 / 2.54 : 1 / 25.4;
