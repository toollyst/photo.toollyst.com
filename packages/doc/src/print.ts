import { MAX_CANVAS, type Size } from '@photo/engine';

import {
  type Anchor,
  anchorCell,
  type ExportStep,
  filledTemplate,
  type NameFacts,
  type SharpenAmount,
  sharpening,
} from './export-settings';

/*
 * Lightroom's Print module as settings: a page (paper size, margins, a
 * resolution), and on it a grid of cells each taking the next photo
 * (Contact Sheet / Grid), or cells of their own sizes (Picture Package:
 * one photo in every cell; Custom Package: each the next photo). A photo
 * fits its cell whole or fills it (Zoom to Fill), turned when that fits it
 * better (Rotate to Fit), with a stroke border, its info under it, an
 * identity plate, page numbers, cut guides, and print sharpening. Pure:
 * each page comes out as the engine's layers on a blank page of its
 * pixels (`image` places a photo's finished picture), which the editor
 * runs, then saves the pages as JPEG files or one PDF.
 */

export type PrintUnit = 'in' | 'cm' | 'mm';

/** A cell of its own, on the page inside the margins, in the page's unit. */
export type PrintCell = { x: number; y: number; width: number; height: number };

/**
 * How words are set (Lightroom's text style): as a text layer takes them.
 * What is left out is the plain sans.
 */
export type TypeStyle = {
  /** sans, serif…, g:<Google family>, l:<installed font>, a:<font file id>. */
  font?: string;
  /** 100–900. */
  weight?: number;
  italic?: boolean;
  /** Tracking, as a text layer's letter spacing. */
  tracking?: number;
};

export type PrintText = TypeStyle & {
  /** A template, as file names have (`filledTemplate`), or plain words. */
  text: string;
  /** In points (1/72 inch). */
  size: number;
  color: string;
};

export type PrintSettings = {
  /** The paper, in `unit`. */
  page: { width: number; height: number; unit: PrintUnit };
  /** Pixels an inch the pages are made at. */
  ppi: number;
  /** In `page.unit`. */
  margins: { top: number; right: number; bottom: number; left: number };
  /**
   * `grid`: `rows` × `columns` cells filling the page inside its margins,
   * `spacing` between them. `cells`: the cells given.
   */
  layout: 'grid' | 'cells';
  rows: number;
  columns: number;
  /** Between cells, across and down, in `page.unit`. */
  spacing: { x: number; y: number };
  cells: PrintCell[];
  /** One photo in every cell of a page, a page a photo (Picture Package, Repeat One Photo per Page). */
  repeat: boolean;
  /** `fill`: covers its cell, cut to it (Zoom to Fill). */
  fit: 'fit' | 'fill';
  /** A photo turned a quarter when that fills its cell more (Rotate to Fit). */
  rotate: boolean;
  /** A line round each photo, its width in points. */
  border: { width: number; color: string } | null;
  background: string;
  /** Under each photo (Photo Info). */
  caption: PrintText | null;
  /** On every page, at `anchor` inside the margins (Identity Plate). */
  plate: (PrintText & { anchor: Anchor }) | null;
  /** "n of m" in the bottom margin (Page Info). */
  pageNumbers: boolean;
  /** Lines where to cut: through the page along every cell's edges, or marks at their corners. */
  guides: 'none' | 'lines' | 'marks';
  /** Print sharpening for the paper. */
  sharpen: { for: 'none' | 'matte' | 'glossy'; amount: SharpenAmount };
  /**
   * Lightroom's Print Adjustment: the photos made brighter or more
   * contrasty for the print alone (−100–100), as a print comes out darker
   * than the screen shows it.
   */
  adjust: { brightness: number; contrast: number };
  format: 'pdf' | 'jpeg';
  /** 1–100. */
  quality: number;
};

export const DEFAULT_PRINT: PrintSettings = {
  page: { width: 8.5, height: 11, unit: 'in' },
  ppi: 300,
  margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 },
  layout: 'grid',
  rows: 1,
  columns: 1,
  spacing: { x: 0.25, y: 0.25 },
  cells: [],
  repeat: false,
  fit: 'fit',
  rotate: false,
  border: null,
  background: '#ffffff',
  caption: null,
  plate: null,
  pageNumbers: false,
  guides: 'none',
  sharpen: { for: 'none', amount: 'standard' },
  adjust: { brightness: 0, contrast: 0 },
  format: 'pdf',
  quality: 90,
};

export type PrintTemplate = { name: string; settings: PrintSettings };

const template = (
  name: string,
  change: Partial<PrintSettings>,
): PrintTemplate => ({ name, settings: { ...DEFAULT_PRINT, ...change } });

/** Lightroom's templates, ours to start from. */
export const PRINT_TEMPLATES: readonly PrintTemplate[] = [
  template('1 large with stroke', {
    margins: { top: 1, right: 1, bottom: 1, left: 1 },
    border: { width: 1, color: '#000000' },
    rotate: true,
  }),
  template('2×2 cells', { rows: 2, columns: 2, rotate: true }),
  template('4×5 contact sheet', {
    rows: 5,
    columns: 4,
    spacing: { x: 0.15, y: 0.15 },
    rotate: true,
    caption: { text: '{name}', size: 7, color: '#000000' },
    pageNumbers: true,
  }),
  template('Fine art mat', {
    margins: { top: 1.5, right: 1.25, bottom: 2, left: 1.25 },
    plate: {
      text: '{title}',
      size: 12,
      color: '#333333',
      anchor: 'bottom',
    },
  }),
  template('Triptych', {
    page: { width: 11, height: 8.5, unit: 'in' },
    columns: 3,
    spacing: { x: 0.25, y: 0 },
    fit: 'fill',
  }),
  template('Picture package', {
    layout: 'cells',
    repeat: true,
    rotate: true,
    fit: 'fill',
    guides: 'marks',
    // (1) 5 × 7 and (4) 2.5 × 3.5.
    cells: [
      { x: 0, y: 0, width: 5, height: 7 },
      { x: 5.25, y: 0, width: 2.25, height: 3.4 },
      { x: 5.25, y: 3.6, width: 2.25, height: 3.4 },
      { x: 0, y: 7.25, width: 3.6, height: 2.5 },
      { x: 3.9, y: 7.25, width: 3.6, height: 2.5 },
    ],
  }),
];

/** Inches in a unit. */
const INCH: Record<PrintUnit, number> = { in: 1, cm: 1 / 2.54, mm: 1 / 25.4 };

const UNITS: readonly PrintUnit[] = ['in', 'cm', 'mm'];
const SHARPEN_FOR = ['none', 'matte', 'glossy'] as const;
const AMOUNTS: readonly SharpenAmount[] = ['low', 'standard', 'high'];
const GUIDES = ['none', 'lines', 'marks'] as const;
const ANCHORS: readonly Anchor[] = [
  'top-left',
  'top',
  'top-right',
  'left',
  'center',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
];

/**
 * The longest side a page may be, in pixels: what a canvas makes yet
 * (MAX_CANVAS a side, until the engine draws in tiles).
 */
const MAX_PAGE_SIDE = MAX_CANVAS;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const color = (value: unknown, fallback: string) =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;

/**
 * Tracking, % of the size: Photoshop's and Illustrator's −1000–10,000
 * thousandths of an em (RT-139; was −10–60).
 */
export const LEAST_TRACKING = -100;
export const MOST_TRACKING = 1000;
/**
 * The smallest type, in points: Photoshop's 0.01 (Illustrator's is 0.1).
 * Type has no most (Photoshop's 1296 pt is short of a 100-inch page).
 */
export const LEAST_TYPE_SIZE = 0.01;

/** A type style as given on top of `base`: what neither says is left out. */
export function typeStyleOf(
  value: Record<string, unknown>,
  base: TypeStyle = {},
): TypeStyle {
  const font =
    typeof value.font === 'string' && value.font.trim()
      ? value.font.trim().slice(0, 200)
      : base.font;
  const weight =
    typeof value.weight === 'number' && Number.isFinite(value.weight)
      ? Math.min(900, Math.max(100, Math.round(value.weight / 100) * 100))
      : base.weight;
  const italic = typeof value.italic === 'boolean' ? value.italic : base.italic;
  const tracking =
    typeof value.tracking === 'number' && Number.isFinite(value.tracking)
      ? Math.min(MOST_TRACKING, Math.max(LEAST_TRACKING, value.tracking))
      : base.tracking;
  return {
    ...(font !== undefined ? { font } : {}),
    ...(weight !== undefined ? { weight } : {}),
    ...(italic !== undefined ? { italic } : {}),
    ...(tracking !== undefined ? { tracking } : {}),
  };
}

/** Words as given made whole on top of `base`: null for none, kept in range. */
export function textOf(
  value: unknown,
  base: PrintText | null,
): PrintText | null {
  if (value === null) return null;
  if (!isObject(value)) return base;
  const from = base ?? { text: '{name}', size: 9, color: '#000000' };
  const text = typeof value.text === 'string' ? value.text : from.text;
  if (!text.trim()) return null;
  return {
    ...typeStyleOf(value, from),
    text,
    size: num(value.size, from.size, LEAST_TYPE_SIZE, Number.POSITIVE_INFINITY),
    color: color(value.color, from.color),
  };
}

/**
 * Settings as given (a template, an agent's partial ones) made whole on
 * top of `base`: unknown values fall back, numbers are kept in range.
 */
export function normalizePrintSettings(
  value: unknown,
  base: PrintSettings = DEFAULT_PRINT,
): PrintSettings {
  const given = isObject(value) ? value : {};
  const page = isObject(given.page) ? given.page : {};
  const unit = oneOf(UNITS, page.unit, base.page.unit);
  // Lengths in the page's unit; at most 100 inches.
  const most = 100 / INCH[unit];
  const length = (v: unknown, fallback: number, min = 0) =>
    num(v, fallback, min, most);
  const margins = isObject(given.margins) ? given.margins : {};
  const spacing = isObject(given.spacing) ? given.spacing : {};
  const sharpen = isObject(given.sharpen) ? given.sharpen : {};
  const adjust = isObject(given.adjust) ? given.adjust : {};
  const border = given.border;
  const plate = textOf(given.plate, base.plate);
  const platePlace = isObject(given.plate) ? given.plate : {};
  return {
    page: {
      width: length(page.width, base.page.width, 0.5 / INCH[unit]),
      height: length(page.height, base.page.height, 0.5 / INCH[unit]),
      unit,
    },
    ppi: Math.round(num(given.ppi, base.ppi, 36, 1200)),
    margins: {
      top: length(margins.top, base.margins.top),
      right: length(margins.right, base.margins.right),
      bottom: length(margins.bottom, base.margins.bottom),
      left: length(margins.left, base.margins.left),
    },
    layout: oneOf(['grid', 'cells'] as const, given.layout, base.layout),
    // Any rows and columns (RT-139; was 20 × 20): Lightroom's cells are
    // "as many as you want"; past what the page holds there are none.
    rows: Math.round(num(given.rows, base.rows, 1, Number.POSITIVE_INFINITY)),
    columns: Math.round(
      num(given.columns, base.columns, 1, Number.POSITIVE_INFINITY),
    ),
    spacing: {
      x: length(spacing.x, base.spacing.x),
      y: length(spacing.y, base.spacing.y),
    },
    cells: Array.isArray(given.cells)
      ? given.cells.filter(isObject).map((cell) => ({
          x: length(cell.x, 0),
          y: length(cell.y, 0),
          width: length(cell.width, 1, 0.01),
          height: length(cell.height, 1, 0.01),
        }))
      : base.cells,
    repeat: typeof given.repeat === 'boolean' ? given.repeat : base.repeat,
    fit: oneOf(['fit', 'fill'] as const, given.fit, base.fit),
    rotate: typeof given.rotate === 'boolean' ? given.rotate : base.rotate,
    border:
      border === null
        ? null
        : isObject(border)
          ? {
              width: num(border.width, base.border?.width ?? 1, 0.1, 72),
              color: color(border.color, base.border?.color ?? '#000000'),
            }
          : base.border,
    background: color(given.background, base.background),
    caption: textOf(given.caption, base.caption),
    plate: plate
      ? {
          ...plate,
          anchor: oneOf(
            ANCHORS,
            platePlace.anchor,
            base.plate?.anchor ?? 'bottom',
          ),
        }
      : null,
    pageNumbers:
      typeof given.pageNumbers === 'boolean'
        ? given.pageNumbers
        : base.pageNumbers,
    guides: oneOf(GUIDES, given.guides, base.guides),
    sharpen: {
      for: oneOf(SHARPEN_FOR, sharpen.for, base.sharpen.for),
      amount: oneOf(AMOUNTS, sharpen.amount, base.sharpen.amount),
    },
    adjust: {
      brightness: Math.round(
        num(adjust.brightness, base.adjust.brightness, -100, 100),
      ),
      contrast: Math.round(
        num(adjust.contrast, base.adjust.contrast, -100, 100),
      ),
    },
    format: oneOf(['pdf', 'jpeg'] as const, given.format, base.format),
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
  };
}

/** A photo to print: its id, its finished picture's size, and what its caption can say. */
export type PrintPhoto = { id: string; size: Size; facts: NameFacts };

type Box = { x: number; y: number; width: number; height: number };

/** A cell of a page, in the page's pixels. */
export type PrintSlot = Box & { photo: number };

/** One page: its pixels, its paper in points (for a PDF), and what is on it as layers. */
export type PrintPage = {
  width: number;
  height: number;
  /** The paper in points (1/72 inch). */
  points: { width: number; height: number };
  background: string;
  steps: ExportStep[];
  /** Where each photo went, and which (an index into the photos). */
  slots: PrintSlot[];
  /**
   * The resolution the settings asked for, when the page at it is larger
   * than a canvas makes yet and was drawn at a lower one (`printPageSize`):
   * the caller says so. Left out when the page is at the asked resolution.
   */
  askedPpi?: number;
};

/**
 * The page's size in pixels, kept inside what a canvas holds: the
 * resolution lowered if need be, and then `asked` is the one the settings
 * asked for, to say so.
 */
export function printPageSize(
  settings: PrintSettings,
): Size & { ppi: number; asked?: number } {
  const inches = INCH[settings.page.unit];
  const long =
    Math.max(settings.page.width, settings.page.height) * inches * settings.ppi;
  const lowered = long > MAX_PAGE_SIDE;
  const ppi = lowered ? (settings.ppi * MAX_PAGE_SIDE) / long : settings.ppi;
  return {
    width: Math.max(1, Math.round(settings.page.width * inches * ppi)),
    height: Math.max(1, Math.round(settings.page.height * inches * ppi)),
    ppi,
    ...(lowered ? { asked: settings.ppi } : {}),
  };
}

/** The cells of a page, in its pixels, before anything is in them. */
export function printCells(settings: PrintSettings): Box[] {
  const { ppi } = printPageSize(settings);
  const px = (value: number) => value * INCH[settings.page.unit] * ppi;
  const left = px(settings.margins.left);
  const top = px(settings.margins.top);
  if (settings.layout === 'cells') {
    return settings.cells.map((cell) => ({
      x: left + px(cell.x),
      y: top + px(cell.y),
      width: px(cell.width),
      height: px(cell.height),
    }));
  }
  const page = printPageSize(settings);
  const across = page.width - left - px(settings.margins.right);
  const down = page.height - top - px(settings.margins.bottom);
  const gapX = px(settings.spacing.x);
  const gapY = px(settings.spacing.y);
  const width = (across - gapX * (settings.columns - 1)) / settings.columns;
  const height = (down - gapY * (settings.rows - 1)) / settings.rows;
  if (width <= 0 || height <= 0) return [];
  const cells: Box[] = [];
  for (let row = 0; row < settings.rows; row++) {
    for (let column = 0; column < settings.columns; column++) {
      cells.push({
        x: left + column * (width + gapX),
        y: top + row * (height + gapY),
        width,
        height,
      });
    }
  }
  return cells;
}

/** How a photo sits in its cell: its box (before turning) and whether it is turned. */
export function placeInCell(
  cell: Box,
  photo: Size,
  { fit, rotate }: Pick<PrintSettings, 'fit' | 'rotate'>,
): { box: Box; turned: boolean } {
  const aspect = photo.width / Math.max(1, photo.height);
  const cellAspect = cell.width / Math.max(1e-6, cell.height);
  // Turned when that matches the cell's shape better.
  const turned =
    rotate && aspect !== 1 && aspect > 1 !== cellAspect > 1 && cellAspect !== 1;
  const shown = turned ? 1 / aspect : aspect;
  let width = cell.width;
  let height = cell.height;
  if (fit === 'fit') {
    if (shown > cellAspect) height = width / shown;
    else width = height * shown;
  }
  return {
    box: {
      x: cell.x + (cell.width - width) / 2,
      y: cell.y + (cell.height - height) / 2,
      width,
      height,
    },
    turned,
  };
}

/** A box of the page as a layer's placement (0–1 of the page), turned about its middle. */
export function placementOf(box: Box, page: Size, turned = false) {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Turned, the layer's own box is the other way round about the same middle.
  const [w, h] = turned ? [box.height, box.width] : [box.width, box.height];
  return {
    x: (cx - w / 2) / page.width,
    y: (cy - h / 2) / page.height,
    width: w / page.width,
    height: h / page.height,
    rotation: turned ? 90 : 0,
  };
}

/** A filled rectangle of the page (a guide, a border's side) as a shape layer. */
export const rectangle = (box: Box, page: Size, fill: string): ExportStep => ({
  toolId: 'layer:shape',
  values: {
    shape: 'rect',
    placement: placementOf(box, page),
    fill,
    strokeWidth: 0,
  },
});

/** Words in a box of the page, at `size` points, as a text layer. */
export function words(
  text: string,
  box: Box,
  page: Size & { ppi: number },
  {
    size,
    color,
    font = 'sans',
    weight = 400,
    italic = false,
    tracking = 0,
  }: Pick<PrintText, 'size' | 'color'> & TypeStyle,
  align: 'left' | 'center' | 'right',
): ExportStep {
  const short = Math.min(page.width, page.height);
  return {
    toolId: 'layer:text',
    values: {
      text,
      font,
      weight,
      italic,
      letterSpacing: tracking,
      color,
      position: 'free',
      fit: 'wrap',
      align,
      size: Math.max(1, ((size / 72) * page.ppi * 100) / short),
      placement: placementOf(box, page),
    },
  };
}

/** A line `width` pixels wide just inside a box of the page, as four rectangles. */
export function borderSteps(
  box: Box,
  width: number,
  color: string,
  page: Size,
): ExportStep[] {
  const sides: Box[] = [
    { x: box.x, y: box.y, width: box.width, height: width },
    {
      x: box.x,
      y: box.y + box.height - width,
      width: box.width,
      height: width,
    },
    { x: box.x, y: box.y, width, height: box.height },
    { x: box.x + box.width - width, y: box.y, width, height: box.height },
  ];
  return sides.map((side) => rectangle(side, page, color));
}

/** Lines through the page along the cells' edges, or short marks at their corners. */
function guideSteps(
  cells: Box[],
  page: Size & { ppi: number },
  kind: PrintSettings['guides'],
): ExportStep[] {
  if (kind === 'none' || !cells.length) return [];
  const thin = Math.max(1, page.ppi / 144);
  const gray = '#999999';
  const steps: ExportStep[] = [];
  if (kind === 'lines') {
    const xs = new Set<number>();
    const ys = new Set<number>();
    for (const cell of cells) {
      xs.add(Math.round(cell.x));
      xs.add(Math.round(cell.x + cell.width));
      ys.add(Math.round(cell.y));
      ys.add(Math.round(cell.y + cell.height));
    }
    for (const x of xs) {
      steps.push(
        rectangle(
          { x: x - thin / 2, y: 0, width: thin, height: page.height },
          page,
          gray,
        ),
      );
    }
    for (const y of ys) {
      steps.push(
        rectangle(
          { x: 0, y: y - thin / 2, width: page.width, height: thin },
          page,
          gray,
        ),
      );
    }
    return steps;
  }
  // Marks: an eighth of an inch, a little off each corner.
  const reach = page.ppi / 8;
  const off = page.ppi / 32;
  for (const cell of cells) {
    for (const [cx, sx] of [
      [cell.x, -1],
      [cell.x + cell.width, 1],
    ]) {
      for (const [cy, sy] of [
        [cell.y, -1],
        [cell.y + cell.height, 1],
      ]) {
        const across = sx < 0 ? cx - off - reach : cx + off;
        const down = sy < 0 ? cy - off - reach : cy + off;
        steps.push(
          rectangle(
            { x: across, y: cy - thin / 2, width: reach, height: thin },
            page,
            gray,
          ),
          rectangle(
            { x: cx - thin / 2, y: down, width: thin, height: reach },
            page,
            gray,
          ),
        );
      }
    }
  }
  return steps;
}

/** The plate's box: a band at its anchor inside the margins, as tall as its words. */
function plateBox(
  anchor: Anchor,
  inside: Box,
  height: number,
): { box: Box; align: 'left' | 'center' | 'right' } {
  const [row, column] = anchorCell(anchor);
  const y =
    row === 0
      ? inside.y
      : row === 2
        ? inside.y + inside.height - height
        : inside.y + (inside.height - height) / 2;
  return {
    box: { x: inside.x, y, width: inside.width, height },
    align: column === 0 ? 'left' : column === 2 ? 'right' : 'center',
  };
}

/**
 * The pages a print makes of `photos`, in order: each page's cells take
 * the next photos (or, repeating, one photo each page); a caption's band
 * comes out of the bottom of its cell. Empty when there is nothing to
 * print or no cell fits the page.
 */
export function printPages(
  settings: PrintSettings,
  photos: readonly PrintPhoto[],
): PrintPage[] {
  const page = printPageSize(settings);
  const cells = printCells(settings);
  if (!photos.length || !cells.length) return [];
  const inches = INCH[settings.page.unit];
  const points = {
    width: settings.page.width * inches * 72,
    height: settings.page.height * inches * 72,
  };
  const px = (value: number) => value * inches * page.ppi;
  const inside: Box = {
    x: px(settings.margins.left),
    y: px(settings.margins.top),
    width: page.width - px(settings.margins.left) - px(settings.margins.right),
    height:
      page.height - px(settings.margins.top) - px(settings.margins.bottom),
  };
  const line = (size: number) => (size / 72) * page.ppi * 1.5;
  const count = settings.repeat
    ? photos.length
    : Math.ceil(photos.length / cells.length);
  // As many pages as the photos fill (Lightroom adds pages as needed).
  const total = count;
  const sharpen = sharpening({ sharpen: settings.sharpen, ppi: page.ppi });
  const pages: PrintPage[] = [];
  for (let p = 0; p < total; p++) {
    const steps: ExportStep[] = [];
    const slots: PrintSlot[] = [];
    for (const [c, cell] of cells.entries()) {
      const index = settings.repeat ? p : p * cells.length + c;
      const photo = photos[index];
      if (!photo) break;
      const band = settings.caption ? line(settings.caption.size) : 0;
      const room = { ...cell, height: Math.max(1, cell.height - band) };
      const { box, turned } = placeInCell(room, photo.size, settings);
      steps.push({
        toolId: 'layer:image',
        values: {
          photos: [photo.id],
          placement: placementOf(box, page, turned),
          fit: settings.fit === 'fill' ? 'cover' : 'stretch',
        },
      });
      slots.push({ ...box, photo: index });
      const { brightness, contrast } = settings.adjust;
      if (brightness || contrast) {
        // The print's adjustment, on this photo alone.
        steps.push({
          toolId: 'layer:adjust',
          values: {
            brightness,
            contrast,
            mask: 'rect',
            maskArea: {
              x: box.x / page.width,
              y: box.y / page.height,
              width: box.width / page.width,
              height: box.height / page.height,
            },
            maskFeather: 0,
          },
        });
      }
      if (settings.border) {
        steps.push(
          ...borderSteps(
            box,
            Math.max(1, (settings.border.width / 72) * page.ppi),
            settings.border.color,
            page,
          ),
        );
      }
      if (settings.caption) {
        const text = filledTemplate(
          settings.caption.text,
          photo.facts,
          index + 1,
        ).trim();
        if (text) {
          steps.push(
            words(
              text,
              {
                x: cell.x,
                y: cell.y + cell.height - band,
                width: cell.width,
                height: band,
              },
              page,
              settings.caption,
              'center',
            ),
          );
        }
      }
    }
    steps.push(...guideSteps(cells, page, settings.guides));
    if (settings.plate) {
      const first = photos[settings.repeat ? p : p * cells.length];
      const text = first
        ? filledTemplate(settings.plate.text, first.facts, p + 1).trim()
        : '';
      if (text) {
        const { box, align } = plateBox(
          settings.plate.anchor,
          inside,
          line(settings.plate.size),
        );
        steps.push(words(text, box, page, settings.plate, align));
      }
    }
    if (settings.pageNumbers) {
      const size = 8;
      const height = line(size);
      const bottom = page.height - inside.y - inside.height;
      steps.push(
        words(
          `${p + 1} / ${total}`,
          {
            x: inside.x,
            y: inside.y + inside.height + Math.max(0, (bottom - height) / 2),
            width: inside.width,
            height,
          },
          page,
          { size, color: '#666666' },
          'right',
        ),
      );
    }
    if (sharpen) steps.push({ toolId: 'layer:sharpen', values: sharpen });
    steps.push({
      toolId: 'layer:encode',
      values: {
        mode: 'quality',
        format: 'image/jpeg',
        quality: settings.quality,
      },
    });
    pages.push({
      width: page.width,
      height: page.height,
      points,
      background: settings.background,
      steps,
      slots,
      ...(page.asked ? { askedPpi: page.asked } : {}),
    });
  }
  return pages;
}
