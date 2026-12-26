import type { Size } from '@photo/engine';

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
};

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
  view.zoom ?? fitScale(area, image);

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
const reachOf = (room: number, size: number) =>
  Math.max(Math.min(SLACK, room / 4), size > room ? size / 2 : 0);

/**
 * Where the picture is drawn: `center` (its point in the middle of the
 * area) puts it, within reach of the middle on each axis. A fitted view
 * keeps its center too, so a picture that fits can move a little.
 */
export function boxOf(view: StageView, area: StageArea, image: Size): StageBox {
  const scale = scaleOf(view, area, image);
  const width = image.width * scale;
  const height = image.height * scale;
  const axis = (start: number, room: number, size: number, center: number) => {
    const middle = start + (room - size) / 2;
    const reach = reachOf(room, size);
    return clamp(
      start + room / 2 - center * size,
      middle - reach,
      middle + reach,
    );
  };
  return {
    left: axis(area.left, area.width, width, view.center.x),
    top: axis(area.top, area.height, height, view.center.y),
    width,
    height,
  };
}

/** The view, its center within reach of the middle. */
function settled(view: StageView, area: StageArea, image: Size): StageView {
  const scale = scaleOf(view, area, image);
  const axis = (room: number, size: number, center: number) => {
    if (!size) return 0.5;
    const reach = reachOf(room, size) / size;
    return clamp(center, 0.5 - reach, 0.5 + reach);
  };
  return {
    zoom: view.zoom,
    center: {
      x: axis(area.width, image.width * scale, view.center.x),
      y: axis(area.height, image.height * scale, view.center.y),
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
  const point = at ?? {
    x: area.left + area.width / 2,
    y: area.top + area.height / 2,
  };
  // The picture's point under the pointer, in 0–1 units.
  const px = (point.x - box.left) / box.width;
  const py = (point.y - box.top) / box.height;
  const width = image.width * next;
  const height = image.height * next;
  return settled(
    {
      zoom: next,
      center: {
        x: (area.left + area.width / 2 - point.x) / width + px,
        y: (area.top + area.height / 2 - point.y) / height + py,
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
  const center = {
    x: (area.left + area.width / 2 - box.left) / box.width,
    y: (area.top + area.height / 2 - box.top) / box.height,
  };
  return settled(
    {
      zoom: view.zoom,
      center: { x: center.x - dx / box.width, y: center.y - dy / box.height },
    },
    area,
    image,
  );
}
