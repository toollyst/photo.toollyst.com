import type { By } from '@photo/editor';
import type { EdgeView, Size } from '@photo/engine';

/*
 * Where a canvas over the picture goes. The stage lays the picture out
 * between the screen's pixels, and the browser puts it on whole ones: from
 * the nearest to where it begins to the nearest to where it ends. A canvas
 * over it is over what shows of it and a whole number of pixels past that
 * on every side, so it is rounded as the picture is, and it has as many
 * pixels as that is on the screen: what is drawn on it lies on the picture
 * as it shows, and on the screen's pixels one to one.
 */

/** How thick a line along what is drawn is, in CSS px. */
const LINE = 2;
/** No more room than this is looked for, in CSS px. */
const MOST_ROOM = 16;
/** A browser lays out by 1/64 px and cuts off what is a hair less: less than half of that. */
const HAIR = 1 / 1024;
/** Farther past the picture than a canvas over it goes, in CSS px. */
const PAST = 2 * MOST_ROOM;

type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

/** Where the picture and the stage are on the screen, in CSS px. */
export type Geometry = { picture: Box; stage: Box; ratio: number };

/** Where a canvas is: over what of the picture, as shares of its box, and how far past that, in CSS px. */
export type Place = Box & { room: number };

export type PlacedView = { edge: EdgeView; ratio: number; place: Place };

/** Room for the line along the picture's edge: whole CSS px that are whole pixels of the screen. */
function roomAt(ratio: number): number {
  for (let room = LINE; room <= MOST_ROOM; room++) {
    const pixels = room * ratio;
    if (Math.abs(pixels - Math.round(pixels)) < 0.001) return room;
  }
  return Math.ceil(LINE * ratio) / ratio;
}

/**
 * The pixel of the screen the browser puts a place on, of the page in CSS
 * px: the later of two as near, though read from the page it is a hair less.
 */
const pixelAt = (at: number, ratio: number) => Math.round(at * ratio + HAIR);

/** One axis: `start`, `long` of the picture on the screen; `pixels`: how many of its own that is. */
function along(
  [start, long]: readonly [number, number],
  [from, room]: readonly [number, number],
  pixels: number,
  ratio: number,
  past: number,
) {
  /** What of it is before the stage, and what is on it. */
  const cut = Math.max(0, from - start);
  const shown = Math.min(long, from + room - start) - cut;
  if (!(shown > 0)) return null;
  const first = pixelAt(start + cut, ratio);
  const last = pixelAt(start + cut + shown, ratio);
  const count = Math.max(1, last - first);
  const own = (long * ratio) / pixels;
  const stretched = (own * count) / (shown * ratio);
  // A pixel of its own to one of the screen's stays that.
  const scale = own >= 1 ? Math.max(1, stretched) : stretched;
  return {
    count: count + 2 * past,
    start: past - (cut / long) * pixels * scale,
    scale,
    cut: cut / long,
    share: shown / long,
  };
}

/** The part of a picture on the stage, for a canvas of the screen's own pixels; null with none of it there. */
export function placedView(
  { picture, stage, ratio }: Geometry,
  size: Size,
  by?: By,
): PlacedView | null {
  const room = roomAt(ratio);
  const past = Math.round(room * ratio);
  const x = along(
    [picture.left, picture.width],
    [stage.left, stage.width],
    size.width,
    ratio,
    past,
  );
  const y = along(
    [picture.top, picture.height],
    [stage.top, stage.height],
    size.height,
    ratio,
    past,
  );
  if (!x || !y) return null;
  return {
    ratio,
    edge: {
      width: x.count,
      height: y.count,
      left: x.start,
      top: y.start,
      scaleX: x.scale,
      scaleY: y.scale,
      line: Math.max(2, 2 * Math.round((LINE * ratio) / 2)),
      by,
    },
    place: {
      left: x.cut,
      top: y.cut,
      width: x.share,
      height: y.share,
      room,
    },
  };
}

const css = (share: number, px: number) => `calc(${share * 100}% + ${px}px)`;

/** The place in the picture's box, in CSS: with it as it moves and is sized. */
export function styleOf({ left, top, width, height, room }: Place) {
  const start = (share: number) => css(share, share ? HAIR - room : -room);
  const long = (share: number) => css(share, 2 * room + HAIR);
  return {
    left: start(left),
    top: start(top),
    width: long(width),
    height: long(height),
  };
}

/**
 * All of the picture's box but the pixels a canvas over it is on, as a clip
 * path; `over`: where that is laid out now, in CSS px. The two meet between
 * two pixels of the screen: none of the picture is bare there, and none is
 * under both, twice as covered where they let it through. It is for where
 * the picture is now: moved, it may be elsewhere between the pixels.
 */
export function roundOf(over: Edges, picture: Box, ratio: number): string {
  // To so many places: the same text while the two move by whole pixels.
  const share = (at: number, start: number, long: number) =>
    css(Number(((pixelAt(at, ratio) / ratio - start) / long).toFixed(9)), 0);
  const x = (at: number) => share(at, picture.left, picture.width);
  const y = (at: number) => share(at, picture.top, picture.height);
  const round = (x0: string, y0: string, x1: string, y1: string) =>
    [
      `${x0} ${y0}`,
      `${x1} ${y0}`,
      `${x1} ${y1}`,
      `${x0} ${y1}`,
      `${x0} ${y0}`,
    ].join(', ');
  // Past the picture: cut where that ends, its last pixel would be cut in two.
  const [far, end] = [css(0, -PAST), css(1, PAST)];
  return `polygon(evenodd, ${round(far, far, end, end)}, ${round(
    x(over.left),
    y(over.top),
    x(over.right),
    y(over.bottom),
  )})`;
}
