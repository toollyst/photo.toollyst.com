import { MAX_CANVAS, MAX_DURATION } from '@photo/engine';

import {
  type Anchor,
  anchorCell,
  type ExportStep,
  filledTemplate,
} from './export-settings';
import {
  borderSteps,
  type PrintPhoto,
  placeInCell,
  placementOf,
  type TypeStyle,
  typeStyleOf,
  words,
} from './print';

/*
 * Lightroom's Slideshow module as settings: slides of a size (a video's
 * frame), each photo fitted (or filling) inside margins over a color or a
 * photo behind them all, with a stroke border and text overlays (an
 * identity plate, a caption: templates, as file names have); a title
 * slide to start and to end; how long each slide shows and how long one
 * fades into the next. Pure: each slide comes out as the engine's layers
 * on a blank slide (as Print's pages), and the timeline says which slides
 * show at a moment and how far one has faded into the next. The editor
 * draws the slides and saves them as a video, or one PDF a page a slide.
 */

/** Words on every photo's slide, at a place inside the margins. */
export type SlideText = TypeStyle & {
  /** A template (`filledTemplate`) or plain words. */
  text: string;
  /** % of the slide's height. */
  size: number;
  color: string;
  anchor: Anchor;
};

/** A slide of a color with words in its middle, before or after the photos. */
export type TitleSlide = TypeStyle & {
  color: string;
  text: string;
  textColor: string;
};

export type SlideshowSettings = {
  /** The slide (the video's frame), in pixels. */
  size: { width: number; height: number };
  /** Around each photo, % of the slide's shorter side. */
  margins: { top: number; right: number; bottom: number; left: number };
  /** `fill`: the photo covers its room, cut to it (Zoom to Fill Frame). */
  fit: 'fit' | 'fill';
  /** A line round each photo, its width % of the slide's shorter side. */
  border: { width: number; color: string } | null;
  background: string;
  /** A photo behind every slide, covering it (Background Image), and how much of it shows (0–100). */
  backdrop: { photo: string; opacity: number } | null;
  texts: SlideText[];
  intro: TitleSlide | null;
  ending: TitleSlide | null;
  /** Seconds each slide shows. */
  slide: number;
  /** Seconds one slide fades into the next. */
  fade: number;
  format: 'video' | 'pdf';
  /** A video's frames a second. */
  fps: number;
  /** 1–100: a video's bit rate, a PDF's JPEG quality. */
  quality: number;
  /** 0–100: how loud its music plays, when a video has music. */
  musicVolume: number;
  /** Each slide as long as makes the slideshow last as long as its music (Fit to Music). */
  fitToMusic: boolean;
};

export const DEFAULT_SLIDESHOW: SlideshowSettings = {
  size: { width: 1920, height: 1080 },
  margins: { top: 5, right: 5, bottom: 5, left: 5 },
  fit: 'fit',
  border: null,
  background: '#000000',
  backdrop: null,
  texts: [],
  intro: null,
  ending: null,
  slide: 4,
  fade: 1,
  format: 'video',
  fps: 30,
  quality: 80,
  musicVolume: 100,
  fitToMusic: false,
};

export type SlideshowTemplate = { name: string; settings: SlideshowSettings };

const template = (
  name: string,
  change: Partial<SlideshowSettings>,
): SlideshowTemplate => ({
  name,
  settings: { ...DEFAULT_SLIDESHOW, ...change },
});

/** Lightroom's templates, ours to start from. */
export const SLIDESHOW_TEMPLATES: readonly SlideshowTemplate[] = [
  template('Default', {
    background: '#3a3a3a',
    border: { width: 0.3, color: '#ffffff' },
    texts: [{ text: '{title}', size: 3, color: '#dddddd', anchor: 'top-left' }],
  }),
  template('Caption and rating', {
    background: '#1f1f1f',
    margins: { top: 10, right: 5, bottom: 10, left: 5 },
    texts: [
      { text: '{rating}', size: 3, color: '#ffffff', anchor: 'top' },
      { text: '{caption}', size: 3, color: '#ffffff', anchor: 'bottom' },
    ],
  }),
  template('Crop to fill', {
    fit: 'fill',
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
  }),
  template('Simple', {}),
  template('Widescreen', {
    margins: { top: 0, right: 0, bottom: 0, left: 0 },
    texts: [{ text: '{name}', size: 2.5, color: '#bbbbbb', anchor: 'bottom' }],
  }),
];

/**
 * The longest side a slide may be: what a canvas makes yet (MAX_CANVAS,
 * until the engine draws in tiles). Past 4K, a video comes out as large
 * as the device's encoder makes one, and says so (Lightroom's goes to
 * 1080p).
 */
const MAX_SIDE = MAX_CANVAS;

/** The shortest a slide shows, in seconds. */
export const MIN_SLIDE = 0.1;
/**
 * The longest a slide shows, in seconds: as long as a video on the
 * timeline goes (10 hours; RT-139, was 60 seconds, which Fit to Music
 * also stopped at, so long music outran the slides).
 */
export const MAX_SLIDE = MAX_DURATION;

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

const even = (value: number) => Math.round(value / 2) * 2;

const textValue = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value : fallback;

function titleOf(value: unknown, base: TitleSlide | null): TitleSlide | null {
  if (value === null) return null;
  if (!isObject(value)) return base;
  const from = base ?? { color: '#000000', text: '', textColor: '#ffffff' };
  return {
    ...typeStyleOf(value, from),
    color: color(value.color, from.color),
    text: textValue(value.text, from.text),
    textColor: color(value.textColor, from.textColor),
  };
}

/**
 * Settings as given (a template, an agent's partial ones) made whole on
 * top of `base`: unknown values fall back, numbers are kept in range.
 */
export function normalizeSlideshowSettings(
  value: unknown,
  base: SlideshowSettings = DEFAULT_SLIDESHOW,
): SlideshowSettings {
  const given = isObject(value) ? value : {};
  const size = isObject(given.size) ? given.size : {};
  const margins = isObject(given.margins) ? given.margins : {};
  const margin = (v: unknown, fallback: number) => num(v, fallback, 0, 40);
  const border = given.border;
  const backdrop = given.backdrop;
  return {
    // Even sides: a video's colors are kept for every two pixels.
    size: {
      width: even(num(size.width, base.size.width, 16, MAX_SIDE)),
      height: even(num(size.height, base.size.height, 16, MAX_SIDE)),
    },
    margins: {
      top: margin(margins.top, base.margins.top),
      right: margin(margins.right, base.margins.right),
      bottom: margin(margins.bottom, base.margins.bottom),
      left: margin(margins.left, base.margins.left),
    },
    fit: oneOf(['fit', 'fill'] as const, given.fit, base.fit),
    border:
      border === null
        ? null
        : isObject(border)
          ? {
              width: num(border.width, base.border?.width ?? 0.3, 0.05, 10),
              color: color(border.color, base.border?.color ?? '#ffffff'),
            }
          : base.border,
    background: color(given.background, base.background),
    backdrop:
      backdrop === null
        ? null
        : isObject(backdrop) && typeof backdrop.photo === 'string'
          ? {
              photo: backdrop.photo,
              opacity: num(
                backdrop.opacity,
                base.backdrop?.opacity ?? 30,
                0,
                100,
              ),
            }
          : base.backdrop,
    texts: Array.isArray(given.texts)
      ? given.texts
          .filter(isObject)
          .map((text) => ({
            ...typeStyleOf(text),
            text: textValue(text.text, ''),
            // % of the slide's height, from 0.001 with no most (RT-139;
            // was 0.5–30): as Photoshop's type, any size.
            size: num(text.size, 3, 0.001, Number.POSITIVE_INFINITY),
            color: color(text.color, '#ffffff'),
            anchor: oneOf(ANCHORS, text.anchor, 'bottom'),
          }))
          .filter((text) => text.text.trim())
      : base.texts,
    intro: titleOf(given.intro, base.intro),
    ending: titleOf(given.ending, base.ending),
    slide: num(given.slide, base.slide, MIN_SLIDE, MAX_SLIDE),
    fade: num(given.fade, base.fade, 0, 10),
    format: oneOf(['video', 'pdf'] as const, given.format, base.format),
    fps: Math.round(num(given.fps, base.fps, 1, 60)),
    quality: Math.round(num(given.quality, base.quality, 1, 100)),
    musicVolume: Math.round(num(given.musicVolume, base.musicVolume, 0, 100)),
    fitToMusic:
      typeof given.fitToMusic === 'boolean'
        ? given.fitToMusic
        : base.fitToMusic,
  };
}

type Box = { x: number; y: number; width: number; height: number };

/** A slide: its pixels, its background, what is on it as layers, and whose it is. */
export type Slide = {
  width: number;
  height: number;
  background: string;
  steps: ExportStep[];
  /** The photo on it (an index into the photos); null on a title slide. */
  photo: number | null;
};

/** Words in a band of a box at an anchor's row, aligned to its column. */
function anchored(
  text: string,
  inside: Box,
  page: { width: number; height: number; ppi: number },
  {
    size,
    color: tint,
    anchor,
    ...style
  }: Pick<SlideText, 'size' | 'color' | 'anchor'> & TypeStyle,
): ExportStep {
  // At 72 pixels an inch a point is a pixel.
  const points = (size / 100) * page.height;
  const band = points * 1.5;
  const [row, column] = anchorCell(anchor);
  const y =
    row === 0
      ? inside.y
      : row === 2
        ? inside.y + inside.height - band
        : inside.y + (inside.height - band) / 2;
  return words(
    text,
    { x: inside.x, y, width: inside.width, height: band },
    page,
    { ...typeStyleOf(style), size: points, color: tint },
    column === 0 ? 'left' : column === 2 ? 'right' : 'center',
  );
}

/**
 * The slides a slideshow makes of `photos`, in order: the intro title, a
 * slide a photo, the ending title. Empty when there are no photos.
 */
export function slideshowSlides(
  settings: SlideshowSettings,
  photos: readonly PrintPhoto[],
): Slide[] {
  if (!photos.length) return [];
  const { width, height } = settings.size;
  const page = { width, height, ppi: 72 };
  const short = Math.min(width, height);
  const share = (value: number) => (value / 100) * short;
  const inside: Box = {
    x: share(settings.margins.left),
    y: share(settings.margins.top),
    width: width - share(settings.margins.left) - share(settings.margins.right),
    height:
      height - share(settings.margins.top) - share(settings.margins.bottom),
  };
  const behind: ExportStep[] = settings.backdrop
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
  const title = (slide: TitleSlide): Slide => ({
    width,
    height,
    background: slide.color,
    photo: null,
    steps: slide.text.trim()
      ? [
          anchored(slide.text, { x: 0, y: 0, width, height }, page, {
            ...slide,
            size: 6,
            color: slide.textColor,
            anchor: 'center',
          }),
        ]
      : [],
  });
  const slides: Slide[] = [];
  if (settings.intro) slides.push(title(settings.intro));
  for (const [index, photo] of photos.entries()) {
    const steps: ExportStep[] = [...behind];
    if (inside.width > 0 && inside.height > 0) {
      const { box } = placeInCell(inside, photo.size, {
        fit: settings.fit,
        rotate: false,
      });
      steps.push({
        toolId: 'layer:image',
        values: {
          photos: [photo.id],
          placement: placementOf(box, page),
          fit: settings.fit === 'fill' ? 'cover' : 'stretch',
        },
      });
      if (settings.border) {
        steps.push(
          ...borderSteps(
            box,
            Math.max(1, share(settings.border.width)),
            settings.border.color,
            page,
          ),
        );
      }
    }
    for (const text of settings.texts) {
      const filled = filledTemplate(text.text, photo.facts, index + 1).trim();
      if (filled) steps.push(anchored(filled, inside, page, text));
    }
    slides.push({
      width,
      height,
      background: settings.background,
      photo: index,
      steps,
    });
  }
  if (settings.ending) slides.push(title(settings.ending));
  return slides;
}

/** How long a slideshow of `count` slides plays, in seconds: each slide, and a fade between each two. */
export const slideshowLength = (
  { slide, fade }: Pick<SlideshowSettings, 'slide' | 'fade'>,
  count: number,
) => (count > 0 ? count * slide + (count - 1) * fade : 0);

/**
 * Lightroom's Fit to Music: the settings with each slide as long as makes
 * `count` slides (their fades kept) last `seconds`, as far as a slide may
 * be (`MIN_SLIDE`–`MAX_SLIDE`); as they are when Fit to Music is off.
 */
export function fittedToMusic(
  settings: SlideshowSettings,
  count: number,
  seconds: number,
): SlideshowSettings {
  if (!settings.fitToMusic || count <= 0 || !(seconds > 0)) return settings;
  const slide = (seconds - (count - 1) * settings.fade) / count;
  return {
    ...settings,
    slide: Math.min(
      MAX_SLIDE,
      Math.max(MIN_SLIDE, Math.round(slide * 1000) / 1000),
    ),
  };
}

/**
 * What shows `at` seconds into a slideshow of `count` slides: a slide, and
 * while it fades into the next, that one and how far (0–1). The last slide
 * holds to the end.
 */
export function slideAt(
  { slide, fade }: Pick<SlideshowSettings, 'slide' | 'fade'>,
  count: number,
  at: number,
): { from: number; to: number | null; mix: number } {
  if (count <= 0) return { from: 0, to: null, mix: 0 };
  const step = slide + fade;
  const index = Math.max(0, Math.min(count - 1, Math.floor(at / step)));
  const into = at - index * step;
  if (index === count - 1 || into < slide || fade <= 0) {
    return { from: index, to: null, mix: 0 };
  }
  return {
    from: index,
    to: index + 1,
    mix: Math.min(1, (into - slide) / fade),
  };
}
