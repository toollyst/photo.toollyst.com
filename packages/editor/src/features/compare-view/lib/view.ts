import type { Size } from '@photo/engine';

import {
  flatBounds,
  flatPoint,
  flatWay,
  roundTurned,
  saidTurn,
  UPRIGHT,
  type ViewTurn,
} from '../../../shared/lib/stage-turn';

/**
 * How the stage shows the picture: fitted (`zoom` null), or at `zoom` CSS
 * pixels per image pixel with `center` (0–1 units of the picture) in the
 * middle of the stage. Every overlay sits in the box this makes, so zooming
 * and panning move them all together. In CSS pixels, so it is as large
 * wherever the window goes; the zoom a person reads and steps through is of
 * the screen's own (`screenZoom`).
 */
export type StageView = {
  zoom: number | null;
  center: { x: number; y: number };
} & Partial<ViewTurn>;

/** How a view is turned: round its center, in the middle of the area. */
export const turnOf = ({ turn = 0, flipped = false }: StageView): ViewTurn =>
  turn || flipped ? { turn, flipped } : UPRIGHT;

export const FIT_VIEW: StageView = { zoom: null, center: { x: 0.5, y: 0.5 } };

/** Where the picture is drawn on the stage, in CSS pixels of the stage. */
export type StageBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/** The part of the stage pictures are fitted into: inside its padding. */
export type StageArea = StageBox;

const MIN_ZOOM = 0.02;
/** Photoshop's most, 12,800%. */
const MAX_ZOOM = 128;

/** The steps ⌘+ and ⌘− go through, as in Photoshop. */
export const ZOOM_LEVELS = [
  0.02, 0.03, 0.05, 0.0625, 0.0833, 0.125, 0.1667, 0.25, 0.3333, 0.5, 0.6667, 1,
  1.5, 2, 3, 4, 5, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128,
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Two zooms this near are one: what a division and a multiplication leave of it. */
const SAME_ZOOM = 1e-6;

/**
 * The zoom of a picture shown at `scale` CSS pixels a pixel, on a screen of
 * `ratio` pixels to a CSS pixel: how many of its pixels one of the picture's
 * takes, 1 at 100 %. All that goes by the zoom reads it here, so at 100 %
 * it is 1 and not a hair less.
 */
export function screenZoom(scale: number, ratio: number): number {
  const zoom = scale * ratio;
  return (
    ZOOM_LEVELS.find((level) => Math.abs(zoom / level - 1) < SAME_ZOOM) ?? zoom
  );
}

/** The scale that fits the picture in the area, never past its own size. */
const fitScale = (area: Size, image: Size) =>
  image.width && image.height
    ? Math.min(area.width / image.width, area.height / image.height, 1)
    : 1;

/** CSS pixels per image pixel for a view. */
export const scaleOf = (view: StageView, area: Size, image: Size) =>
  view.zoom ?? fitScale(area, roundTurned(image, turnOf(view)));

const middleOf = (area: StageArea) => ({
  x: area.left + area.width / 2,
  y: area.top + area.height / 2,
});

/** The area in the picture's own directions: all of it, round the same middle. */
const flatArea = (view: StageView, area: StageArea): StageArea =>
  view.turn ? flatBounds(area, middleOf(area), turnOf(view)) : area;

/** The next level up (`by` 1) or down (−1) from a zoom of the screen. */
export function nextZoom(zoom: number, by: 1 | -1) {
  const levels = by > 0 ? ZOOM_LEVELS : [...ZOOM_LEVELS].reverse();
  return (
    levels.find((level) =>
      by > 0 ? level > zoom * 1.001 : level < zoom / 1.001,
    ) ?? (by > 0 ? MAX_ZOOM : MIN_ZOOM)
  );
}

/**
 * How far a picture that fits may move off the middle, in stage pixels: a
 * little, so what floats over it (the dock, a bar) can be moved off it. It
 * is not a free canvas, and never more than a quarter of the room.
 */
export const SLACK = 96;

/**
 * How far the picture may move off the middle of the area on one axis: the
 * slack while it fits; while it is larger, until the area's middle reaches
 * its edge.
 */
const reachOf = (room: number, size: number, least = room) =>
  Math.max(Math.min(SLACK, room / 4), size > least ? size / 2 : 0);

/** Turned, a side as long as the area's shorter one may be past it. */
const leastOf = (view: StageView, { width, height }: Size) =>
  view.turn ? Math.min(width, height) : undefined;

/**
 * Where the picture is drawn: `center` (its point in the middle of the
 * area) puts it, within reach of the middle on each axis. A fitted view
 * keeps its center too, so a picture that fits can move a little.
 */
export function boxOf(view: StageView, area: StageArea, image: Size): StageBox {
  const scale = scaleOf(view, area, image);
  const width = image.width * scale;
  const height = image.height * scale;
  const least = leastOf(view, area);
  const axis = (start: number, room: number, size: number, center: number) => {
    const middle = start + (room - size) / 2;
    const reach = reachOf(room, size, least);
    return clamp(
      start + room / 2 - center * size,
      middle - reach,
      middle + reach,
    );
  };
  const flat = flatArea(view, area);
  return {
    left: axis(flat.left, flat.width, width, view.center.x),
    top: axis(flat.top, flat.height, height, view.center.y),
    width,
    height,
  };
}

/** The view, its center within reach of the middle. */
function settled(view: StageView, area: StageArea, image: Size): StageView {
  const scale = scaleOf(view, area, image);
  const least = leastOf(view, area);
  const flat = flatArea(view, area);
  const axis = (room: number, size: number, center: number) => {
    if (!size) return 0.5;
    const reach = reachOf(room, size, least) / size;
    return clamp(center, 0.5 - reach, 0.5 + reach);
  };
  return {
    ...view,
    center: {
      x: axis(flat.width, image.width * scale, view.center.x),
      y: axis(flat.height, image.height * scale, view.center.y),
    },
  };
}

/**
 * Zooms to `scale` CSS pixels a pixel, as far as the zoom of a screen of
 * `ratio` goes, keeping the picture's point under `at` (stage pixels) where
 * it is, as a pinch or ⌘-scroll does. Without `at`, about the middle.
 */
export function zoomAt(
  view: StageView,
  scale: number,
  area: StageArea,
  image: Size,
  at?: { x: number; y: number },
  ratio = 1,
): StageView {
  const next = clamp(scale, MIN_ZOOM / ratio, MAX_ZOOM / ratio);
  const box = boxOf(view, area, image);
  const middle = middleOf(area);
  const point = at ? flatPoint(at, middle, turnOf(view)) : middle;
  // The picture's point under the pointer, in 0–1 units.
  const px = (point.x - box.left) / box.width;
  const py = (point.y - box.top) / box.height;
  const width = image.width * next;
  const height = image.height * next;
  return settled(
    {
      ...view,
      zoom: next,
      center: {
        x: (middle.x - point.x) / width + px,
        y: (middle.y - point.y) / height + py,
      },
    },
    area,
    image,
  );
}

/**
 * Moves the picture by `dx`, `dy` stage pixels, as a drag with the hand
 * does. A fitted picture stays fitted (it refits with the window) and moves
 * only as far as the slack.
 */
export function panBy(
  view: StageView,
  dx: number,
  dy: number,
  area: StageArea,
  image: Size,
): StageView {
  // From where it is drawn, so a pull past the reach is never stored up.
  const box = boxOf(view, area, image);
  const middle = middleOf(area);
  const center = {
    x: (middle.x - box.left) / box.width,
    y: (middle.y - box.top) / box.height,
  };
  const way = flatWay({ x: dx, y: dy }, turnOf(view));
  return settled(
    {
      ...view,
      center: {
        x: center.x - way.x / box.width,
        y: center.y - way.y / box.height,
      },
    },
    area,
    image,
  );
}

/** So far, in degrees, two fingers turn against each other before the view does: a pinch is never quite straight. */
export const TURNS_FROM = 12;

/** This near to a quarter turn, in degrees, a turn lands on it. */
const LANDS = 3;

/**
 * Turned to `turn` degrees about the stage's middle, or about a point of the
 * stage that stays where it is (between two fingers). `steps`: to the
 * nearest of so many degrees. A view that fits goes on fitting.
 */
export function turnTo(
  view: StageView,
  turn: number,
  area: StageArea,
  image: Size,
  {
    at,
    steps,
    lands = true,
  }: {
    at?: { x: number; y: number };
    steps?: number;
    lands?: boolean;
  } = {},
): StageView {
  const quarter = Math.round(turn / 90) * 90;
  const to = saidTurn(
    steps
      ? Math.round(turn / steps) * steps
      : lands && Math.abs(turn - quarter) < LANDS
        ? quarter
        : turn,
  );
  const next: StageView = { ...view, turn: to };
  if (!at || view.zoom === null) return settled(next, area, image);
  const middle = middleOf(area);
  const box = boxOf(view, area, image);
  const held = flatPoint(at, middle, turnOf(view));
  const point = flatPoint(at, middle, turnOf(next));
  return settled(
    {
      ...next,
      center: {
        x: (held.x - box.left + middle.x - point.x) / box.width,
        y: (held.y - box.top + middle.y - point.y) / box.height,
      },
    },
    area,
    image,
  );
}

/** Mirrored left to right as it is seen, whichever way it is turned. */
export const flipped = (view: StageView): StageView => ({
  ...view,
  flipped: !view.flipped,
  turn: saidTurn(-(view.turn ?? 0)),
});

/** Fitted, turned as it was. */
export const fitted = ({ turn, flipped: mirrored }: StageView): StageView => ({
  ...FIT_VIEW,
  ...(turn ? { turn } : {}),
  ...(mirrored ? { flipped: mirrored } : {}),
});
