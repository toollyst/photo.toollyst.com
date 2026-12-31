import type { Affine } from '../core/place/affine';
import type { Line, Size } from '../core/types';
import { distanceToShape } from '../style/alpha';
import {
  boundsOf,
  clipBox,
  type LevelPixels,
  type PixelBox,
  type Pixels,
} from './pixels';
import { isFlatPlane, movedIn, type PixelPoint, planeMover } from './plane';

/*
 * The Patch layer's area (its mask's alpha, 0–255) moved, turned and made
 * larger, cut to a box and shown through, for both engines: bytes for the
 * 8-bit one, floats (unrounded) for the GPU one. Only the box round it is
 * held, however large the picture is. Pure.
 */

/** Mask alpha (0–255) above which a pixel is patched; its soft edge fades in. */
export const PATCHED = 4;

/** An alpha the area's kind holds, the same length. */
const like = <T extends Uint8Array | Float32Array>(alpha: T, length: number) =>
  new (alpha.constructor as new (length: number) => T)(length);

/** Where the area is patched, as 1s. */
export function holeOf(alpha: Uint8Array | Float32Array): Uint8Array {
  const hole = new Uint8Array(alpha.length);
  for (let i = 0; i < alpha.length; i++) hole[i] = alpha[i] > PATCHED ? 1 : 0;
  return hole;
}

/** The part of a whole-picture array in a box. */
export function cropOf<T extends Uint8Array | Float32Array>(
  values: T,
  width: number,
  box: PixelBox,
): T {
  const out = like(values, box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (y + box.y) * width + box.x;
    out.set(values.subarray(from, from + box.width), y * box.width);
  }
  return out;
}

/** `pixels` shown with the box's part of `alpha`, nothing else: bytes rounded, levels not. */
export function throughAlpha<T extends Pixels | LevelPixels>(
  pixels: T,
  alpha: Uint8Array | Float32Array,
): T {
  const data = pixels.data.slice();
  const round = data instanceof Float32Array ? (v: number) => v : Math.round;
  for (let i = 0; i < alpha.length; i++) {
    data[i * 4 + 3] = round((data[i * 4 + 3] * alpha[i]) / 255);
  }
  return { ...pixels, data };
}

type Alphas = Uint8Array | Float32Array;

/** An alpha (0–255) that is clear but in `box` of the picture. */
export type AreaIn<T extends Alphas = Alphas> = { alpha: T; box: PixelBox };

/** The part of a whole picture's alpha that isn't clear; null when all of it is. */
export function areaIn<T extends Alphas>(
  alpha: T,
  width: number,
  height: number,
): AreaIn<T> | null {
  const box = boundsOf(alpha, width, height);
  return box && { alpha: cropOf(alpha, width, box), box };
}

/** An area's alpha in another box of the picture. */
export function alphaIn<T extends Alphas>(
  { alpha, box }: AreaIn<T>,
  to: PixelBox,
): T {
  const out = like(alpha, to.width * to.height);
  const left = Math.max(box.x, to.x);
  const right = Math.min(box.x + box.width, to.x + to.width);
  if (right <= left) return out;
  const bottom = Math.min(box.y + box.height, to.y + to.height);
  for (let y = Math.max(box.y, to.y); y < bottom; y++) {
    const from = (y - box.y) * box.width - box.x;
    out.set(
      alpha.subarray(from + left, from + right) as never,
      (y - to.y) * to.width + left - to.x,
    );
  }
  return out;
}

/** Larger areas leave too little to fill them from. */
const MOST = 0.5;
/** How far around a moved-from area the fill takes texture, in times its size. */
const AROUND = 2;

const padded = (box: PixelBox, by: number): PixelBox => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

/** What the Patch layer reads of its settings to plan a patch. */
export type PatchSettings = {
  mode: string;
  byX: number;
  byY: number;
  planeTop: Line;
  planeBottom: Line;
  /** What is moved or copied, larger (%; below 0 mirrored) and turned (°, clockwise) about its middle. */
  scaleX?: number;
  scaleY?: number;
  turn?: number;
};

/** The middle of an area, weighed by it: the same place however the picture is turned. */
export function middleOf({ alpha, box }: AreaIn): PixelPoint | null {
  let sum = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i];
    if (!a) continue;
    sum += a;
    sx += a * ((i % box.width) + box.x + 0.5);
    sy += a * (Math.floor(i / box.width) + box.y + 0.5);
  }
  return sum ? [sx / sum, sy / sum] : null;
}

/** A canvas's transform: x to a·x + c·y + e, y to b·x + d·y + f. */
export type Turning = readonly [
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
];

const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-9;

/**
 * What is at `middle` made larger and turned about it, and put at `there`;
 * null when it is only shifted. By quarter turns and mirrored at its own
 * size it lands pixel on pixel.
 */
export function turningOf(
  {
    scaleX = 100,
    scaleY = 100,
    turn = 0,
  }: Pick<PatchSettings, 'scaleX' | 'scaleY' | 'turn'>,
  middle: PixelPoint,
  there: PixelPoint,
): Turning | null {
  if (scaleX === 100 && scaleY === 100 && turn % 360 === 0) return null;
  const radians = (turn * Math.PI) / 180;
  const quarter = whole(turn / 90);
  const cos = quarter ? Math.round(Math.cos(radians)) : Math.cos(radians);
  const sin = quarter ? Math.round(Math.sin(radians)) : Math.sin(radians);
  const [sx, sy] = [scaleX, scaleY].map(
    (size) => (Math.sign(size) || 1) * Math.max(0.01, Math.abs(size) / 100),
  );
  const [a, b, c, d] = [cos * sx, sin * sx, -sin * sy, cos * sy];
  const e = there[0] - a * middle[0] - c * middle[1];
  const f = there[1] - b * middle[0] - d * middle[1];
  const exact = quarter && Math.abs(sx) === 1 && Math.abs(sy) === 1;
  return exact
    ? [a, b, c, d, Math.round(e), Math.round(f)]
    : [a, b, c, d, e, f];
}

/** Where the photo's pixels go as what is at `middle` is put down `by` pixels away, larger and turned as it is set: the same as the layer does. */
export const landingOf = (
  as: Pick<PatchSettings, 'scaleX' | 'scaleY' | 'turn'>,
  [x, y]: PixelPoint,
  [dx, dy]: PixelPoint,
): Affine => [
  ...(turningOf(as, [x, y], [x + dx, y + dy]) ?? [1, 0, 0, 1, dx, dy]),
];

const goes = ([a, b, c, d, e, f]: Turning, [x, y]: PixelPoint): PixelPoint => [
  a * x + c * y + e,
  b * x + d * y + f,
];

/** Where a point of a turned area comes from. */
function comesFrom([a, b, c, d, e, f]: Turning) {
  const k = 1 / (a * d - b * c);
  return ([x, y]: PixelPoint): PixelPoint => [
    k * (d * (x - e) - c * (y - f)),
    k * (a * (y - f) - b * (x - e)),
  ];
}

/** The box round where a box goes, a pixel more each way for what is read between pixels. */
function landsIn(
  { x, y, width, height }: PixelBox,
  go: (point: PixelPoint) => PixelPoint,
): PixelBox {
  const corners = [
    go([x, y]),
    go([x + width, y]),
    go([x + width, y + height]),
    go([x, y + height]),
  ];
  const [xs, ys] = [0, 1].map((k) => corners.map((corner) => corner[k]));
  const left = Math.floor(Math.min(...xs)) - 1;
  const top = Math.floor(Math.min(...ys)) - 1;
  return {
    x: left,
    y: top,
    width: Math.ceil(Math.max(...xs)) + 1 - left,
    height: Math.ceil(Math.max(...ys)) + 1 - top,
  };
}

/**
 * Where a patch lands (`landing`, the area moved when it moves or copies;
 * null when none of that is on the picture) and where the picture is read
 * for it: `take` pixels from each landed pixel, or by `mover`: along the
 * plane (Vanishing Point) from the area's middle, growing or shrinking as
 * the plane does there, and larger or turned as it is set. `turning`: how
 * it lands when it goes along no plane.
 */
export function patchPlan<T extends Alphas>(
  area: AreaIn<T>,
  width: number,
  height: number,
  settings: PatchSettings,
) {
  const short = Math.min(width, height);
  const dx = Math.round((settings.byX / 100) * short);
  const dy = Math.round((settings.byY / 100) * short);
  const moving = settings.mode !== 'patch';
  const picture: PixelBox = { x: 0, y: 0, width, height };
  const plane = { top: settings.planeTop, bottom: settings.planeBottom };
  const middle = middleOf(area);
  const there: PixelPoint | null = middle && [middle[0] + dx, middle[1] + dy];
  const turning =
    moving && middle && there ? turningOf(settings, middle, there) : null;
  const along =
    middle && there && !isFlatPlane(plane)
      ? moving
        ? planeMover(plane, middle, there, width, height)
        : planeMover(plane, there, middle, width, height)
      : null;
  const back = turning && comesFrom(turning);
  const mover =
    along && back
      ? // Turned where it lands, then along the plane to where it was.
        (point: PixelPoint) => {
          const [x, y] = back(point);
          return along([x + dx, y + dy]);
        }
      : (along ?? back);
  const land = (): AreaIn<T> | null => {
    if (!moving) return area;
    // No larger than nothing: only what fills where it was shows.
    if (settings.scaleX === 0 || settings.scaleY === 0) return null;
    const box = clipBox(
      along
        ? picture
        : turning
          ? landsIn(area.box, (point) => goes(turning, point))
          : { ...area.box, x: area.box.x + dx, y: area.box.y + dy },
      width,
      height,
    );
    if (!box) return null;
    if (mover) return movedIn(area, box, mover);
    const from = { ...box, x: box.x - dx, y: box.y - dy };
    return { alpha: alphaIn(area, from), box };
  };
  const take = moving ? { dx: -dx, dy: -dy } : { dx, dy };
  return { landing: land(), take, mover, turning: along ? null : turning };
}

/**
 * Where a moved area was, to fill (`hole`, 1s in `box`), as much of it as
 * shows the fill (`shown`), and the box the fill takes its texture from
 * around it, `around` times its size. `spare` pixels more each way are
 * filled, and the fill fades out over the last half of them. Null when the
 * area is clear. Throws when it is too large to fill from what is left.
 */
export function filledBox<T extends Alphas>(
  area: AreaIn<T>,
  { width, height }: Size,
  spare = 0,
  around = AROUND,
): { hole: Uint8Array; shown: T; box: PixelBox } | null {
  const left = spare > 0 ? spared(area, { width, height }, spare) : area;
  const bounds =
    left && boundsOf(holeOf(left.alpha), left.box.width, left.box.height);
  if (!left || !bounds) return null;
  let count = 0;
  for (const alpha of left.alpha) count += alpha > PATCHED ? 1 : 0;
  if (count > width * height * MOST) {
    throw new Error(
      'The area to move is too large. Move at most half the picture.',
    );
  }
  const room = Math.ceil(Math.max(bounds.width, bounds.height) * around);
  const box = clipBox(
    padded(
      { ...bounds, x: bounds.x + left.box.x, y: bounds.y + left.box.y },
      room,
    ),
    width,
    height,
  );
  if (!box) return null;
  const shown = alphaIn(left, box);
  return { hole: holeOf(shown), shown, box };
}

/** An area `spare` pixels larger each way: solid halfway there, and fading from it. */
function spared<T extends Alphas>(
  area: AreaIn<T>,
  { width, height }: Size,
  spare: number,
): AreaIn<T> | null {
  const box = clipBox(padded(area.box, Math.ceil(spare)), width, height);
  if (!box) return null;
  const alpha = alphaIn(area, box);
  const far = distanceToShape({
    data: alpha instanceof Float32Array ? alpha : Uint8ClampedArray.from(alpha),
    width: box.width,
    height: box.height,
  });
  for (let i = 0; i < alpha.length; i++) {
    const shows = Math.min(255, (510 * (spare - far[i])) / spare);
    if (shows > alpha[i]) alpha[i] = shows;
  }
  return { alpha, box };
}

/** Where the patch lands (`hole`) and its box with a pixel of the picture around it, to meet; null when clear. */
export function landedBox<T extends Alphas>(
  landing: AreaIn<T> | null,
  width: number,
  height: number,
): { hole: Uint8Array; alpha: T; box: PixelBox } | null {
  if (!landing) return null;
  const { box: on } = landing;
  const bounds = boundsOf(holeOf(landing.alpha), on.width, on.height);
  const box =
    bounds &&
    clipBox(
      padded({ ...bounds, x: bounds.x + on.x, y: bounds.y + on.y }, 2),
      width,
      height,
    );
  if (!box) return null;
  const alpha = alphaIn(landing, box);
  return { hole: holeOf(alpha), alpha, box };
}
