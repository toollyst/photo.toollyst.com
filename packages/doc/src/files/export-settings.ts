import {
  ANCHOR_OPTIONS,
  type FormValues,
  MAX_CANVAS,
  RGB_SPACE_IDS,
  type RgbSpaceId,
  toPixels,
} from '@photo/engine';

import {
  type FileMetadata,
  type GeoPoint,
  NO_INFO,
  type PhotoInfo,
} from '../library/library';
import { sharedInfo } from '../library/library-info';

/*
 * Lightroom's Export dialog as settings: the file (format, quality, a size
 * limit, its color space and bit depth), its size (a box, the long or short edge, megapixels, a share; in
 * pixels, inches or centimetres at a resolution), output sharpening for
 * screen or paper, which of what the person wrote goes in the file, a
 * watermark (text, another open photo such as a logo, or a logo kept on
 * the device with the settings), and how the
 * files are named; and Illustrator's Export for Screens, each photo and
 * each of its artboards at several scales, each its own format and name
 * suffix. They become the engine's layers run on a photo's
 * finished picture (`exportSteps`), so a preset gives every photo the same
 * treatment while each keeps its own shape. Pure: the editor runs the
 * layers, names the files and saves them.
 */

export type ExportFormat =
  | 'keep'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'avif'
  | 'tiff'
  /** All the photos in one PDF, a page each: their pages are made as JPEGs. */
  | 'pdf';

/**
 * Bits a sample, as Lightroom's Bit Depth: 8, 16 (PNG, TIFF) or 32 (TIFF,
 * floating point); `auto` the output layer's Auto (the original's).
 */
export type ExportBits = 'auto' | 8 | 16 | 32;

/** How the size is chosen, as Lightroom's Image Sizing. */
export type ExportFit =
  | 'none'
  /** Inside `width` × `height`. */
  | 'box'
  /** Inside `long` × `short`, either way round. */
  | 'dimensions'
  | 'long'
  | 'short'
  | 'megapixels'
  | 'percent';

export type ExportUnit = 'px' | 'in' | 'cm' | 'mm';

export type ExportSize = {
  fit: ExportFit;
  width: number;
  height: number;
  long: number;
  short: number;
  megapixels: number;
  percent: number;
  /** What `width`, `height`, `long` and `short` are in; at `ppi`. */
  unit: ExportUnit;
  /** Whether a photo smaller than the size grows to it. */
  enlarge: boolean;
};

export type SharpenFor = 'none' | 'screen' | 'matte' | 'glossy';
export type SharpenAmount = 'low' | 'standard' | 'high';

/**
 * What goes in the file: who made it, all that the person wrote, or how it
 * was taken too (the camera, the lens, the exposure, when). Where it was
 * taken is asked apart (`place`).
 */
export type ExportMetadata = 'none' | 'copyright' | 'all' | 'camera';

export type Anchor = (typeof ANCHOR_OPTIONS)[number]['value'];

/**
 * A logo kept on the device with settings that are kept (a preset, the
 * last export's), as Lightroom keeps a watermark's file: its file's id
 * and its shape, so it is drawn whether or not the photo it came from is
 * open.
 */
export type KeptLogo = { id: string; width: number; height: number };

export type Watermark = {
  /**
   * Text, or `picture`: an open photo (a logo) placed as it is, or `logo`:
   * one kept with the settings. One of the three.
   */
  text: string | null;
  picture: string | null;
  logo: KeptLogo | null;
  font: string;
  color: string;
  shadow: boolean;
  /** 0–100. */
  opacity: number;
  /**
   * Text: its height, as a share of the shorter side (1–40). A picture
   * or logo: its width, as a share of the photo's (1–100).
   */
  size: number;
  anchor: Anchor;
  /** From the edge, as a share of the shorter side (0–25). */
  inset: number;
};

export type ExportNaming = {
  /**
   * Tokens: {name} {n} ({n:3} zero-padded to 3) {date} (today) {taken}
   * {title} {caption} {rating} {camera} {width} {height}; anything else as written.
   */
  template: string;
  /** The first {n}. */
  start: number;
  extension: 'lower' | 'upper';
};

/** One size Export for Screens makes: a scale of the full size, its format, and what its names end with ("@2x"). */
export type ScreenScale = {
  scale: number;
  suffix: string;
  format: ExportFormat;
};

/** Export for Screens' usual sets. */
export const SCREEN_SCALE_SETS: Readonly<
  Record<'ios' | 'android' | 'web', readonly ScreenScale[]>
> = {
  ios: [
    { scale: 1, suffix: '', format: 'png' },
    { scale: 2, suffix: '@2x', format: 'png' },
    { scale: 3, suffix: '@3x', format: 'png' },
  ],
  android: [
    { scale: 0.75, suffix: '-ldpi', format: 'png' },
    { scale: 1, suffix: '-mdpi', format: 'png' },
    { scale: 1.5, suffix: '-hdpi', format: 'png' },
    { scale: 2, suffix: '-xhdpi', format: 'png' },
    { scale: 3, suffix: '-xxhdpi', format: 'png' },
    { scale: 4, suffix: '-xxxhdpi', format: 'png' },
  ],
  web: [
    { scale: 1, suffix: '', format: 'png' },
    { scale: 2, suffix: '@2x', format: 'png' },
  ],
};

export type ExportSettings = {
  format: ExportFormat;
  /** 1–100, for JPEG, WebP and AVIF. */
  quality: number;
  /** Keep files at or under this many KB (lossy formats); null for no limit. */
  limitKB: number | null;
  /** A PNG of at most this many colors, 2–256 (PNG-8); null for all it has. */
  colors: number | null;
  size: ExportSize;
  /** Pixels an inch: written in the file, and what inches and cm are at. */
  ppi: number;
  /**
   * The color space the file's numbers are in, its profile embedded
   * (Lightroom's Color Space): JPEG, PNG and TIFF; the others stay sRGB.
   */
  colorSpace: RgbSpaceId;
  /**
   * Bits a sample. A format that holds fewer (JPEG, WebP, AVIF 8; PNG 16)
   * is written at its most, and its file says so.
   */
  bits: ExportBits;
  sharpen: { for: SharpenFor; amount: SharpenAmount };
  metadata: ExportMetadata;
  /** Whether it says where it was taken. */
  place: boolean;
  watermark: Watermark | null;
  naming: ExportNaming;
  /**
   * Export for Screens: each photo, and each of its artboards on its own,
   * once for every scale (of the full size, so `size` is not used), in that
   * scale's format, its suffix after the name. Null: one file as set.
   */
  screens?: ScreenScale[] | null;
  /** Each photo cut in a grid of files, as large as the size asked in all (a carousel's slides). Null: whole. */
  split?: ExportSplit | null;
};

export type ExportSplit = { columns: number; rows: number };

export const DEFAULT_WATERMARK: Watermark = {
  text: '©',
  picture: null,
  logo: null,
  font: 'sans',
  color: '#ffffff',
  shadow: true,
  opacity: 70,
  size: 4,
  anchor: 'bottom-right',
  inset: 3,
};

export const DEFAULT_EXPORT: ExportSettings = {
  format: 'jpeg',
  quality: 92,
  limitKB: null,
  colors: null,
  size: {
    fit: 'none',
    width: 2048,
    height: 2048,
    long: 2048,
    short: 1080,
    megapixels: 12,
    percent: 100,
    unit: 'px',
    enlarge: false,
  },
  ppi: 72,
  colorSpace: 'srgb',
  bits: 'auto',
  sharpen: { for: 'none', amount: 'standard' },
  metadata: 'all',
  place: false,
  watermark: null,
  naming: { template: '{name}', start: 1, extension: 'lower' },
  screens: null,
  split: null,
};

export type ExportPreset = { name: string; settings: ExportSettings };

const preset = (
  name: string,
  change: Partial<Omit<ExportSettings, 'size' | 'sharpen'>> & {
    size?: Partial<ExportSize>;
    sharpen?: ExportSettings['sharpen'];
  },
): ExportPreset => ({
  name,
  settings: {
    ...DEFAULT_EXPORT,
    ...change,
    size: { ...DEFAULT_EXPORT.size, ...change.size },
    sharpen: change.sharpen ?? DEFAULT_EXPORT.sharpen,
  },
});

/** The presets that come with the app; the person's own go after them. */
export const EXPORT_PRESETS: readonly ExportPreset[] = [
  preset('Full size JPEG', {}),
  preset('For email', {
    quality: 70,
    size: { fit: 'long', long: 1200 },
    sharpen: { for: 'screen', amount: 'standard' },
    metadata: 'copyright',
  }),
  preset('For the web', {
    quality: 80,
    size: { fit: 'long', long: 2048 },
    sharpen: { for: 'screen', amount: 'standard' },
    metadata: 'copyright',
  }),
  preset('Instagram', {
    quality: 90,
    size: { fit: 'box', width: 1080, height: 1350 },
    sharpen: { for: 'screen', amount: 'standard' },
    metadata: 'copyright',
  }),
  preset('For print', {
    format: 'tiff',
    ppi: 300,
    sharpen: { for: 'glossy', amount: 'standard' },
  }),
];

const FORMATS: readonly ExportFormat[] = [
  'keep',
  'jpeg',
  'png',
  'webp',
  'avif',
  'tiff',
  'pdf',
];
const FITS: readonly ExportFit[] = [
  'none',
  'box',
  'dimensions',
  'long',
  'short',
  'megapixels',
  'percent',
];
const BITS: readonly ExportBits[] = ['auto', 8, 16, 32];
const UNITS: readonly ExportUnit[] = ['px', 'in', 'cm', 'mm'];
const SHARPEN_FOR: readonly SharpenFor[] = [
  'none',
  'screen',
  'matte',
  'glossy',
];
const AMOUNTS: readonly SharpenAmount[] = ['low', 'standard', 'high'];
const METADATA: readonly ExportMetadata[] = [
  'none',
  'copyright',
  'all',
  'camera',
];
const ANCHORS = ANCHOR_OPTIONS.map((option) => option.value);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const oneOf = <T>(list: readonly T[], value: unknown, fallback: T): T =>
  list.includes(value as T) ? (value as T) : fallback;

const num = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

const text = (value: unknown, fallback: string | null, max: number) =>
  typeof value === 'string' ? value.slice(0, max) : fallback;

/**
 * The largest size a setting may ask for: Photoshop's largest document
 * (PSB, 300,000 px a side), so nothing asked is cut on the way in. What a
 * canvas makes today is less (`exportSizing` says so when it is).
 */
const MAX_ASKED_SIDE = 300_000;
/** The same in inches, centimetres or millimetres, at any resolution. */
const MAX_ASKED_LENGTH = 300_000;
const MAX_ASKED_MEGAPIXELS = (MAX_ASKED_SIDE * MAX_ASKED_SIDE) / 1e6;
const MIN_ASKED_PERCENT = 1;
const MAX_ASKED_PERCENT = 100_000;

function sizeOf(value: unknown, base: ExportSize): ExportSize {
  const given = isObject(value) ? value : {};
  const unit = oneOf(UNITS, given.unit, base.unit);
  const max = unit === 'px' ? MAX_ASKED_SIDE : MAX_ASKED_LENGTH;
  return {
    fit: oneOf(FITS, given.fit, base.fit),
    width: num(given.width, base.width, 0.01, max),
    height: num(given.height, base.height, 0.01, max),
    long: num(given.long, base.long, 0.01, max),
    short: num(given.short, base.short, 0.01, max),
    megapixels: num(
      given.megapixels,
      base.megapixels,
      0.01,
      MAX_ASKED_MEGAPIXELS,
    ),
    percent: num(
      given.percent,
      base.percent,
      MIN_ASKED_PERCENT,
      MAX_ASKED_PERCENT,
    ),
    unit,
    enlarge: typeof given.enlarge === 'boolean' ? given.enlarge : base.enlarge,
  };
}

const LOGO_ID = /^[\w-]{1,128}$/;

/** A kept logo as given; null when it isn't one. */
function keptLogoOf(value: unknown): KeptLogo | null {
  if (!isObject(value)) return null;
  const { id, width, height } = value;
  const size = (each: unknown) =>
    typeof each === 'number' && Number.isFinite(each) && each > 0;
  return typeof id === 'string' &&
    LOGO_ID.test(id) &&
    size(width) &&
    size(height)
    ? { id, width: width as number, height: height as number }
    : null;
}

function watermarkOf(value: unknown, base: Watermark | null): Watermark | null {
  if (value === null) return null;
  if (!isObject(value)) return base;
  const from = base ?? DEFAULT_WATERMARK;
  // Given as null, taken off; not given, as before.
  const picture =
    'picture' in value ? text(value.picture, null, 200) || null : from.picture;
  // An open photo given in its place takes the kept logo's.
  const logo = picture
    ? null
    : 'logo' in value
      ? keptLogoOf(value.logo)
      : (from.logo ?? null);
  // Its words and font whole (RT-139; were cut at 120 and 80 letters).
  const words =
    (typeof value.text === 'string' ? value.text : from.text)?.trim() || null;
  if (!picture && !logo && !words) return null;
  return {
    text: picture || logo ? null : words,
    picture,
    logo,
    font: (typeof value.font === 'string' && value.font) || from.font,
    color: text(value.color, from.color, 32) || from.color,
    shadow: typeof value.shadow === 'boolean' ? value.shadow : from.shadow,
    opacity: num(value.opacity, from.opacity, 0, 100),
    // A picture as wide as the photo at most (past it nothing more shows);
    // words any height, from 0.001% (RT-139; was 1–40).
    size:
      picture || logo
        ? num(value.size, from.size, 1, 100)
        : num(value.size, from.size, 0.001, Number.POSITIVE_INFINITY),
    anchor: oneOf(ANCHORS, value.anchor, from.anchor),
    inset: num(value.inset, from.inset, 0, 25),
  };
}

/**
 * Settings as given (a preset read back, an agent's partial ones) made
 * whole on top of `base`: unknown values fall back, numbers are kept in
 * range. A watermark of null is none.
 */
export function normalizeExportSettings(
  value: unknown,
  base: ExportSettings = DEFAULT_EXPORT,
): ExportSettings {
  const given = isObject(value) ? value : {};
  const sharpen = isObject(given.sharpen) ? given.sharpen : {};
  const naming = isObject(given.naming) ? given.naming : {};
  return {
    format: oneOf(FORMATS, given.format, base.format),
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
    limitKB:
      given.limitKB === null
        ? null
        : given.limitKB === undefined
          ? base.limitKB
          : Math.round(num(given.limitKB, base.limitKB ?? 500, 5, 50000)),
    colors:
      given.colors === null
        ? null
        : given.colors === undefined
          ? (base.colors ?? null)
          : Math.round(num(given.colors, base.colors ?? 256, 2, 256)),
    size: sizeOf(given.size, base.size),
    ppi: Math.round(num(given.ppi, base.ppi, 1, 2400)),
    colorSpace: oneOf(
      RGB_SPACE_IDS,
      given.colorSpace,
      base.colorSpace ?? 'srgb',
    ),
    bits: oneOf(BITS, given.bits, base.bits ?? 'auto'),
    sharpen: {
      for: oneOf(SHARPEN_FOR, sharpen.for, base.sharpen.for),
      amount: oneOf(AMOUNTS, sharpen.amount, base.sharpen.amount),
    },
    metadata: oneOf(METADATA, given.metadata, base.metadata),
    place:
      typeof given.place === 'boolean' ? given.place : (base.place ?? false),
    watermark:
      'watermark' in given
        ? watermarkOf(given.watermark, base.watermark)
        : base.watermark,
    naming: {
      template:
        text(naming.template, base.naming.template, 200)?.trim() ||
        base.naming.template,
      start: Math.round(num(naming.start, base.naming.start, 0, 1_000_000)),
      extension: oneOf<ExportNaming['extension']>(
        ['lower', 'upper'],
        naming.extension,
        base.naming.extension,
      ),
    },
    screens:
      'screens' in given ? screensOf(given.screens) : (base.screens ?? null),
    split: 'split' in given ? splitOf(given.split) : (base.split ?? null),
  };
}

/**
 * Export for Screens' scales: as far as the size in % goes (1–100,000%;
 * RT-139, was 0.1–10). Illustrator states no most.
 */
export const LEAST_SCREEN_SCALE = MIN_ASKED_PERCENT / 100;
export const MOST_SCREEN_SCALE = MAX_ASKED_PERCENT / 100;

/** A grid as given, cleaned; null for one of a single file. */
function splitOf(value: unknown): ExportSplit | null {
  if (!isObject(value)) return null;
  const count = (each: unknown) => Math.round(num(each, 1, 1, 10));
  const split = { columns: count(value.columns), rows: count(value.rows) };
  return split.columns * split.rows > 1 ? split : null;
}

/** Export for Screens' sizes as given, cleaned; null for none. */
function screensOf(value: unknown): ScreenScale[] | null {
  if (!Array.isArray(value)) return null;
  const scales = value.filter(isObject).map((each) => ({
    scale: num(each.scale, 1, LEAST_SCREEN_SCALE, MOST_SCREEN_SCALE),
    suffix: text(each.suffix, '', 40) ?? '',
    format: oneOf(FORMATS, each.format, 'png' as ExportFormat),
  }));
  return scales.length ? scales : null;
}

/**
 * The runs an export makes of each photo: one as set, or with Export for
 * Screens one for every scale, its size a share of the full size (larger
 * too) and its own format, its names ending with the suffix.
 */
export function screenRuns(
  settings: ExportSettings,
): { settings: ExportSettings; suffix: string; scale: number }[] {
  if (!settings.screens?.length) return [{ settings, suffix: '', scale: 1 }];
  return settings.screens.map(({ scale, suffix, format }) => ({
    settings: {
      ...settings,
      format,
      size: {
        ...settings.size,
        fit: 'percent',
        percent: scale * 100,
        enlarge: true,
      },
      screens: null,
    },
    suffix,
    scale,
  }));
}

type Size = { width: number; height: number };

/**
 * The size a photo of `photo` pixels exports at: as asked, the photo's
 * shape kept, never larger unless `enlarge`.
 */
export function exportSize(settings: ExportSettings, photo: Size): Size {
  return exportSizing(settings, photo).size;
}

/**
 * The size a photo exports at (`exportSize`), and `asked`, the size the
 * settings asked for, when it is larger than a canvas makes yet
 * (MAX_CANVAS a side, until the engine draws in tiles): then the file is
 * the largest a canvas makes, its shape kept, and the caller says so.
 */
export function exportSizing(
  settings: ExportSettings,
  photo: Size,
): { size: Size; asked?: Size } {
  const { size, ppi } = settings;
  const px = (value: number) => toPixels(value, size.unit, ppi) ?? value;
  const { width, height } = photo;
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  let scale = 1;
  switch (size.fit) {
    case 'none':
      return fitted(photo, 1);
    case 'box':
      scale = Math.min(px(size.width) / width, px(size.height) / height);
      break;
    case 'dimensions': {
      const [a, b] = [px(size.long), px(size.short)];
      scale = Math.min(Math.max(a, b) / long, Math.min(a, b) / short);
      break;
    }
    case 'long':
      scale = px(size.long) / long;
      break;
    case 'short':
      scale = px(size.short) / short;
      break;
    case 'megapixels':
      scale = Math.sqrt((size.megapixels * 1e6) / (width * height));
      break;
    case 'percent':
      scale = size.percent / 100;
      break;
  }
  if (!size.enlarge) scale = Math.min(1, scale);
  return fitted(photo, scale);
}

/** `photo` scaled by `scale`, kept inside a canvas; with the size asked when it was not. */
function fitted(photo: Size, scale: number): { size: Size; asked?: Size } {
  const at = (by: number) => ({
    width: Math.max(1, Math.round(photo.width * by)),
    height: Math.max(1, Math.round(photo.height * by)),
  });
  const most = MAX_CANVAS / Math.max(photo.width, photo.height);
  return scale > most
    ? { size: at(most), asked: at(scale) }
    : { size: at(scale) };
}

/**
 * Artboards (boxes in the photo's pixels) on its export `to` pixels big:
 * scaled as the picture was, across and down, so each still frames its
 * part when the export came out smaller than asked (`exportSizing`).
 */
export function exportedBoards<T extends Size & { x: number; y: number }>(
  boards: readonly T[],
  photo: Size,
  to: Size,
): T[] {
  const across = to.width / photo.width;
  const down = to.height / photo.height;
  return boards.map((board) => ({
    ...board,
    x: Math.round(board.x * across),
    y: Math.round(board.y * down),
    width: Math.max(1, Math.round(board.width * across)),
    height: Math.max(1, Math.round(board.height * down)),
  }));
}

/** Output sharpening, as Lightroom's: for a screen at its pixels, for paper at its resolution. */
/** Output sharpening's `sharpen` layer values, for the medium and resolution; null for none. */
export function sharpening(
  settings: Pick<ExportSettings, 'sharpen' | 'ppi'>,
): { amount: number; radius: number; threshold: number } | null {
  const { for: medium, amount } = settings.sharpen;
  if (medium === 'none') return null;
  const level = AMOUNTS.indexOf(amount);
  if (medium === 'screen') {
    return {
      amount: [35, 60, 90][level],
      radius: 0.5,
      threshold: 2,
    };
  }
  // A print's dots: the radius grows with the resolution, matte paper
  // softens more than glossy.
  const radius = Math.min(3, Math.max(0.5, settings.ppi / 300));
  return {
    amount: (medium === 'matte' ? [80, 120, 160] : [55, 85, 115])[level],
    radius: Math.round(radius * 10) / 10,
    threshold: 2,
  };
}

/** Each format's file type. */
export const EXPORT_MIME: Record<Exclude<ExportFormat, 'keep'>, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  avif: 'image/avif',
  tiff: 'image/tiff',
  pdf: 'image/jpeg',
};

/** The file types that carry a color profile. */
const PROFILED = ['image/jpeg', 'image/png', 'image/avif', 'image/tiff'];

/**
 * The color space an export's file is in, other than sRGB: its pixels
 * converted and its profile to embed. None for sRGB, or a type that can't
 * say which space it is in.
 */
export function exportColorSpace(
  settings: ExportSettings,
  own: FormValues | null = null,
): Exclude<RgbSpaceId, 'srgb'> | null {
  const space = settings.colorSpace ?? 'srgb';
  // A PDF's pages are in the one space it says they are.
  if (space === 'srgb' || settings.format === 'pdf') return null;
  const type =
    settings.format === 'keep'
      ? (own?.format ?? 'image/jpeg')
      : EXPORT_MIME[settings.format];
  return PROFILED.includes(type as string) ? space : null;
}

/** A layer run on the finished picture: its tool and the values that differ. */
export type ExportStep = { toolId: string; values: FormValues };

/**
 * Settings to keep (a preset, the last export's) with their picture
 * watermark, an open photo, as that logo kept on the device: what a
 * preset holds instead of a photo that may be closed.
 */
export function withKeptLogo(
  settings: ExportSettings,
  logo: KeptLogo,
): ExportSettings {
  const mark = settings.watermark;
  if (!mark?.picture) return settings;
  return { ...settings, watermark: { ...mark, picture: null, logo } };
}

/** Where a picture watermark goes: its box on the exported picture, 0–1. */
export function watermarkBox(
  mark: Watermark,
  out: Size,
  pictureAspect: number,
): { x: number; y: number; width: number; height: number; rotation: 0 } {
  const width = Math.min(1, mark.size / 100);
  const height = Math.min(
    1,
    (width * out.width) / Math.max(1e-6, pictureAspect) / out.height,
  );
  const short = Math.min(out.width, out.height);
  const insetX = ((mark.inset / 100) * short) / out.width;
  const insetY = ((mark.inset / 100) * short) / out.height;
  const [row, column] = anchorCell(mark.anchor);
  const along = (cell: number, inset: number, size: number) =>
    cell === 0 ? inset : cell === 2 ? 1 - inset - size : (1 - size) / 2;
  return {
    x: along(column, insetX, width),
    y: along(row, insetY, height),
    width,
    height,
    rotation: 0,
  };
}

/** The row and column (0–2) of an anchor. */
export function anchorCell(anchor: Anchor): [number, number] {
  const index = ANCHORS.indexOf(anchor);
  return [Math.floor(index / 3), index % 3];
}

/**
 * The layers that make a photo's export from its finished picture, in the
 * order the engine runs them: the size, output sharpening, the watermark,
 * then the file. `own` is the file the photo's layers chose (for format
 * `keep`); `pictureAspect` is a picture watermark's width over height (a
 * kept logo's is its own). A kept logo is drawn from the render's asset
 * by its id: the caller hands its file over first.
 */
export function exportSteps(
  settings: ExportSettings,
  photo: Size,
  {
    own = null,
    pictureAspect = 1,
  }: { own?: FormValues | null; pictureAspect?: number } = {},
): ExportStep[] {
  const steps: ExportStep[] = [];
  const out = exportSize(settings, photo);
  if (out.width !== photo.width || out.height !== photo.height) {
    steps.push({
      toolId: 'layer:resize',
      values: {
        mode: 'exact',
        width: out.width,
        height: out.height,
        fill: 'stretch',
        enlarge: true,
      },
    });
  }
  const sharpen = sharpening(settings);
  if (sharpen) steps.push({ toolId: 'layer:sharpen', values: sharpen });
  const mark = settings.watermark;
  if (mark?.logo) {
    // The kept file, the render's asset by its id: its own shape.
    steps.push({
      toolId: 'layer:bitmap',
      values: {
        asset: mark.logo.id,
        placement: watermarkBox(mark, out, mark.logo.width / mark.logo.height),
        opacity: mark.opacity,
      },
    });
  } else if (mark?.picture) {
    steps.push({
      toolId: 'layer:image',
      values: {
        photos: [mark.picture],
        placement: watermarkBox(mark, out, pictureAspect),
        fit: 'contain',
        opacity: mark.opacity,
      },
    });
  } else if (mark?.text) {
    steps.push({
      toolId: 'layer:text',
      values: {
        text: mark.text,
        font: mark.font,
        weight: 400,
        color: mark.color,
        shadow: mark.shadow,
        position: mark.anchor,
        size: mark.size,
        margin: mark.inset,
        opacity: mark.opacity,
      },
    });
  }
  // Another color space: the numbers last, so the watermark is in it too.
  const space = exportColorSpace(settings, own);
  if (space) steps.push({ toolId: 'layer:convert-profile', values: { space } });
  const lossy = settings.format !== 'png' && settings.format !== 'tiff';
  const file: FormValues = {
    ...(settings.format === 'keep'
      ? {
          mode: 'quality',
          ...(own ?? { format: 'image/jpeg', quality: settings.quality }),
        }
      : {
          mode: 'quality',
          format: EXPORT_MIME[settings.format],
          quality: settings.quality,
        }),
    // Auto: as the photo's own file has it, else the original's.
    // In few colors a PNG is 8 bits, whatever was asked.
    ...(settings.format === 'png' && settings.colors !== null
      ? { png8: true, colors: settings.colors }
      : settings.bits !== 'auto'
        ? { depth: settings.bits }
        : {}),
    // The file says the space the numbers were put in.
    ...(space ? { profile: space } : {}),
  };
  steps.push({
    toolId: 'layer:encode',
    values:
      settings.limitKB !== null && lossy
        ? { ...file, mode: 'size', targetKB: settings.limitKB, shrink: true }
        : file,
  });
  return steps;
}

/** What goes in the file of what the person wrote, for `metadata`. */
export function exportedInfo(
  info: PhotoInfo | undefined,
  metadata: ExportMetadata,
): PhotoInfo | undefined {
  if (!info || metadata === 'none') return undefined;
  if (metadata !== 'copyright') return info;
  const { creator, copyright } = info;
  return { ...NO_INFO, creator, copyright };
}

/** What the photos of one file (a PDF of them) all say: what one says of itself alone is left out. */
export function infoOfAll(
  infos: readonly (PhotoInfo | undefined)[],
): PhotoInfo | undefined {
  if (infos.length === 1) return infos[0];
  const { texts, keywords } = sharedInfo(
    infos.map((info = NO_INFO) => ({ info })),
  );
  return {
    ...NO_INFO,
    title: texts.title.value,
    caption: texts.caption.value,
    creator: texts.creator.value,
    copyright: texts.copyright.value,
    keywords: keywords
      .filter(({ count }) => count === infos.length)
      .map(({ name }) => name),
  };
}

/** How and where a photo was taken, as a file of it says. */
export type ExportedShot = Pick<
  FileMetadata,
  | 'camera'
  | 'lens'
  | 'focalLength'
  | 'focal35'
  | 'iso'
  | 'shutter'
  | 'aperture'
  | 'taken'
> & { place?: GeoPoint };

/** What goes in the file of how it was taken: what the person says of when and where goes over what its file says. */
export function exportedShot(
  info: PhotoInfo | undefined,
  file: FileMetadata | null,
  { metadata, place }: Pick<ExportSettings, 'metadata' | 'place'>,
): ExportedShot {
  const where =
    place && metadata !== 'none' ? (info?.location ?? file?.gps) : undefined;
  const taken = info?.taken ?? file?.taken;
  return {
    ...(metadata === 'camera'
      ? {
          camera: file?.camera,
          lens: file?.lens,
          focalLength: file?.focalLength,
          focal35: file?.focal35,
          iso: file?.iso,
          shutter: file?.shutter,
          aperture: file?.aperture,
          taken,
        }
      : {}),
    ...(where ? { place: where } : {}),
  };
}

/** What a file's name can be made of. */
export type NameFacts = {
  /** The photo's name, without its extension. */
  name: string;
  info?: PhotoInfo;
  file?: FileMetadata | null;
  width: number;
  height: number;
  /** Today, as YYYY-MM-DD. */
  today: string;
};

/** Characters no system takes in a file name. */
const UNSAFE = /[/\\:*?"<>|]+/g;

/** The name without control characters, which no file name takes either. */
const printable = (name: string) =>
  [...name].filter((char) => char.charCodeAt(0) >= 0x20).join('');

/**
 * A file's name (without its extension) from the template: the `index`th
 * file (from 0) of the export. Empty tokens drop out; what is left is made
 * safe for any system, and is the photo's name when nothing is.
 */
export function exportFileName(
  naming: ExportNaming,
  facts: NameFacts,
  index: number,
): string {
  const made = filledTemplate(naming.template, facts, naming.start + index);
  const safe = printable(made)
    .replace(UNSAFE, '-')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.]+$/g, '');
  // Whole here; the file is cut to fit by bytes when it is named (RT-163).
  return safe || printable(facts.name).replace(UNSAFE, '-') || 'Photo';
}

/**
 * A template's tokens filled from the facts (`n` the number {n} is):
 * {name} {n} {n:3} {date} {taken} {title} {caption} {rating} {camera}
 * {width} {height}; an empty one drops out, an unknown one stays as written.
 */
export function filledTemplate(
  template: string,
  facts: NameFacts,
  n: number,
): string {
  const values: Record<string, string> = {
    name: facts.name,
    date: facts.today,
    taken: (facts.info?.taken ?? facts.file?.taken)?.slice(0, 10) ?? '',
    title: facts.info?.title ?? '',
    caption: facts.info?.caption ?? '',
    rating: facts.info?.rating ? String(facts.info.rating) : '',
    camera: facts.file?.camera ?? '',
    width: String(facts.width),
    height: String(facts.height),
  };
  return template.replace(
    /\{(\w+)(?::(\d{1,2}))?\}/g,
    (whole, token: string, pad?: string) => {
      if (token === 'n') return String(n).padStart(Number(pad ?? 0), '0');
      return token in values ? values[token] : whole;
    },
  );
}

/** A file's extension, in the case asked for. */
export const exportExtension = (extension: string, naming: ExportNaming) =>
  naming.extension === 'upper' ? extension.toUpperCase() : extension;
