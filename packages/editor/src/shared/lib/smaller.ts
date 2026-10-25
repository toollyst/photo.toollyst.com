import {
  PDF_MAX_PAGE_SIDE,
  photoPageScale,
  plainText,
  type Size,
} from '@photo/engine';

import { deviceTitle } from '../host';
import { msg, type Translate, translate } from '../i18n';

/*
 * A file that came out smaller than asked is never a surprise: it says so,
 * in English for an agent (`note`) and in the person's language for a
 * toast (`said`). What waits for the engine to draw in tiles is said here.
 */

/**
 * How a file isn't quite as asked (most often: smaller, and why), for an
 * agent and for the person.
 */
export type Smaller = { note: string; said: string };

/** Both ways of saying it: the person's language, and English for an agent. */
const both = (say: (t: Translate) => string): Smaller => ({
  note: say(plainText),
  said: say(translate),
});

/**
 * The file layer's own note (a size limit that shrank the picture or
 * wasn't reached, a format this device can't save): written in English by
 * the render worker, so said as it is.
 */
export const fileLayerSaid = (note: string): Smaller => ({
  note,
  said: note,
});

const PDFX_PAGE = msg(
  'A PDF/X page is at most {most} inches a side, so this {askedWidth} × {askedHeight} in page is drawn at {width} × {height} in. Its pixels are all there; a plain PDF keeps its size.',
);

const inches = (points: number) => Math.round((points / 72) * 10) / 10;

/**
 * A PDF/X page of a `width` × `height` px picture at `ppi`: smaller than
 * its size when that is past 200 inches a side (PDF/X has no larger unit,
 * so the page is drawn in reach); undefined when it is its size.
 */
export function pdfxPageSmaller(page: Size, ppi?: number): Smaller | undefined {
  const own = photoPageScale(page.width, page.height, ppi);
  const kept = photoPageScale(page.width, page.height, ppi, true);
  if (kept >= own) return undefined;
  return both((t) =>
    t(PDFX_PAGE, {
      most: inches(PDF_MAX_PAGE_SIDE),
      askedWidth: inches(page.width * own),
      askedHeight: inches(page.height * own),
      width: inches(page.width * kept),
      height: inches(page.height * kept),
    }),
  );
}

const VIDEO = msg(
  'The video is {width} × {height} px: {device} makes videos up to that size, not the {askedWidth} × {askedHeight} px asked.',
);

/** A video made smaller than asked, as large as this device's encoder makes one. */
export const videoSmaller = (asked: Size, made: Size): Smaller =>
  both((t) =>
    t(VIDEO, {
      width: made.width,
      height: made.height,
      device: t(deviceTitle()),
      askedWidth: asked.width,
      askedHeight: asked.height,
    }),
  );

const PRINT = msg(
  'The pages are at {ppi} ppi, not the {asked} ppi asked: a page is at most {most} px a side for now, so its paper size is kept.',
);

/** Pages printed at a lower resolution than asked, to stay within a canvas. */
export const printSmaller = (asked: number, ppi: number, most: number) =>
  both((t) =>
    t(PRINT, { ppi: Math.floor(ppi), asked: Math.round(asked), most }),
  );

const CANVAS = msg(
  'The canvas is {width} × {height} px, as large as one is for now, not the {askedWidth} × {askedHeight} px asked.',
);

/** A canvas made as large as one is yet, smaller than asked. */
export const canvasSmaller = (asked: Size, made: Size) =>
  both((t) =>
    t(CANVAS, {
      width: made.width,
      height: made.height,
      askedWidth: asked.width,
      askedHeight: asked.height,
    }),
  );

const SIXTEEN_BIT_CUT = msg(
  'A 16-bit file holds 0–1 a sample, so light brighter than white and colors outside sRGB are cut to its edge. 32 bits keep them.',
);

/** A 16-bit file of a picture with values past 0–1, which it cuts. */
export const sixteenBitCut = (): Smaller => both((t) => t(SIXTEEN_BIT_CUT));
