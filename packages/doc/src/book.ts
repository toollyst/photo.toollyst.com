import { type ExportStep, filledTemplate } from './export-settings';
import {
  LEAST_TYPE_SIZE,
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
  /** More of it where the pages are bound, on the left of one page and the right of the next. */
  binding: number;
  /**
   * Paper past the page's edges all round, cut off once it is printed, so
   * a photo out to the edge has none left white: the file's pages are that
   * much larger, and say where they are cut.
   */
  bleed: number;
  /** How near the cut words may be: past it they may be cut off too. */
  safe: number;
  background: string;
  /** `fill`: a photo covers its cell. */
  fit: 'fit' | 'fill';
  /** The layouts the pages take in turn, by name. */
  layouts: string[];
  /** The layout of one opening, by its place after the cover (from 0), in place of its turn's. */
  chosen: Record<string, string>;
  /** The first page: the first photo out to the edges and the title over it. */
  cover: BookCover | null;
  /** Under each photo. */
  caption: PrintText | null;
  pageNumbers: boolean;
  texts: BookText[];
  /** An open photo behind every page but the cover, faded (Background Graphic), opacity 0–100. */
  backdrop: { photo: string; opacity: number } | null;
  format: 'pdf' | 'jpeg';
  /** Of a PDF: the cover in a file of its own, as a printer that binds the book asks. */
  coverApart: boolean;
  quality: number;
};

export const DEFAULT_BOOK: BookSettings = {
  size: 'standard-landscape',
  ppi: 300,
  margin: 0.5,
  binding: 0,
  bleed: 0,
  safe: 0.25,
  background: '#ffffff',
  fit: 'fit',
  layouts: ['one', 'two-across'],
  chosen: {},
  cover: null,
  caption: null,
  pageNumbers: true,
  texts: [],
  backdrop: null,
  format: 'pdf',
  coverApart: false,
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

/** A page of its own: half an inch to 100 inches a side, in any unit. */
function ownSize(given: Record<string, unknown>) {
  const unit = (['in', 'cm', 'mm'] as const).includes(given.unit as PrintUnit)
    ? (given.unit as PrintUnit)
    : 'in';
  const inch = 1 / unitInches(unit);
  const side = (value: unknown, inches: number) =>
    num(value, inches * inch, 0.5 * inch, 100 * inch);
  return { width: side(given.width, 8), height: side(given.height, 10), unit };
}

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
        ? ownSize(given.size)
        : base.size;
  const layouts = Array.isArray(given.layouts)
    ? given.layouts.filter(
        (name): name is string =>
          typeof name === 'string' && LAYOUT_NAMES.includes(name),
      )
    : base.layouts;
  const cover = given.cover;
  // Lengths kept from before are the same in another unit.
  const unit = unitInches(unitOf(size));
  const from = unitInches(unitOf(base.size)) / unit;
  const length = (value: unknown, before: number) =>
    num(value, Math.round(before * from * 1000) / 1000, 0, 10 / unit);
  return {
    size,
    ppi: Math.round(num(given.ppi, base.ppi, 36, 1200)),
    margin: length(given.margin, base.margin),
    binding: length(given.binding, base.binding),
    bleed: length(given.bleed, base.bleed),
    safe: length(given.safe, base.safe),
    background: color(given.background, base.background),
    fit: given.fit === 'fill' || given.fit === 'fit' ? given.fit : base.fit,
    layouts: layouts.length ? layouts : ['one'],
    chosen: isObject(given.chosen)
      ? Object.fromEntries(
          Object.entries(given.chosen).filter(
            (each): each is [string, string] =>
              /^\d+$/.test(each[0]) && LAYOUT_NAMES.includes(each[1] as string),
          ),
        )
      : base.chosen,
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
            text: text.text as string,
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
            size: num(text.size, 14, LEAST_TYPE_SIZE, Number.POSITIVE_INFINITY),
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
    coverApart:
      typeof given.coverApart === 'boolean'
        ? given.coverApart
        : base.coverApart,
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
      ? Math.max(LEAST_TYPE_SIZE, value.size)
      : base?.size;
  return {
    ...typeStyleOf(value, base ?? {}),
    title: typeof value.title === 'string' ? value.title : (base?.title ?? ''),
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

const unitOf = (size: BookSettings['size']): PrintUnit =>
  typeof size === 'string' ? 'in' : size.unit;

/** Print's settings a book's pages share, before a layout's cells: the paper with its bleed. */
function printBase(settings: BookSettings): PrintSettings {
  const { bleed } = settings;
  const { width, height, unit } = pageOf(settings);
  const all = settings.margin + bleed;
  return normalizePrintSettings({
    page: { width: width + 2 * bleed, height: height + 2 * bleed, unit },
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

/** A page of a book: Print's, and which opening it is of. */
export type BookPage = PrintPage & {
  /** Its opening's place after the cover, as `chosen` has it; null: the cover. */
  opening: number | null;
};

/** `page` with these on it, before it is sharpened and written. */
const withSteps = (
  page: BookPage,
  { behind = [], over = [] }: { behind?: ExportStep[]; over?: ExportStep[] },
): BookPage => {
  const at = page.steps.findIndex(
    ({ toolId }) => toolId === 'layer:sharpen' || toolId === 'layer:encode',
  );
  return {
    ...page,
    steps: [
      ...behind,
      ...page.steps.slice(0, at),
      ...over,
      ...page.steps.slice(at),
    ],
  };
};

/**
 * The pages of a book of `photos`, in order: the cover (the first photo
 * out to the edges, the title over it), then pages taking the layouts in
 * turn (or the one chosen for them), each as many photos as it has cells,
 * numbered from the first after the cover. Empty when there are no photos.
 */
export function bookPages(
  settings: BookSettings,
  photos: readonly PrintPhoto[],
): BookPage[] {
  if (!photos.length) return [];
  const base = printBase(settings);
  const size = printPageSize(base);
  const px = (value: number) => value * unitInches(base.page.unit) * size.ppi;
  const points = (value: number) => value * unitInches(base.page.unit) * 72;
  const { bleed } = settings;
  const trim = bleed
    ? {
        trim: {
          x: points(bleed),
          y: points(bleed),
          width: points(base.page.width - 2 * bleed),
          height: points(base.page.height - 2 * bleed),
        },
      }
    : {};
  const pages: BookPage[] = [];
  /** A page of a layout: the side it is bound at has more margin. Page 1 is a right-hand one, bound at its left. */
  const add = (
    layout: PrintSettings | null,
    these: readonly PrintPhoto[],
    opening: number | null,
    first: number,
  ) => {
    if (!layout) return false;
    const [page] = printPages(layout, these);
    if (!page) return false;
    pages.push({
      ...page,
      ...trim,
      slots: page.slots.map((slot) => ({ ...slot, photo: slot.photo + first })),
      opening,
    });
    return true;
  };
  const before = settings.cover ? 1 : 0;
  const bound = (): PrintSettings => {
    const isRight = (pages.length - before) % 2 === 0;
    const { margins } = base;
    return {
      ...base,
      margins: {
        ...margins,
        [isRight ? 'left' : 'right']: margins.left + settings.binding,
      },
    };
  };
  let next = 0;
  if (settings.cover) {
    if (add(layoutSettings(base, BOOK_LAYOUTS[0]), [photos[0]], null, 0)) {
      const title = filledTemplate(settings.cover.title, photos[0].facts, 1);
      const band = size.height * 0.2;
      // Inside the margins, unless it is in the middle.
      const across =
        settings.cover.align === 'center'
          ? 0
          : px(settings.margin + settings.bleed);
      if (title.trim()) {
        pages[0] = withSteps(pages[0], {
          over: [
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
          ],
        });
      }
      next = 1;
    }
  }
  const named = (name: string | undefined) =>
    BOOK_LAYOUTS.find((layout) => layout.name === name);
  /** The layout whose turn it is, or for the last few photos one with no cells left over. */
  const inTurn = (opening: number, left: number) => {
    const layout =
      named(settings.layouts[opening % settings.layouts.length]) ??
      BOOK_LAYOUTS[2];
    if (left >= layout.cells.length) return layout;
    return (
      BOOK_LAYOUTS.find(
        ({ cells, bleed }) => !bleed && cells.length === left,
      ) ?? layout
    );
  };
  let opening = 0;
  // As many pages as the photos take: a book here is a file, not a printer's
  // product with its page limit (Blurb's 240 or 440 in Lightroom).
  while (next < photos.length) {
    const layout =
      named(settings.chosen[opening]) ?? inTurn(opening, photos.length - next);
    if (layout.spread) {
      // The photo across both pages and the bleed round them: each page has
      // its half, and at the fold the start of the other's.
      const spread = layoutSettings(base, layout);
      const page = spread.page.width - 2 * bleed;
      for (const x of [0, -page]) {
        add(
          {
            ...spread,
            cells: [
              {
                x,
                y: 0,
                width: 2 * page + 2 * bleed,
                height: spread.page.height,
              },
            ],
          },
          [photos[next]],
          opening,
          next,
        );
      }
      next += 1;
    } else {
      const these = photos.slice(next, next + layout.cells.length);
      if (!add(layoutSettings(bound(), layout), these, opening, next)) break;
      next += these.length;
    }
    opening += 1;
  }
  // What goes on the pages: the faded photo behind (not on the cover), words.
  const inside = px(settings.margin + bleed);
  // The cover's own words are page text too (page 0).
  for (let p = 0; p < pages.length; p++) {
    const page = pages[p];
    const behind: ExportStep[] =
      settings.backdrop && p >= before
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
      .filter((text) => text.page === p - before + 1 && text.text.trim())
      .map((text) => {
        const slot = page.slots[0];
        const facts = slot ? photos[slot.photo]?.facts : undefined;
        const filled = facts
          ? filledTemplate(text.text, facts, p - before + 1)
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
    pages[p] = withSteps(page, { behind, over: said });
  }
  if (settings.pageNumbers) {
    // In the bottom margin, or the bottom of the page when it has none.
    const points = 8;
    const height = (points / 72) * size.ppi * 1.5;
    // Off what may be cut, where the margin leaves room for that.
    const up = Math.max(
      (Math.max(px(settings.margin), height) + height) / 2,
      Math.min(px(settings.safe), px(settings.margin) - height) + height,
    );
    const y = size.height - px(bleed) - up;
    for (let p = before; p < pages.length; p++) {
      // A photo out to the edges has no margin for it.
      if (
        pages[p].slots.some(
          (slot) =>
            slot.x < size.width / 2 &&
            slot.x + slot.width > size.width / 2 &&
            slot.y + slot.height > y,
        )
      ) {
        continue;
      }
      const number = words(
        String(p - before + 1),
        { x: 0, y, width: size.width, height },
        size,
        { size: points, color: '#666666' },
        'center',
      );
      pages[p] = withSteps(pages[p], { over: [number] });
    }
  }
  return pages;
}

/** What a letter takes across, of its size: near enough to say that words come near the cut. */
const LETTER = 0.55;
/** A Hangul, Han or kana letter's. */
const WIDE_LETTER = 1;

/** Whether words of a page come nearer the cut than `safe` (`BookSettings.safe`), and may be cut off. */
export function isCutNear(settings: BookSettings, page: BookPage): boolean {
  const unit = unitInches(unitOf(settings.size));
  const ppi = (page.width / page.points.width) * 72;
  const edge = (settings.bleed + settings.safe) * unit * ppi - 0.5;
  const short = Math.min(page.width, page.height);
  return page.steps.some(({ toolId, values }) => {
    if (toolId !== 'layer:text') return false;
    const box = values.placement as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const size = ((values.size as number) / 100) * short;
    const lines = (values.text as string).split('\n');
    const long = Math.max(
      ...lines.map((line) =>
        [...line].reduce(
          (sum, letter) =>
            sum +
            ((letter.codePointAt(0) ?? 0) > 0x2e7f ? WIDE_LETTER : LETTER),
          0,
        ),
      ),
    );
    const across = box.width * page.width;
    const width = Math.min(across, long * size);
    const left =
      box.x * page.width +
      (values.align === 'left'
        ? 0
        : values.align === 'right'
          ? across - width
          : (across - width) / 2);
    const top = box.y * page.height;
    return (
      left < edge ||
      left + width > page.width - edge ||
      top < edge ||
      top + lines.length * size > page.height - edge
    );
  });
}

const unitInches = (unit: PrintUnit) =>
  unit === 'in' ? 1 : unit === 'cm' ? 1 / 2.54 : 1 / 25.4;
