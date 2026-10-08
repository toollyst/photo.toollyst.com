import type { Size } from '@photo/engine';

/**
 * How the stage shows the picture: fitted (`zoom` null), or at `zoom` CSS
 * pixels per image pixel with `center` (0–1 units of the picture) in the
 * middle of the stage. Every overlay sits in the box this makes, so zooming
 * and panning move them all together.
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

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 32;

/** The steps ⌘+ and ⌘− go through, as in Photoshop. */
export const ZOOM_LEVELS = [
  0.02, 0.03, 0.05, 0.0625, 0.0833, 0.125, 0.1667, 0.25, 0.3333, 0.5, 0.6667, 1,
  1.5, 2, 3, 4, 5, 6, 8, 12, 16, 24, 32,
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export const clampZoom = (zoom: number) => clamp(zoom, MIN_ZOOM, MAX_ZOOM);

/** The scale that fits the picture in the area, never past its own size. */
export const fitScale = (area: Size, image: Size) =>
  image.width && image.height
    ? Math.min(area.width / image.width, area.height / image.height, 1)
    : 1;

/** CSS pixels per image pixel for a view. */
export const scaleOf = (view: StageView, area: Size, image: Size) =>
  view.zoom ?? fitScale(area, image);

/** The next level up (`by` 1) or down (−1) from a scale. */
export function nextZoom(scale: number, by: 1 | -1) {
  const levels = by > 0 ? ZOOM_LEVELS : [...ZOOM_LEVELS].reverse();
  return (
    levels.find((level) =>
      by > 0 ? level > scale * 1.001 : level < scale / 1.001,
    ) ?? (by > 0 ? MAX_ZOOM : MIN_ZOOM)
  );
}

/**
 * Keeps a zoomed picture on the stage: on an axis where it fits it sits in
 * the middle, otherwise its middle point stays on the picture.
 */
export function boxOf(view: StageView, area: StageArea, image: Size): StageBox {
  const scale = scaleOf(view, area, image);
  const width = image.width * scale;
  const height = image.height * scale;
  const axis = (start: number, room: number, size: number, center: number) =>
    size <= room || view.zoom === null
      ? start + (room - size) / 2
      : start + room / 2 - clamp(center, 0, 1) * size;
  return {
    left: axis(area.left, area.width, width, view.center.x),
    top: axis(area.top, area.height, height, view.center.y),
    width,
    height,
  };
}

/** The view, its center put back on the picture. */
export const settled = (view: StageView): StageView => ({
  zoom: view.zoom === null ? null : clampZoom(view.zoom),
  center: { x: clamp(view.center.x, 0, 1), y: clamp(view.center.y, 0, 1) },
});

/**
 * Zooms to `zoom`, keeping the picture's point under `at` (stage pixels)
 * where it is, as a pinch or ⌘-scroll does. Without `at`, about the middle.
 */
export function zoomAt(
  view: StageView,
  zoom: number,
  area: StageArea,
  image: Size,
  at?: { x: number; y: number },
): StageView {
  const next = clampZoom(zoom);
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
  return settled({
    zoom: next,
    center: {
      x: (area.left + area.width / 2 - point.x) / width + px,
      y: (area.top + area.height / 2 - point.y) / height + py,
    },
  });
}

/** Moves the picture by `dx`, `dy` stage pixels, as a drag with the hand does. */
export function panBy(
  view: StageView,
  dx: number,
  dy: number,
  area: StageArea,
  image: Size,
): StageView {
  const scale = scaleOf(view, area, image);
  const center = view.zoom === null ? { x: 0.5, y: 0.5 } : view.center;
  return settled({
    zoom: scale,
    center: {
      x: center.x - dx / (image.width * scale),
      y: center.y - dy / (image.height * scale),
    },
  });
}
