import {
  applyAffine,
  type Heading,
  invertAffine,
  isDistorted,
  multiplyAffine,
  type Placement,
  placementAffine,
  placementFromAffine,
  type Rect,
  type Size,
  type WarpMesh,
} from '@photo/engine';

/*
 * What turning and mirroring the canvas does to values on it: places,
 * directions, boxes and what bends them. Nothing is scaled: what is as
 * large as it was in pixels stays so. Pure.
 */

type Affine = Parameters<typeof applyAffine>[0];
type XY = { x: number; y: number };

/** The canvas mirrored left to right first, then turned clockwise. */
export type CanvasTurn = { mirror: boolean; degrees: number };

/** What is copied, larger (%, below 0 mirrored) and then turned (°, clockwise) as it lands. */
export type Copied = { across: number; down: number; angle: number };

/**
 * The same copy on a picture that turned under both what is copied and
 * where it lands: a plain one as it was. A mirrored one is mirrored across
 * a line that turned as well, which is twice as far; by quarters the two
 * sizes trade places; a mirror turns it the other way.
 */
export function turnedCopy(
  { across, down, angle }: Copied,
  { mirror, degrees }: CanvasTurn,
): Copied {
  const turned = mirror ? -angle : angle;
  if (Math.abs(across) !== Math.abs(down) && isQuarter({ mirror, degrees })) {
    const trades = Math.round(degrees / 90) % 2 !== 0;
    return trades
      ? { across: down, down: across, angle: turned }
      : { across, down, angle: turned };
  }
  const mirrored = across * down < 0;
  const next = mirrored ? turned + 2 * degrees : turned;
  return { across, down, angle: close(((next + 540) % 360) - 180) };
}

/** The same copy on a picture that turned under where it lands alone: what is copied is another photo's. */
export function turnedOnto(
  { across, down, angle }: Copied,
  { mirror, degrees }: CanvasTurn,
): Copied {
  const turned = degrees + (mirror ? -angle : angle);
  return {
    across: mirror ? -across : across,
    down,
    angle: close(((turned + 540) % 360) - 180),
  };
}

/**
 * A share of the picture or a number of degrees, as closely as it is kept:
 * one written with fewer digits is that one again once the canvas is back.
 */
export const close = (n: number): number => {
  const short = Math.round(n * 1e6) / 1e6;
  return Math.abs(n - short) < 1e-8 ? short + 0 : Math.round(n * 1e10) / 1e10;
};

/** Whether it is made of whole quarters: a box's sides stay level and upright. */
export const isQuarter = ({ degrees }: CanvasTurn) => degrees % 90 === 0;

/** Its linear part on pixels, as canvas a b c d. */
export function turnLinear({
  mirror,
  degrees,
}: CanvasTurn): [number, number, number, number] {
  const angle = (degrees * Math.PI) / 180;
  const whole = degrees % 90 === 0;
  // Never −0: what is compared to a map as it is written is that map.
  const at = (n: number) => (whole ? Math.round(n) : n) + 0;
  const [cos, sin] = [at(Math.cos(angle)), at(Math.sin(angle))];
  return (mirror ? [-cos, -sin, -sin, cos] : [cos, sin, -sin, cos]).map(
    (n) => n + 0,
  ) as [number, number, number, number];
}

/** The turn a map of pixels makes, when it neither scales nor slants; null when it does. */
export function turnIn([a, b, c, d]: readonly number[]): CanvasTurn | null {
  const EPSILON = 1e-6;
  if (Math.abs(Math.hypot(a, b) - 1) > EPSILON) return null;
  const mirror = a * d - b * c < 0;
  const side = mirror ? -1 : 1;
  if (Math.abs(c + side * b) > EPSILON || Math.abs(d - side * a) > EPSILON) {
    return null;
  }
  const degrees = (Math.atan2(side * b, side * a) * 180) / Math.PI;
  const quarter = Math.round(degrees / 90) * 90;
  const turned = Math.abs(degrees - quarter) < 1e-6 ? quarter : degrees;
  return { mirror, degrees: (turned + 360) % 360 };
}

/** Degrees in −180–180, the same turn. */
const wrapped = (degrees: number) => {
  const turn = ((degrees % 360) + 360) % 360;
  return close(turn > 180 ? turn - 360 : turn);
};

/**
 * A direction written in degrees, after the turn, within `min`–`max`: the
 * same direction as few degrees from 0 as fits.
 */
export function turnedHeading(
  value: number,
  { zero, way, same }: Heading,
  { mirror, degrees }: CanvasTurn,
  { min, max }: { min: number; max: number },
): number {
  const sign = way === 'clockwise' ? 1 : -1;
  const from = zero === 'up' ? -90 : 0;
  const was = from + sign * value;
  const now = (mirror ? 180 - was : was) + degrees;
  const next = sign * (now - from);
  for (const period of [360, same ?? 360]) {
    const first = Math.ceil((min - next) / period - 1e-9);
    let best: number | null = null;
    for (let k = first; next + k * period <= max + 1e-9; k++) {
      const fits = close(next + k * period);
      if (best === null || Math.abs(fits) <= Math.abs(best)) best = fits;
    }
    if (best !== null) return Math.min(max, Math.max(min, best));
  }
  return value;
}

/**
 * A box on the canvas after the turn, its middle at `middle` (pixels of
 * `to`): as large and as slanted as it was, mirrored with the picture.
 * What is read (`reads`) isn't mirrored: it goes where it was, leaning as
 * its mirror image does.
 */
export function turnedPlacement(
  value: Placement,
  { mirror, degrees }: CanvasTurn,
  { from, to, middle }: { from: Size; to: Size; middle: XY },
  reads = false,
): Placement {
  const width = (value.width * from.width) / to.width;
  const height = (value.height * from.height) / to.height;
  const next: Placement = {
    ...value,
    x: close(middle.x / to.width - width / 2),
    y: close(middle.y / to.height - height / 2),
    width: close(width),
    height: close(height),
    rotation: wrapped((mirror ? -value.rotation : value.rotation) + degrees),
  };
  if (!mirror) return next;
  if (value.skewX) next.skewX = -value.skewX;
  if (value.skewY) next.skewY = -value.skewY;
  if (reads) return next;
  if (value.flipX) delete next.flipX;
  else next.flipX = true;
  return next;
}

/** Where a corner of the unit square goes when what is in it is mirrored and turned by quarters. */
function unitTurn({ mirror, degrees }: CanvasTurn): Affine {
  const turns: Record<number, Affine> = {
    0: [1, 0, 0, 1, 0, 0],
    90: [0, 1, -1, 0, 1, 0],
    180: [-1, 0, 0, -1, 1, 1],
    270: [0, -1, 1, 0, 0, 1],
  };
  const turn = turns[((degrees % 360) + 360) % 360];
  return mirror ? multiplyAffine(turn, [-1, 0, 0, 1, 1, 0]) : turn;
}

const CORNERS: readonly [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/** A picture's perspective corners in its box, when the picture and the box are turned by quarters. */
function turnedCorners(corners: readonly number[], unit: Affine): number[] {
  const back = invertAffine(unit) as Affine;
  return CORNERS.flatMap((corner) => {
    const [x, y] = applyAffine(back, ...corner);
    const k = CORNERS.findIndex(
      (each) => Math.abs(each[0] - x) + Math.abs(each[1] - y) < 0.5,
    );
    return applyAffine(unit, corners[2 * k], corners[2 * k + 1]);
  });
}

/** The same of a warp mesh: its points in their new rows. */
function turnedWarp(warp: WarpMesh, unit: Affine): WarpMesh {
  const { columns, rows, points, frame } = warp;
  const back = invertAffine(unit) as Affine;
  const lying = unit[0] === 0;
  const [across, down] = lying ? [rows, columns] : [columns, rows];
  const moved: number[] = [];
  for (let j = 0; j < down; j++) {
    for (let i = 0; i < across; i++) {
      const [x, y] = applyAffine(back, i / (across - 1), j / (down - 1));
      const k =
        Math.round(y * (rows - 1)) * columns + Math.round(x * (columns - 1));
      moved.push(...applyAffine(unit, points[2 * k], points[2 * k + 1]));
    }
  }
  return {
    ...warp,
    columns: across,
    rows: down,
    points: moved,
    ...(frame ? { frame: boundsOf(frame, unit) } : {}),
  };
}

/** The box, sides level, round a box moved by `m`. */
export function boundsOf(rect: Rect, m: Affine): Rect {
  const points = CORNERS.map(([s, t]) =>
    applyAffine(m, rect.x + s * rect.width, rect.y + t * rect.height),
  );
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/**
 * A smart object's transform after the canvas is turned, when what is on
 * it is turned with it: `canvas` moves the picture its box is on, `within`
 * the picture its `source` is a part of (pixels, from `from` to `to`).
 * What it draws is what it drew, moved by `canvas`. Null when it can't be
 * written: one bent by a warp or corners, turned by other than quarters.
 */
export function turnedObject(
  { placement, source }: { placement: Placement; source: Rect },
  turn: CanvasTurn,
  {
    from,
    to,
    canvas,
    within,
  }: {
    from: Size;
    to: Size;
    canvas: Affine;
    within: Affine;
  },
): { placement: Placement; source: Rect } | null {
  const inPixels: Rect = {
    x: source.x * from.width,
    y: source.y * from.height,
    width: source.width * from.width,
    height: source.height * from.height,
  };
  const bounds = boundsOf(inPixels, within);
  const next: Rect = {
    x: close(bounds.x / to.width),
    y: close(bounds.y / to.height),
    width: close(bounds.width / to.width),
    height: close(bounds.height / to.height),
  };
  const box = placementAffine(placement, from);
  const lying = turn.degrees % 180 === 90;
  const like: Placement = {
    ...placement,
    flipX: lying ? placement.flipY : placement.flipX,
    flipY: lying ? placement.flipX : placement.flipY,
  };
  if (isQuarter(turn)) {
    const unit = unitTurn(turn);
    const back = invertAffine(unit) as Affine;
    const made = placementFromAffine(
      multiplyAffine(multiplyAffine(canvas, box), back),
      to,
      {
        ...like,
        ...(placement.corners
          ? { corners: turnedCorners(placement.corners, unit) }
          : {}),
        ...(placement.warp ? { warp: turnedWarp(placement.warp, unit) } : {}),
      },
    );
    return made && { placement: closed(made), source: next };
  }
  if (isDistorted(placement)) return null;
  // From pixels to pixels, then of the level box round what is on it now.
  const into = invertAffine([
    inPixels.width,
    0,
    0,
    inPixels.height,
    inPixels.x,
    inPixels.y,
  ]);
  const undone = invertAffine(within);
  if (!into || !undone) return null;
  const map = [canvas, box, into, undone].reduce(multiplyAffine);
  const made = placementFromAffine(
    multiplyAffine(map, [
      bounds.width,
      0,
      0,
      bounds.height,
      bounds.x,
      bounds.y,
    ]),
    to,
    like,
  );
  return made && { placement: closed(made), source: next };
}

/** A box's numbers as closely as they are kept. */
const closed = (value: Placement): Placement => ({
  ...value,
  x: close(value.x),
  y: close(value.y),
  width: close(value.width),
  height: close(value.height),
  rotation: wrapped(value.rotation),
  ...(value.skewX ? { skewX: close(value.skewX) } : {}),
});
