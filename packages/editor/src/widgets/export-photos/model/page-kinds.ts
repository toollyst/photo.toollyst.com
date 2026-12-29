import {
  type BeforeAfterSettings,
  type BookSettings,
  bookPages,
  type CollageSettings,
  collagePages,
  DEFAULT_BEFORE_AFTER,
  DEFAULT_BOOK,
  DEFAULT_COLLAGE,
  DEFAULT_PRINT,
  DEFAULT_SLIDESHOW,
  DEFAULT_WEB_GALLERY,
  isCutNear,
  normalizeBeforeAfter,
  normalizeBookSettings,
  normalizeCollage,
  normalizePrintSettings,
  normalizeSlideshowSettings,
  normalizeWebGallerySettings,
  onPaper,
  PAPERS,
  PRINT_TEMPLATES,
  type PrintPage,
  type PrintPhoto,
  type PrintSettings,
  type PrintSlot,
  printPages,
  SLIDESHOW_TEMPLATES,
  type SlideshowSettings,
  slideshowSlides,
  type WebGallerySettings,
} from '@photo/doc';

import { galleryFiles } from '../../../features/download-image';
import {
  beforeAfterFiles,
  bookFiles,
  collageFiles,
  type MadeFiles,
  type MakeHow,
  type Page,
  printFiles,
  slideshowFiles,
  writtenBy,
} from '../../../features/print-photos';
import { msg } from '../../../shared/i18n';

/*
 * What several photos are made into: a print, a book, a slideshow, a web
 * gallery, a picture of each before and after. Each is its settings, its
 * templates, the pages it shows and the files it makes; the dialog knows
 * them only by this.
 */

export type PageSettings = {
  print: PrintSettings;
  book: BookSettings;
  slideshow: SlideshowSettings;
  gallery: WebGallerySettings;
  'before-after': BeforeAfterSettings;
  collage: CollageSettings;
};
export type KindId = keyof PageSettings;

/** A page as the screen shows it: drawn small, where its photos are, and what the eye should know of it. */
export type PageView = Page & {
  slots: readonly PrintSlot[];
  /** A book's: the page as it is cut and how near the cut words may be, shares of the whole. */
  cut?: { trim: Share; safe: Share };
  /** A book's: which opening it is of; null: the cover. */
  opening?: number | null;
};
export type Share = { x: number; y: number; width: number; height: number };

export type PageTemplate<Settings> = { name: string; settings: Settings };

export type PageKind<Id extends KindId> = {
  id: Id;
  name: string;
  defaults: () => PageSettings[Id];
  normalize: (value: unknown, base?: PageSettings[Id]) => PageSettings[Id];
  templates: readonly PageTemplate<PageSettings[Id]>[];
  /** A template's settings, on the paper there is. */
  using: (
    template: PageSettings[Id],
    now: PageSettings[Id],
  ) => PageSettings[Id];
  /** Its pages, none longer than `most` pixels; null: it is shown another way. */
  pages:
    | ((
        settings: PageSettings[Id],
        photos: readonly PrintPhoto[],
        most: number,
      ) => PageView[])
    | null;
  files: (
    ids: readonly string[],
    settings: PageSettings[Id],
    how: MakeHow,
    music?: Blob,
  ) => Promise<MadeFiles>;
};

/** Where people print on Letter; everywhere else it is A4. */
const LETTER_REGIONS = ['US', 'CA', 'MX', 'PH', 'CL', 'CO', 'CR', 'PA', 'GT'];

function paperHere() {
  const region =
    typeof navigator === 'undefined'
      ? null
      : new Intl.Locale(navigator.language).maximize().region;
  return LETTER_REGIONS.includes(region ?? '') ? PAPERS.Letter : PAPERS.A4;
}

/** Print's page for the screen: without the layer that writes its file. */
const seen = ({
  steps,
  ...page
}: PrintPage): Page & Pick<PrintPage, 'slots'> => ({
  ...page,
  steps: writtenBy(steps).drawn,
});

const INCH = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4 };

/** The resolution at which a page is `most` pixels long, never finer than its own. */
const screenPpi = (
  { width, height, unit }: PrintSettings['page'],
  ppi: number,
  most: number,
) => Math.min(ppi, most / (Math.max(width, height) * INCH[unit]));

const print: PageKind<'print'> = {
  id: 'print',
  name: msg('Print'),
  defaults: () => onPaper(DEFAULT_PRINT, paperHere()),
  normalize: normalizePrintSettings,
  templates: PRINT_TEMPLATES,
  using: (template, now) => ({
    // The person's paper stays, lying as the template's does.
    ...onPaper(template, lying(now.page, template.page)),
    ppi: now.ppi,
    format: now.format,
    quality: now.quality,
  }),
  // Finer than 36 the settings can't be; a page is drawn as they are.
  pages: (settings, photos, most) =>
    printPages(
      { ...settings, ppi: screenPpi(settings.page, settings.ppi, most) },
      photos,
    ).map(seen),
  files: printFiles,
};

/** Paper turned to lie as `as` does. */
function lying(
  page: PrintSettings['page'],
  as: PrintSettings['page'],
): PrintSettings['page'] {
  const isWide = page.width > page.height;
  return isWide === as.width > as.height
    ? page
    : { ...page, width: page.height, height: page.width };
}

const bookTemplate = (
  name: string,
  change: Partial<BookSettings>,
): PageTemplate<BookSettings> => ({
  name,
  settings: { ...DEFAULT_BOOK, ...change },
});

/** An eighth of an inch: what most printers ask. */
const BLEED = 0.125;

const book: PageKind<'book'> = {
  id: 'book',
  name: msg('Book'),
  defaults: () => ({
    ...DEFAULT_BOOK,
    bleed: BLEED,
    cover: {
      title: '',
      color: '#ffffff',
      at: 0.62,
      align: 'center',
      weight: 600,
    },
  }),
  normalize: normalizeBookSettings,
  templates: [
    bookTemplate(msg('One a page'), { layouts: ['one'] }),
    bookTemplate(msg('To the edges'), {
      layouts: ['full'],
      pageNumbers: false,
    }),
    bookTemplate(msg('In turn'), {
      layouts: ['one', 'two-across', 'full', 'four'],
    }),
    bookTemplate(msg('Many small'), { layouts: ['six'], margin: 0.4 }),
  ],
  // The book it is stays; how its pages are laid out is the template's.
  using: (template, now) => {
    const { layouts, pageNumbers, margin } = template;
    const kept = normalizeBookSettings({ size: now.size }, template);
    return {
      ...now,
      layouts,
      pageNumbers,
      margin: margin === DEFAULT_BOOK.margin ? now.margin : kept.margin,
      chosen: {},
    };
  },
  pages: (settings, photos, most) => {
    const { width, height, unit } =
      typeof settings.size === 'string'
        ? { ...sizeOfBook(settings), unit: 'in' as const }
        : settings.size;
    const paper = {
      width: width + 2 * settings.bleed,
      height: height + 2 * settings.bleed,
      unit,
    };
    const ppi = screenPpi(paper, settings.ppi, most);
    const at = (inset: number): Share => ({
      x: inset / paper.width,
      y: inset / paper.height,
      width: 1 - (2 * inset) / paper.width,
      height: 1 - (2 * inset) / paper.height,
    });
    return bookPages({ ...settings, ppi }, photos).map((page) => ({
      ...seen(page),
      opening: page.opening,
      cut: {
        trim: at(settings.bleed),
        safe: at(settings.bleed + settings.safe),
      },
    }));
  },
  files: bookFiles,
};

/** A book's size when it is one by name. */
function sizeOfBook({ size }: BookSettings) {
  const [page] = bookPages({ ...DEFAULT_BOOK, size, bleed: 0 }, [ANY_PHOTO]);
  return { width: page.points.width / 72, height: page.points.height / 72 };
}

const ANY_PHOTO: PrintPhoto = {
  id: '',
  size: { width: 3, height: 2 },
  facts: { name: '', width: 3, height: 2, today: '' },
};

/** The pages of a book whose words come nearer the cut than is safe, by their place. */
export const pagesCutNear = (
  settings: BookSettings,
  photos: readonly PrintPhoto[],
): number[] =>
  // Near enough at any resolution.
  bookPages({ ...settings, ppi: 72 }, photos).flatMap((page, index) =>
    isCutNear(settings, page) ? [index] : [],
  );

const slideshow: PageKind<'slideshow'> = {
  id: 'slideshow',
  name: msg('Slideshow'),
  defaults: () => DEFAULT_SLIDESHOW,
  normalize: normalizeSlideshowSettings,
  templates: SLIDESHOW_TEMPLATES,
  using: (template, now) => ({
    ...template,
    size: now.size,
    slide: now.slide,
    fade: now.fade,
    format: now.format,
    fps: now.fps,
    quality: now.quality,
    musicVolume: now.musicVolume,
    fitToMusic: now.fitToMusic,
    intro: now.intro,
    ending: now.ending,
  }),
  pages: (settings, photos, most) => {
    const { width, height } = settings.size;
    const scale = Math.min(1, most / Math.max(width, height));
    const size = {
      width: Math.max(2, Math.round(width * scale)),
      height: Math.max(2, Math.round(height * scale)),
    };
    return slideshowSlides({ ...settings, size }, photos).map(
      ({ photo, ...slide }) => ({ ...slide, slots: slotOf(slide, photo) }),
    );
  },
  files: (ids, settings, how, music) =>
    slideshowFiles(ids, settings, music, how),
};

/** Where a slide's photo is: its own image layer's box, over the one behind them all. */
function slotOf(slide: Page, photo: number | null): PrintSlot[] {
  if (photo === null) return [];
  const placed = slide.steps.findLast(({ toolId }) => toolId === 'layer:image');
  if (!placed) return [];
  const { x, y, width, height } = placed.values.placement as Share;
  return [
    {
      photo,
      x: x * slide.width,
      y: y * slide.height,
      width: width * slide.width,
      height: height * slide.height,
    },
  ];
}

const gallery: PageKind<'gallery'> = {
  id: 'gallery',
  name: msg('Web gallery'),
  defaults: () => ({
    ...DEFAULT_WEB_GALLERY,
    language:
      typeof document !== 'undefined' && document.documentElement.lang === 'ko'
        ? 'ko'
        : 'en',
  }),
  normalize: normalizeWebGallerySettings,
  templates: [
    {
      name: msg('Dark squares'),
      settings: DEFAULT_WEB_GALLERY,
    },
    {
      name: msg('Light, as they are'),
      settings: {
        ...DEFAULT_WEB_GALLERY,
        grid: 'aspect',
        columns: 3,
        background: '#ffffff',
        text: '#222222',
      },
    },
    {
      name: msg('Paper'),
      settings: {
        ...DEFAULT_WEB_GALLERY,
        grid: 'aspect',
        columns: 2,
        background: '#f5f0e6',
        text: '#3a3228',
        font: 'serif',
      },
    },
  ],
  using: ({ grid, columns, background, text, font }, now) => ({
    ...now,
    grid,
    columns,
    background,
    text,
    font,
  }),
  pages: null,
  files: async (ids, settings, how) => {
    const { files, photos, smaller } = await galleryFiles(
      ids,
      settings,
      how as Parameters<typeof galleryFiles>[2],
    );
    return {
      files,
      name: settings.title.trim() || 'Web gallery',
      pages: photos.length,
      ...(smaller ? { smaller } : {}),
    };
  },
};

const beforeAfter: PageKind<'before-after'> = {
  id: 'before-after',
  name: msg('Before and after'),
  defaults: () => DEFAULT_BEFORE_AFTER,
  normalize: normalizeBeforeAfter,
  templates: [
    { name: msg('Beside each other'), settings: DEFAULT_BEFORE_AFTER },
    {
      name: msg('One over the other'),
      settings: { ...DEFAULT_BEFORE_AFTER, layout: 'stack' },
    },
    {
      name: msg('One picture, parted'),
      settings: { ...DEFAULT_BEFORE_AFTER, layout: 'split' },
    },
  ],
  using: ({ layout }, now) => ({ ...now, layout }),
  pages: null,
  files: beforeAfterFiles,
};

const collageOf = (
  name: string,
  change: Partial<CollageSettings>,
): PageTemplate<CollageSettings> => ({
  name,
  settings: { ...DEFAULT_COLLAGE, ...change },
});

const collage: PageKind<'collage'> = {
  id: 'collage',
  name: msg('Collage'),
  defaults: () => DEFAULT_COLLAGE,
  normalize: normalizeCollage,
  templates: [
    collageOf(msg('All of them'), {}),
    collageOf(msg('Edge to edge'), { gap: 0, margin: 0 }),
    collageOf(msg('Squares'), { layout: 'grid-9' }),
    collageOf(msg('Photo strip'), {
      layout: 'strip-4',
      shape: '4:3',
      width: 1200,
      background: '#111111',
    }),
  ],
  using: (template, now) => ({
    ...template,
    width: now.width,
    format: now.format,
    quality: now.quality,
  }),
  pages: collagePages,
  files: collageFiles,
};

export const PAGE_KINDS = {
  print,
  book,
  slideshow,
  gallery,
  'before-after': beforeAfter,
  collage,
} as const satisfies { [Id in KindId]: PageKind<Id> };

export const KIND_IDS = Object.keys(PAGE_KINDS) as KindId[];

/** A kind by its id, its settings as they go with it. */
export const kindOf = <Id extends KindId>(id: Id) =>
  PAGE_KINDS[id] as unknown as PageKind<Id>;
