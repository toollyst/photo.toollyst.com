import {
  type Affine,
  applyAffine,
  IDENTITY_AFFINE,
  invertAffine,
  multiplyAffine,
  rotateAffine,
  scaleAffine,
  translateAffine,
} from '../core/place/affine';
import {
  applyHomography,
  type Homography,
  invertHomography,
} from '../core/place/placement';
import type { Size, Stroke } from '../core/types';
import { boxThrough } from './lifted';
import { clipBox, type PixelBox } from './pixels';
import {
  isFlatPlane,
  type PixelPoint,
  type PlaneEdges,
  strokeMover,
} from './plane';

/*
 * Where what a copying stroke copies lands: straight across the picture, or
 * made larger, turned and mirrored about its source (Photoshop's Clone
 * Source panel), from this picture or another photo. What a hand sees in
 * the brush and what is drawn are told by the same few numbers. Pure.
 */

/**
 * Another photo a stroke copies from: how large its canvas was, how many of
 * the picture's pixels one of its is, and how its picture lay on that
 * canvas (`was`) and lies now (`now`), where those are known.
 */
export type FromPhoto = {
  size: Size;
  scale: number;
  was?: Lay | null;
  now?: Lay | null;
};

/**
 * Takes the pixels a stroke copies to where they land on a `size` picture:
 * those of that picture, or of another photo (`of`). Null for a stroke
 * without a source.
 */
export function copiedThrough(
  { from, fromTransform, points }: Stroke,
  size: Size,
  of?: FromPhoto,
): Affine | null {
  if (!from || points.length < 2) return null;
  const source = of?.size ?? size;
  const scale = of?.scale ?? 1;
  const { width, height, angle } = fromTransform ?? {
    width: 100,
    height: 100,
    angle: 0,
  };
  const start = translateAffine(
    points[0] * size.width,
    points[1] * size.height,
  );
  const about = translateAffine(
    -from.x * source.width,
    -from.y * source.height,
  );
  // From where its photo's pixels are by now to where they were.
  const went = of?.was && of.now ? wentTo(of.was, of.now, from) : null;
  const back = went && invertAffine(went);
  const made = [
    start,
    rotateAffine(angle),
    scaleAffine((scale * width) / 100, (scale * height) / 100),
    about,
    ...(back ? [back] : []),
  ].reduce(multiplyAffine);
  // Straight across it goes by whole pixels, so nothing is resampled.
  return isShift(made)
    ? [1, 0, 0, 1, -Math.round(-made[4]), -Math.round(-made[5])]
    : made;
}

/** Where a photo's own picture lies on its canvas: places (0–1) to places, and how large that is. */
export type Lay = { map: Homography; size: Size };

/** As a layer keeps it. */
export const laySaid = (lay: Lay | null): string =>
  lay ? JSON.stringify([...lay.map, lay.size.width, lay.size.height]) : '';

export function layOf(said: unknown): Lay | null {
  if (typeof said !== 'string' || !said) return null;
  try {
    const all: unknown = JSON.parse(said);
    if (!Array.isArray(all) || all.length !== 11 || !all.every(Number.isFinite))
      return null;
    const [width, height] = all.slice(9);
    return width > 0 && height > 0
      ? { map: all.slice(0, 9) as Homography, size: { width, height } }
      : null;
  } catch {
    return null;
  }
}

/**
 * How a photo's picture went, in its pixels, from one canvas it was on to
 * another: cropped, turned or made larger since something at `at` (0–1 of
 * the first) was copied. Of corners straightened, as it is there. Null when
 * it lies as it did.
 */
export function wentTo(
  was: Lay,
  now: Lay,
  at: { x: number; y: number },
): Affine | null {
  const back = invertHomography(was.map);
  if (!back) return null;
  const go = (x: number, y: number) => {
    const [px, py] = applyHomography(
      now.map,
      ...applyHomography(back, x / was.size.width, y / was.size.height),
    );
    return [px * now.size.width, py * now.size.height];
  };
  const [x, y] = [at.x * was.size.width, at.y * was.size.height];
  const [here, across, down] = [go(x, y), go(x + 1, y), go(x, y + 1)];
  const linear = [
    across[0] - here[0],
    across[1] - here[1],
    down[0] - here[0],
    down[1] - here[1],
  ].map(tidy);
  const [a, b, c, d] = linear;
  const went: Affine = [
    a,
    b,
    c,
    d,
    tidy(here[0] - a * x - c * y),
    tidy(here[1] - b * x - d * y),
  ];
  return went.every((n, i) => n === IDENTITY_AFFINE[i]) ? null : went;
}

/** A whole number where a sum of floats came as near one. */
const tidy = (n: number) =>
  Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) + 0 : n;

/** Whether a map only moves. */
export const isShift = ([a, b, c, d]: Affine) =>
  a === 1 && b === 0 && c === 0 && d === 1;

/**
 * Where any pixel of a `size` picture copies from, in pixels of what a
 * stroke copies: along a plane (Vanishing Point), or as `copiedThrough` has
 * it. Null for a stroke without a source, or a plane that can't be seen.
 */
export function copiesFrom(
  stroke: Stroke,
  size: Size,
  { plane, of }: { plane?: PlaneEdges; of?: FromPhoto } = {},
): ((at: PixelPoint) => PixelPoint) | null {
  if (plane && !of && !isFlatPlane(plane)) {
    return strokeMover(stroke, plane, size.width, size.height);
  }
  const go = copiedThrough(stroke, size, of);
  const back = go && invertAffine(go);
  return back && (([x, y]) => applyAffine(back, x, y));
}

/** How many times larger it lands, the way that is least. */
const least = ([a, b, c, d]: Readonly<Affine>) =>
  Math.min(Math.hypot(a, b), Math.hypot(c, d));

/** Pixels past a box that are smoothed into its last ones. */
const smoothed = (go: Readonly<Affine>) =>
  Math.min(64, Math.ceil(2 / least(go))) + 2;

/** A box and what is smoothed into its last pixels, more of it the smaller it lands. */
export function withSmoothed(box: PixelBox, go: Readonly<Affine>): PixelBox {
  const by = smoothed(go);
  return {
    x: box.x - by,
    y: box.y - by,
    width: box.width + 2 * by,
    height: box.height + 2 * by,
  };
}

/**
 * The pixels of a `size` picture that land in `box`, and those smoothed
 * into them; past its edges too, while that is no more than a picture's
 * worth. Null when none do. Made smaller, a picture is halved first, pixels
 * by twos from its corner: a box begins where such a two of the whole
 * picture does, so it lands the same whatever box it is read by.
 */
export function landsFrom(
  box: PixelBox,
  go: Affine,
  { width, height }: Size,
): PixelBox | null {
  const back = invertAffine(go);
  if (!back) return null;
  const { x, y, width: across, height: down } = boxThrough(back, box);
  const left = Math.floor(x);
  const top = Math.floor(y);
  const wide = withSmoothed(
    {
      x: left,
      y: top,
      width: Math.ceil(x + across) - left,
      height: Math.ceil(y + down) - top,
    },
    go,
  );
  const halved = 2 ** Math.max(0, Math.ceil(-Math.log2(least(go)) - 1e-9));
  const from = {
    x: Math.floor(wide.x / halved) * halved,
    y: Math.floor(wide.y / halved) * halved,
    width: 0,
    height: 0,
  };
  from.width = wide.x + wide.width - from.x;
  from.height = wide.y + wide.height - from.y;
  return from.width * from.height > width * height
    ? clipBox(from, width, height)
    : from;
}
