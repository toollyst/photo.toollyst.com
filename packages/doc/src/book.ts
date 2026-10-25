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
  type TypeStyle,
  textOf,
  typeStyleOf,
  words,
} from './print';

/*
 * Lightroom's Book module as settings: a book of a size (Blurb's, or its
 * own), a cover with a title over its first photo, and pages laid out by
 * page layouts in turn (Auto Layout: one photo filling the page, one in
 * its margins, two, three, four, six, or one across two facing pages),
 * each photo with its caption, words on the pages they are given for, a
 * photo faded behind every page (Background Graphic), and page numbers. Pure: each page is a Print page (`printPages` with that
 * layout's cells), so it comes out as the engine's layers the editor
 * draws and saves as one PDF or a JPEG a page.
 */

/** A page layout: its cells in 0–1 of the room inside the margins. */
export type BookLayout = {
  name: string;
  cells: { x: number; y: number; width: number; height: number }[];
  /** Out to the paper's edges, no margins (a full bleed). */
  bleed?: boolean;
  /** One photo across two facing pages, half on each (a spread). */
  spread?: boolean;
};

const third = 1 / 3;

/** The page layouts, by name. */
export const BOOK_LAYOUTS: readonly BookLayout[] = [
  { name: 'full', cells: [{ x: 0, y: 0, width: 1, height: 1 }], bleed: true },
  {
    name: 'spread',
    cells: [{ x: 0, y: 0, width: 1, height: 1 }],
    bleed: true,
    spread: true,
  },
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

/** Words on a page (Lightroom's page text). */
export type BookText = TypeStyle & {
  /** After the cover from 1; 0 is the cover, when there is one. */
  page: number;
  /** Words, or a template as captions have. */
  text: string;
  position: 'top' | 'middle' | 'bottom';
  align: 'left' | 'center' | 'right';
  /** In points. */
  size: number;
  color: string;
};

/** A cover's title (more words go on it as page text, page 0). */
export type BookCover = TypeStyle & {
  /** Words, or a template. */
  title: string;
  color: string;
  /** In points; left out, a tenth of the page's height. */
  size?: number;
  /** The top of its line, a share of the page's height (0–1). */
  at: number;
  align: 'left' | 'center' | 'right';
};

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
  cover: BookCover | null;
  /** Under each photo. */
  caption: PrintText | null;
  pageNumbers: boolean;
  texts: BookText[];
  /** An open photo behind every page but the cover, faded (Background Graphic), opacity 0–100. */
  backdrop: { photo: string; opacity: number } | null;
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
  texts: [],
  backdrop: null,
  format: 'pdf',
  quality: 90,
};

/** Where a cover's title sits by default: the top of its line, of the page's height. */
const COVER_AT = 0.62;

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
          ? coverOf(cover, base.cover)
          : base.cover,
    caption:
      given.caption === undefined
        ? base.caption
        : textOf(given.caption, base.caption),
    pageNumbers:
      typeof given.pageNumbers === 'boolean'
        ? given.pageNumbers
        : base.pageNumbers,
    texts: Array.isArray(given.texts)
      ? given.texts
          .filter(
            (text): text is Record<string, unknown> =>
              isObject(text) &&
              typeof text.text === 'string' &&
              Number.isInteger(text.page),
          )
          .map((text) => ({
            ...typeStyleOf(text),
            page: Math.round(num(text.page, 1, 0, Number.MAX_SAFE_INTEGER)),
            text: (text.text as string).slice(0, 2000),
            position: (['top', 'middle', 'bottom'] as const).includes(
              text.position as BookText['position'],
            )
              ? (text.position as BookText['position'])
              : 'bottom',
            align: (['left', 'center', 'right'] as const).includes(
              text.align as BookText['align'],
            )
              ? (text.align as BookText['align'])
              : 'center',
            size: num(text.size, 14, 4, 144),
            color: color(text.color, '#222222'),
          }))
      : base.texts,
    backdrop:
      given.backdrop === null
        ? null
        : isObject(given.backdrop) && typeof given.backdrop.photo === 'string'
          ? {
              photo: given.backdrop.photo,
              opacity: num(
                given.backdrop.opacity,
                base.backdrop?.opacity ?? 20,
                0,
                100,
              ),
            }
          : base.backdrop,
    format:
      given.format === 'jpeg' || given.format === 'pdf'
        ? given.format
        : base.format,
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
  };
}

const ALIGNS = ['left', 'center', 'right'] as const;

/** A cover as given on top of `base`. */
function coverOf(
  value: Record<string, unknown>,
  base: BookCover | null,
): BookCover {
  const size =
    typeof value.size === 'number' && Number.isFinite(value.size)
      ? Math.min(400, Math.max(4, value.size))
      : base?.size;
  return {
    ...typeStyleOf(value, base ?? {}),
    title:
      typeof value.title === 'string'
        ? value.title.slice(0, 200)
        : (base?.title ?? ''),
    color: color(value.color, base?.color ?? '#ffffff'),
    ...(size !== undefined ? { size } : {}),
    at: num(value.at, base?.at ?? COVER_AT, 0, 1),
    align: ALIGNS.includes(value.align as BookCover['align'])
      ? (value.align as BookCover['align'])
      : (base?.align ?? 'center'),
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
      // Inside the margins, unless it is in the middle.
      const inside = settings.margin * unitInches(base.page.unit) * size.ppi;
      const across = settings.cover.align === 'center' ? 0 : inside;
      const steps: ExportStep[] = title.trim()
        ? [
            words(
              title,
              {
                x: across,
                y: size.height * settings.cover.at,
                width: Math.max(1, size.width - 2 * across),
                height: band,
              },
              size,
              {
                ...settings.cover,
                // A tenth of the page's height, in points.
                size:
                  settings.cover.size ?? ((size.height / 10) * 72) / size.ppi,
              },
              settings.cover.align,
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
  // As many pages as the photos take: a book here is a file, not a printer's
  // product with its page limit (Blurb's 240 or 440 in Lightroom).
  while (next < photos.length) {
    const layout = layouts[turn % layouts.length] ?? BOOK_LAYOUTS[1];
    turn += 1;
    if (layout.spread) {
      // The photo twice as wide as a page: its left half, then its right.
      const settings = layoutSettings(base, layout);
      const across = settings.page.width;
      const down = settings.page.height;
      for (const x of [0, -across]) {
        const [page] = printPages(
          {
            ...settings,
            cells: [{ x, y: 0, width: 2 * across, height: down }],
          },
          [photos[next]],
        );
        if (page) {
          pages.push({
            ...page,
            slots: page.slots.map((slot) => ({ ...slot, photo: next })),
          });
        }
      }
      next += 1;
      continue;
    }
    const these = photos.slice(next, next + layout.cells.length);
    const [page] = printPages(layoutSettings(base, layout), these);
    if (!page) break;
    pages.push({
      ...page,
      slots: page.slots.map((slot) => ({ ...slot, photo: slot.photo + next })),
    });
    next += these.length;
  }
  const first = settings.cover ? 1 : 0;
  // What goes on the pages: the faded photo behind (not on the cover), words.
  const inside = settings.margin * unitInches(base.page.unit) * size.ppi;
  // The cover's own words are page text too (page 0).
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    const behind: ExportStep[] =
      settings.backdrop && p >= first
        ? [
            {
              toolId: 'layer:image',
              values: {
                photos: [settings.backdrop.photo],
                placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
                fit: 'cover',
                opacity: settings.backdrop.opacity,
              },
            },
          ]
        : [];
    const said = settings.texts
      .filter((text) => text.page === p - first + 1 && text.text.trim())
      .map((text) => {
        const slot = page.slots[0];
        const facts = slot ? photos[slot.photo]?.facts : undefined;
        const filled = facts
          ? filledTemplate(text.text, facts, p - first + 1)
          : text.text;
        // As tall as its lines (the text layer sets them from the top).
        const band =
          (text.size / 72) * size.ppi * 1.5 * filled.split('\n').length || 1;
        const y =
          text.position === 'top'
            ? inside
            : text.position === 'middle'
              ? (size.height - band) / 2
              : size.height - inside - band;
        return words(
          filled,
          {
            x: inside,
            y,
            width: Math.max(1, size.width - 2 * inside),
            height: band,
          },
          size,
          text,
          text.align,
        );
      });
    const at = page.steps.length - 1;
    pages[p] = {
      ...page,
      steps: [
        ...behind,
        ...page.steps.slice(0, at),
        ...said,
        ...page.steps.slice(at),
      ],
    };
  }
  if (settings.pageNumbers) {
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
