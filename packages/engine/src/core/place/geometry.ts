import type { Placement, Rect, Size } from '../types';
import { placementExtras } from './placement';

export const FULL_RECT: Rect = { x: 0, y: 0, width: 1, height: 1 };

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/**
 * The largest rect with `aspect` (width / height, in pixels) that fits inside
 * `rect`, centred on it. `aspect` 0 leaves the rect as it is.
 */
export function fitAspect(rect: Rect, aspect: number, image: Size): Rect {
  if (!(aspect > 0)) return rect;
  const width = rect.width * image.width;
  const height = rect.height * image.height;
  const w = Math.min(width, height * aspect);
  const h = w / aspect;
  const nw = w / image.width;
  const nh = h / image.height;
  return {
    x: rect.x + (rect.width - nw) / 2,
    y: rect.y + (rect.height - nh) / 2,
    width: nw,
    height: nh,
  };
}

/**
 * Keeps a rect inside the image and at least `min` (0–1) on each side: by
 * default a pixel of the largest canvas, as thin as Photoshop selects.
 */
export function clampRect(rect: Rect, min = MIN_PLACEMENT): Rect {
  const width = clamp(rect.width, min, 1);
  const height = clamp(rect.height, min, 1);
  return {
    x: clamp(rect.x, 0, 1 - width),
    y: clamp(rect.y, 0, 1 - height),
    width,
    height,
  };
}

/**
 * A box anywhere, past the image or wholly off it, as it was drawn (a
 * selection, the mask made of one): only never flat.
 */
export const anywhereRect = (rect: Rect): Rect => ({
  x: rect.x,
  y: rect.y,
  width: Math.max(rect.width, MIN_PLACEMENT),
  height: Math.max(rect.height, MIN_PLACEMENT),
});

/** What two boxes have in common; null for nothing. */
export function overlapRect(a: Rect, b: Rect): Rect | null {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/** Whether all of a box (0–1 of a picture) is on the picture: a crop can leave it past its edges, or off it. */
export const isOnPicture = ({ x, y, width, height }: Rect) =>
  x >= 0 && y >= 0 && x + width <= 1 + 1e-9 && y + height <= 1 + 1e-9;

/** The longest canvas side, in pixels. */
export const MAX_CANVAS = 16384;

/**
 * The widest outline, % of the shorter side: Illustrator's stroke weight
 * goes to 1000 pt, 1000 px on a 1080 px canvas (RT-180; was 10%).
 */
export const MAX_OUTLINE_WIDTH = 100;

/**
 * The thinnest a box may be, in parts of the image: a pixel of the largest
 * canvas, so a 1 px rule is drawn on any (RT-25).
 */
export const MIN_PLACEMENT = 1 / MAX_CANVAS;

/**
 * Keeps an overlay's box at least a pixel of the largest canvas on each
 * side, turned −180–180°. It may be any size and anywhere, past the image
 * or wholly off it, as Photoshop keeps a layer on its pasteboard (RT-139;
 * was 4× the image, 1% of it on the image). Its turn is kept to a
 * millionth of a degree (0.005 px at the end of a 300,000 px side; was
 * 0.1°), which leaves out only the float noise of turning it round.
 * Its mirror, slant, corners and warp stay when they are valid and do
 * something, and are left out otherwise (`placementExtras`).
 */
export function clampPlacement(placement: Placement): Placement {
  const turned = ((((placement.rotation + 180) % 360) + 360) % 360) - 180;
  return {
    x: placement.x,
    y: placement.y,
    width: Math.max(MIN_PLACEMENT, placement.width),
    height: Math.max(MIN_PLACEMENT, placement.height),
    rotation: Math.round(turned * 1e6) / 1e6,
    ...placementExtras(placement),
  };
}

/**
 * An overlay's box in pixels of `image`: its center, size and angle in
 * radians. Draw in it with `placeContext`, which also mirrors and slants.
 */
export function placementBox(placement: Placement, image: Size) {
  const width = placement.width * image.width;
  const height = placement.height * image.height;
  return {
    cx: placement.x * image.width + width / 2,
    cy: placement.y * image.height + height / 2,
    width,
    height,
    angle: (placement.rotation * Math.PI) / 180,
  };
}

/** Whole pixels of a 0–1 rect, never empty. */
export function pixelRect(rect: Rect, image: Size) {
  const x = Math.round(clamp(rect.x, 0, 1) * image.width);
  const y = Math.round(clamp(rect.y, 0, 1) * image.height);
  const width = Math.max(
    1,
    Math.min(image.width - x, Math.round(rect.width * image.width)),
  );
  const height = Math.max(
    1,
    Math.min(image.height - y, Math.round(rect.height * image.height)),
  );
  return { x, y, width, height };
}

/** Parses "4:5", "1.5" or a number into width / height. 0 means free. */
export function parseAspect(value: unknown): number {
  if (typeof value === 'number') return value > 0 ? value : 0;
  if (typeof value !== 'string') return 0;
  const [w, h] = value.split(':').map(Number);
  if (h === undefined) return w > 0 ? w : 0;
  return w > 0 && h > 0 ? w / h : 0;
}
