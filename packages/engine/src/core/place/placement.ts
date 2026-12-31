import type { Placement, Rect, Size, WarpMade, WarpMesh } from '../types';
import { type Affine, applyAffine, invertAffine } from './affine';
import {
  WARP_STYLES,
  type WarpOptions,
  type WarpStyle,
  warpMap,
} from './warp-styles';

// `vector-path.ts` reads these from here; their home is `affine.ts`.
export { type Affine, applyAffine, invertAffine } from './affine';
export { WARP_STYLES, type WarpStyle } from './warp-styles';

/*
 * How a box (`Placement`) lands on the image, past moving, sizing and
 * turning: mirroring and slanting (any box), perspective corners and a warp
 * mesh (pictures: image and Pixels). A point of the box, in 0–1 of it, goes
 *
 *   warp mesh → corners (a projective map of the unit square) →
 *   mirror → slant → turn, about the box's middle → the image.
 *
 * The worker draws pictures through `pictureMap`, the canvas handles and the
 * edits use the same functions, and SVG writes the affine part as a
 * transform, so all of them agree. Everything here is plain math.
 */

/** A projective map of the plane, row by row (3 × 3, the last 1). */
export type Homography = number[];

const limit = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;
const round12 = (n: number) => Math.round(n * 1e12) / 1e12;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The corners of the box itself: no perspective. */
export const SQUARE_CORNERS: readonly number[] = [0, 0, 1, 0, 1, 1, 0, 1];

/**
 * How far a box or a selection may slant, in degrees either way: as near
 * 90 as a hundredth of a degree (tan 5730), where it would flatten
 * (RT-139; was 80). Photoshop's and Illustrator's skew fields take angles
 * to just short of 90 too.
 */
export const MAX_SKEW = 89.99;
/**
 * Fewest points of a warp mesh, across or down. There is no most:
 * Photoshop's custom warp grid goes to 50 and its split lines on with no
 * limit, Illustrator's envelope mesh to about 50 × 50.
 */
export const MIN_WARP_POINTS = 2;

/**
 * How many cells a side a warped picture is drawn in, at least: 16, or
 * two a span of a finer mesh, so every point of it bends the picture
 * (drawing at most 512 a side: past it a mesh is drawn smoothly between
 * its points, never cut).
 */
export const warpCells = (warp: WarpMesh) =>
  Math.min(512, Math.max(16, 2 * (Math.max(warp.columns, warp.rows) - 1)));

/** Whether a box draws its picture bent: perspective corners or a warp. */
export const isDistorted = (placement: Placement) =>
  !!(placement.corners || placement.warp);

/* Values: what a stored placement keeps */

function skewOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.round(limit(value, -MAX_SKEW, MAX_SKEW) * 100) / 100;
}

/** Valid corners, or none when they are missing, broken or the box's own. */
export function normalizeCorners(value: unknown): number[] | undefined {
  if (!Array.isArray(value) || value.length !== 8) return undefined;
  if (!value.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return undefined;
  }
  const corners = value.map((n: number) => round5(limit(n, -4, 5)));
  return corners.every((n, i) => Math.abs(n - SQUARE_CORNERS[i]) < 1e-5)
    ? undefined
    : corners;
}

/** Points of a mesh that leaves the box as it is. */
export function identityWarp(columns = 4, rows = 4): WarpMesh {
  const points: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      points.push(i / (columns - 1), j / (rows - 1));
    }
  }
  return { columns, rows, points };
}

/** A valid warp, or none when it is missing, broken or changes nothing. */
export function normalizeWarp(value: unknown): WarpMesh | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { columns, rows, points } = value as Record<string, unknown>;
  if (
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    !Array.isArray(points)
  ) {
    return undefined;
  }
  const c = columns as number;
  const r = rows as number;
  if (
    c < MIN_WARP_POINTS ||
    r < MIN_WARP_POINTS ||
    points.length !== c * r * 2 ||
    !points.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return undefined;
  }
  const kept = points.map((n: number) => round5(limit(n, -4, 5)));
  const flat = identityWarp(c, r).points;
  if (kept.every((n, i) => Math.abs(n - flat[i]) < 1e-5)) return undefined;
  const { frame: grown, made: by } = value as Record<string, unknown>;
  const frame = warpFrame(grown);
  const made = warpMade(by);
  return {
    columns: c,
    rows: r,
    points: kept,
    ...(frame ? { frame } : {}),
    ...(made ? { made } : {}),
  };
}

/** How a ready-made warp was made; none when it doesn't say one there is. */
function warpMade(value: unknown): WarpMade | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { style, bend, horizontal, vertical, axis } = value as Record<
    string,
    unknown
  >;
  if (!WARP_STYLES.some((each) => each === style)) return undefined;
  const share = (n: unknown) =>
    Number.isFinite(n) ? limit(n as number, -100, 100) : 0;
  return {
    style: style as WarpStyle,
    bend: share(bend),
    ...(share(horizontal) ? { horizontal: share(horizontal) } : {}),
    ...(share(vertical) ? { vertical: share(vertical) } : {}),
    ...(axis === 'vertical' ? { axis } : {}),
  };
}

function warpFrame(value: unknown): Rect | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { x, y, width, height } = value as Record<string, unknown>;
  const numbers = [x, y, width, height];
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    return undefined;
  }
  const [fx, fy, fw, fh] = (numbers as number[]).map((n) =>
    round5(limit(n, -100, 100)),
  );
  return fw > 0 && fh > 0 ? { x: fx, y: fy, width: fw, height: fh } : undefined;
}

/**
 * The optional parts of a placement as stored: only what is set, so a box
 * without them is exactly `{ x, y, width, height, rotation }`.
 */
/** The whole picture as a box: a layer's placement when nothing moved it. */
export const FULL_PLACEMENT: Placement = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
  rotation: 0,
};

/** Whether a placement is the whole picture, unmoved and unbent. */
export const isWholeFrame = (placement: Placement) =>
  placement.x === 0 &&
  placement.y === 0 &&
  placement.width === 1 &&
  placement.height === 1 &&
  placement.rotation === 0 &&
  !Object.keys(placementExtras(placement)).length;

/**
 * Whether a layer's transform moves or bends what is on it: its box is not
 * the whole picture, or it maps only a part of it (`source`).
 */
export const movesPicture = (placement: Placement, source?: Rect) =>
  !isWholeFrame(placement) ||
  (!!source &&
    (source.x !== 0 ||
      source.y !== 0 ||
      source.width !== 1 ||
      source.height !== 1));

export function placementExtras(
  placement: Partial<Placement>,
): Partial<Placement> {
  const extras: Partial<Placement> = {};
  if (placement.flipX === true) extras.flipX = true;
  if (placement.flipY === true) extras.flipY = true;
  const skewX = skewOf(placement.skewX);
  const skewY = skewOf(placement.skewY);
  if (skewX) extras.skewX = skewX;
  if (skewY) extras.skewY = skewY;
  const corners = normalizeCorners(placement.corners);
  if (corners) extras.corners = corners;
  const warp = normalizeWarp(placement.warp);
  if (warp) extras.warp = warp;
  return extras;
}

/** The placement without its mirror, slant, perspective and warp. */
export const plainPlacement = ({
  x,
  y,
  width,
  height,
  rotation,
}: Placement): Placement => ({ x, y, width, height, rotation });

/* The affine part: mirror, slant, turn */

/**
 * The box's linear map, turn · slant · mirror, on offsets from its middle in
 * pixels, as canvas a b c d. Slant is skewX then skewY, as SVG writes them.
 */
export function placementLinear(
  placement: Placement,
): [number, number, number, number] {
  const angle = radians(placement.rotation);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tx = Math.tan(radians(placement.skewX ?? 0));
  const ty = Math.tan(radians(placement.skewY ?? 0));
  const fx = placement.flipX ? -1 : 1;
  const fy = placement.flipY ? -1 : 1;
  // skewX · skewY = [[1 + tx ty, tx], [ty, 1]]
  const k11 = 1 + tx * ty;
  const k12 = tx;
  const k21 = ty;
  const k22 = 1;
  return [
    (cos * k11 - sin * k21) * fx,
    (sin * k11 + cos * k21) * fx,
    (cos * k12 - sin * k22) * fy,
    (sin * k12 + cos * k22) * fy,
  ];
}

/** From 0–1 of the box (before any warp or corners) to pixels of `image`. */
export function placementAffine(placement: Placement, image: Size): Affine {
  const [a, b, c, d] = placementLinear(placement);
  const w = placement.width * image.width;
  const h = placement.height * image.height;
  const cx = (placement.x + placement.width / 2) * image.width;
  const cy = (placement.y + placement.height / 2) * image.height;
  const A = a * w;
  const B = b * w;
  const C = c * h;
  const D = d * h;
  return [A, B, C, D, cx - (A + C) / 2, cy - (B + D) / 2];
}

/**
 * The box whose map is `m` (`placementAffine`'s, from 0–1 of the box to
 * pixels of `image`): its middle, sides, turn and a slant along x. Any map
 * of a box is one: a scale more one way than the other of a turned box,
 * or a slant along y, comes back as a turn and a slant along x. Where `m`
 * mirrors, the box mirrors the way `like` does (across when `like` doesn't
 * mirror one way); `like`'s perspective and warp, in the box's own units,
 * stay. What every edit that moves, scales or turns boxes uses: compose the
 * maps, read the box back once. Null when `m` flattens the box.
 */
export function placementFromAffine(
  m: Affine,
  image: Size,
  like: Placement,
): Placement | null {
  const [A, B, C, D] = m;
  const det = A * D - B * C;
  const w = Math.hypot(A, B);
  if (!w || Math.abs(det) < 1e-12) return null;
  const flipX = !!like.flipX;
  const flipY = !!like.flipY;
  let fx = 1;
  let fy = 1;
  if (det < 0) {
    if (flipY && !flipX) fy = -1;
    else fx = -1;
  } else if (flipX && flipY) {
    fx = -1;
    fy = -1;
  }
  // The first side is fx · w · (cos, sin); the second, turned back, is
  // fy · h · (tan(slant), 1).
  const angle = Math.atan2(fx * B, fx * A);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const p = cos * C + sin * D;
  const q = -sin * C + cos * D;
  const h = Math.abs(q);
  const skewX = (Math.atan(p / q) * 180) / Math.PI;
  const width = w / image.width;
  const height = h / image.height;
  const [cx, cy] = applyAffine(m, 0.5, 0.5);
  // Floats' noise off (a millionth of a pixel on a 300,000 px side).
  const out: Placement = {
    x: round12(cx / image.width - width / 2),
    y: round12(cy / image.height - height / 2),
    width: round12(width),
    height: round12(height),
    rotation: round12((angle * 180) / Math.PI),
  };
  if (fx < 0) out.flipX = true;
  if (fy < 0) out.flipY = true;
  if (Math.abs(skewX) > 1e-9) out.skewX = round12(skewX);
  if (like.corners) out.corners = like.corners;
  if (like.warp) out.warp = like.warp;
  return out;
}

/**
 * Sets a canvas up so the box's middle is the origin and drawing at (±w/2,
 * ±h/2) lands on its corners, mirrored, slanted and turned: what every
 * layer drawn in a box calls before drawing.
 */
export function placeContext(
  context: {
    transform: (
      a: number,
      b: number,
      c: number,
      d: number,
      e: number,
      f: number,
    ) => void;
  },
  placement: Placement,
  image: Size,
) {
  const [a, b, c, d] = placementLinear(placement);
  context.transform(
    a,
    b,
    c,
    d,
    (placement.x + placement.width / 2) * image.width,
    (placement.y + placement.height / 2) * image.height,
  );
}

/**
 * The CSS transform that draws a box element (origin at its middle) in the
 * box's outline: turned and slanted. A mirror draws the same outline, so it
 * is left out and what the element holds (a label, handles) reads as is.
 */
export function placementCss(placement: Placement): string {
  const parts = [`rotate(${placement.rotation}deg)`];
  if (placement.skewX) parts.push(`skewX(${placement.skewX}deg)`);
  if (placement.skewY) parts.push(`skewY(${placement.skewY}deg)`);
  return parts.join(' ');
}

/** The SVG transform of a box whose middle is (cx, cy): the same map as `placeContext`. */
export function placementSvg(
  placement: Placement,
  cx: number,
  cy: number,
  n: (value: number) => number | string,
): string {
  let out = `translate(${n(cx)} ${n(cy)})`;
  if (placement.rotation) out += ` rotate(${n(placement.rotation)})`;
  if (placement.skewX) out += ` skewX(${n(placement.skewX)})`;
  if (placement.skewY) out += ` skewY(${n(placement.skewY)})`;
  if (placement.flipX || placement.flipY) {
    out += ` scale(${placement.flipX ? -1 : 1} ${placement.flipY ? -1 : 1})`;
  }
  return out;
}

/* Perspective */

/**
 * The projective map taking the unit square's corners (0,0), (1,0), (1,1),
 * (0,1) to the quad's, in order. Null when the quad is flat.
 */
export function squareToQuad(quad: readonly number[]): Homography | null {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = quad;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const dy3 = y0 - y1 + y2 - y3;
  let g = 0;
  let h = 0;
  if (Math.abs(dx3) > 1e-12 || Math.abs(dy3) > 1e-12) {
    const den = dx1 * dy2 - dx2 * dy1;
    if (Math.abs(den) < 1e-12) return null;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  const a = x1 - x0 + g * x1;
  const b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1;
  const e = y3 - y0 + h * y3;
  if (Math.abs(a * e - b * d) < 1e-12) return null;
  return [a, b, x0, d, e, y0, g, h, 1];
}

export function applyHomography(
  m: Homography,
  x: number,
  y: number,
): [number, number] {
  const w = m[6] * x + m[7] * y + m[8];
  const k = Math.abs(w) < 1e-12 ? 1e12 : 1 / w;
  return [(m[0] * x + m[1] * y + m[2]) * k, (m[3] * x + m[4] * y + m[5]) * k];
}

export function invertHomography(m: Homography): Homography | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  const inv = [
    A,
    -(b * i - c * h),
    b * f - c * e,
    B,
    a * i - c * g,
    -(a * f - c * d),
    C,
    -(a * h - b * g),
    a * e - b * d,
  ];
  // A projective map is the same at any scale: keep the last number 1.
  const k = Math.abs(inv[8]) > 1e-12 ? 1 / inv[8] : 1 / det;
  return inv.map((n) => n * k);
}

/** Whether four points, in order, make a quad that bulges out on every side. */
export function isConvexQuad(quad: readonly number[]): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const ax = quad[i * 2];
    const ay = quad[i * 2 + 1];
    const bx = quad[((i + 1) % 4) * 2];
    const by = quad[((i + 1) % 4) * 2 + 1];
    const cx = quad[((i + 2) % 4) * 2];
    const cy = quad[((i + 2) % 4) * 2 + 1];
    const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(cross) < 1e-12) return false;
    const s = Math.sign(cross);
    if (sign && s !== sign) return false;
    sign = s;
  }
  return true;
}

/* Warp */

/** Catmull-Rom through p1 and p2 at u (0–1), p0 and p3 on either side. */
const catmull = (p0: number, p1: number, p2: number, p3: number, u: number) =>
  0.5 *
  (2 * p1 +
    (p2 - p0) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
    (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);

/**
 * Where the mesh takes a point of the picture (s, t in 0–1): a smooth
 * surface through every mesh point (Catmull-Rom both ways, straight past
 * the edges), so a mesh of 2 × 2 is a plain four-corner bend and a flat mesh
 * changes nothing.
 */
export function warpPoint(
  mesh: WarpMesh,
  s: number,
  t: number,
): [number, number] {
  const { columns, rows, points } = mesh;
  const at = (i: number, j: number, k: number): number => {
    // Past an edge, the line through the last two goes on.
    if (i < 0) return 2 * at(0, j, k) - at(1, j, k);
    if (i >= columns) return 2 * at(columns - 1, j, k) - at(columns - 2, j, k);
    if (j < 0) return 2 * at(i, 0, k) - at(i, 1, k);
    if (j >= rows) return 2 * at(i, rows - 1, k) - at(i, rows - 2, k);
    return points[(j * columns + i) * 2 + k];
  };
  const fs = limit(s, 0, 1) * (columns - 1);
  const ft = limit(t, 0, 1) * (rows - 1);
  const i = Math.min(Math.floor(fs), columns - 2);
  const j = Math.min(Math.floor(ft), rows - 2);
  const u = fs - i;
  const v = ft - j;
  const out: [number, number] = [0, 0];
  for (let k = 0; k < 2; k++) {
    const row = (jj: number) =>
      catmull(
        at(i - 1, jj, k),
        at(i, jj, k),
        at(i + 1, jj, k),
        at(i + 2, jj, k),
        u,
      );
    out[k] = catmull(row(j - 1), row(j), row(j + 1), row(j + 2), v);
  }
  return out;
}

/**
 * A ready-made warp (`warpMap`) as a 5 × 5 mesh: `bend` from −100 to 100
 * (0 is flat, less than 0 bends the other way). Edit its points from there.
 */
export function warpStyle(
  style: WarpStyle,
  bend: number,
  options?: WarpOptions,
): WarpMesh {
  const map = warpMap(style, bend, options);
  const size = 5;
  const points: number[] = [];
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const [x, y] = map(i / (size - 1), j / (size - 1));
      points.push(round5(x), round5(y));
    }
  }
  const made = warpMade({ ...options, style, bend });
  return { columns: size, rows: size, points, ...(made ? { made } : {}) };
}

/* The whole map */

/**
 * Where a box's picture lands: a point of the picture (s, t in 0–1) to
 * pixels of `image`, through the warp, the corners and the box.
 */
export function pictureMap(
  placement: Placement,
  image: Size,
): (s: number, t: number) => [number, number] {
  const affine = placementAffine(placement, image);
  const quad = placement.corners ? squareToQuad(placement.corners) : null;
  const { warp } = placement;
  return (s, t) => {
    let u = s;
    let v = t;
    if (warp) [u, v] = warpPoint(warp, u, v);
    if (quad) [u, v] = applyHomography(quad, u, v);
    return applyAffine(affine, u, v);
  };
}

/** Points along the picture's edge, clockwise from its top left, in pixels of `image`. */
export function placementOutline(
  placement: Placement,
  image: Size,
  perSide = placement.warp ? Math.max(12, warpCells(placement.warp)) : 1,
): [number, number][] {
  const map = pictureMap(placement, image);
  const out: [number, number][] = [];
  const sides: [number, number, number, number][] = [
    [0, 0, 1, 0],
    [1, 0, 1, 1],
    [1, 1, 0, 1],
    [0, 1, 0, 0],
  ];
  for (const [s0, t0, s1, t1] of sides) {
    for (let k = 0; k < perSide; k++) {
      const f = k / perSide;
      out.push(map(s0 + (s1 - s0) * f, t0 + (t1 - t0) * f));
    }
  }
  return out;
}

/** The upright bounds of what a box draws, in 0–1 units of `image`. */
export function placementBounds(placement: Placement, image: Size): Rect {
  const outline = placementOutline(placement, image);
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    x: left / image.width,
    y: top / image.height,
    width: (Math.max(...xs) - left) / image.width,
    height: (Math.max(...ys) - top) / image.height,
  };
}

/** Whether a point, in 0–1 units of `image`, falls on what the box draws. */
export function placementHits(
  placement: Placement,
  point: { x: number; y: number },
  image: Size,
): boolean {
  const px = point.x * image.width;
  const py = point.y * image.height;
  if (!isDistorted(placement)) {
    const inverse = invertAffine(placementAffine(placement, image));
    if (!inverse) return false;
    const [u, v] = applyAffine(inverse, px, py);
    return u >= 0 && u <= 1 && v >= 0 && v <= 1;
  }
  // Even-odd over the outline.
  const outline = placementOutline(placement, image);
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/* Changing a placement */

/**
 * The same picture in a box fitted to it again: after its corners or warp
 * moved, the box becomes the upright box (in its own turned, slanted frame)
 * around what it draws, and the corners or warp are restated in it. What
 * shows does not change.
 */
export function refitPlacement(placement: Placement, image: Size): Placement {
  if (!isDistorted(placement)) return placement;
  // The picture's edge in 0–1 of the box, before the box's own map.
  const quad = placement.corners ? squareToQuad(placement.corners) : null;
  const local = (s: number, t: number): [number, number] => {
    let u = s;
    let v = t;
    if (placement.warp) [u, v] = warpPoint(placement.warp, u, v);
    return quad ? applyHomography(quad, u, v) : [u, v];
  };
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const steps = placement.warp ? warpCells(placement.warp) : 1;
  for (let k = 0; k <= steps; k++) {
    const f = k / steps;
    for (const [u, v] of [local(f, 0), local(f, 1), local(0, f), local(1, f)]) {
      left = Math.min(left, u);
      top = Math.min(top, v);
      right = Math.max(right, u);
      bottom = Math.max(bottom, v);
    }
  }
  const bw = right - left;
  const bh = bottom - top;
  if (!(bw > 1e-6 && bh > 1e-6)) return placement;
  if (
    Math.abs(left) < 1e-6 &&
    Math.abs(top) < 1e-6 &&
    Math.abs(bw - 1) < 1e-6 &&
    Math.abs(bh - 1) < 1e-6
  ) {
    return placement;
  }
  const remap = (points: readonly number[]) =>
    points.map((n, i) => round5(i % 2 ? (n - top) / bh : (n - left) / bw));
  // Where the box was, so the warp can come off again (a frame it had
  // already, moved into the new box).
  const was = placement.warp?.frame ?? { x: 0, y: 0, width: 1, height: 1 };
  const frame = {
    x: round5((was.x - left) / bw),
    y: round5((was.y - top) / bh),
    width: round5(was.width / bw),
    height: round5(was.height / bh),
  };
  // The new middle: the box's map works in pixels.
  const [a, b, c, d] = placementLinear(placement);
  const ox = (left + bw / 2 - 0.5) * placement.width * image.width;
  const oy = (top + bh / 2 - 0.5) * placement.height * image.height;
  const cx =
    placement.x + placement.width / 2 + (a * ox + c * oy) / image.width;
  const cy =
    placement.y + placement.height / 2 + (b * ox + d * oy) / image.height;
  const width = placement.width * bw;
  const height = placement.height * bh;
  return {
    ...placement,
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
    ...(placement.corners
      ? { corners: remap(placement.corners) }
      : placement.warp
        ? {
            warp: {
              ...placement.warp,
              points: remap(placement.warp.points),
              frame,
            },
          }
        : {}),
  };
}

/**
 * The box's own map taking a point of the image (0–1 units) back to 0–1 of
 * the box. Null when the box is flat.
 */
function toBox(placement: Placement, image: Size) {
  const inverse = invertAffine(placementAffine(placement, image));
  return inverse
    ? (x: number, y: number) =>
        applyAffine(inverse, x * image.width, y * image.height)
    : null;
}

/**
 * The picture's four corners put on points of the image (0–1 units, top
 * left, top right, bottom right, bottom left): perspective, as Photoshop's
 * Distort. The box keeps its turn, slant and mirror, and fits the quad
 * again. Null when the points do not make a quad that bulges out.
 */
export function withCorners(
  placement: Placement,
  points: readonly number[],
  image: Size,
): Placement | null {
  if (points.length !== 8 || !points.every(Number.isFinite)) return null;
  const back = toBox(placement, image);
  if (!back) return null;
  const quad: number[] = [];
  for (let i = 0; i < 4; i++) {
    quad.push(...back(points[i * 2], points[i * 2 + 1]));
  }
  if (!isConvexQuad(quad)) return null;
  return refitPlacement({ ...placement, corners: quad }, image);
}

/**
 * Where the picture's corners are now, in 0–1 units of the image: top left,
 * top right, bottom right, bottom left, without a warp's bend.
 */
export function cornersOnImage(placement: Placement, image: Size): number[] {
  const affine = placementAffine(placement, image);
  const quad = placement.corners ?? SQUARE_CORNERS;
  const out: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = applyAffine(affine, quad[i * 2], quad[i * 2 + 1]);
    out.push(x / image.width, y / image.height);
  }
  return out;
}

/**
 * One of the picture's corners (0 top left, clockwise) dragged to a point
 * of the image, the others staying: what ⌘-dragging a corner does.
 */
export function moveCorner(
  placement: Placement,
  index: number,
  point: { x: number; y: number },
  image: Size,
): Placement | null {
  const corners = cornersOnImage(placement, image);
  corners[index * 2] = point.x;
  corners[index * 2 + 1] = point.y;
  return withCorners(placement, corners, image);
}

/**
 * The box a warp started from, the warp taken off: the box it grew from
 * when it says (`WarpMesh.frame`), else the box as it is.
 */
export function unwarped(placement: Placement, image: Size): Placement {
  const { warp, ...rest } = placement;
  const frame = warp?.frame;
  if (!frame) return rest;
  // The box's map works in pixels, as `refitPlacement` does.
  const [a, b, c, d] = placementLinear(placement);
  const ox = (frame.x + frame.width / 2 - 0.5) * placement.width * image.width;
  const oy =
    (frame.y + frame.height / 2 - 0.5) * placement.height * image.height;
  const width = placement.width * frame.width;
  const height = placement.height * frame.height;
  const cx =
    placement.x + placement.width / 2 + (a * ox + c * oy) / image.width;
  const cy =
    placement.y + placement.height / 2 + (b * ox + d * oy) / image.height;
  return {
    ...rest,
    x: cx - width / 2,
    y: cy - height / 2,
    width,
    height,
  };
}

/**
 * A warp put on the box (in 0–1 of it as it was before any warp), the box
 * fitted to the bent picture; null takes the warp off, the box back as it
 * was. Another warp replaces the one there.
 */
export function withWarp(
  placement: Placement,
  warp: WarpMesh | null,
  image: Size,
): Placement {
  const base = unwarped(placement, image);
  const kept = warp ? normalizeWarp({ ...warp, frame: undefined }) : undefined;
  return kept ? refitPlacement({ ...base, warp: kept }, image) : base;
}

/**
 * The box mirrored across a line through `about` (0–1 units of the frame):
 * its middle mirrors, its turn and slant run the other way and the picture
 * flips. Mirroring a box in place is `about` its own middle.
 */
export function flipPlacement(
  placement: Placement,
  axis: 'horizontal' | 'vertical',
  about: number,
): Placement {
  const across = axis === 'horizontal';
  const cx = placement.x + placement.width / 2;
  const cy = placement.y + placement.height / 2;
  const next: Placement = {
    ...placement,
    x: across ? 2 * about - cx - placement.width / 2 : placement.x,
    y: across ? placement.y : 2 * about - cy - placement.height / 2,
    rotation: placement.rotation ? -placement.rotation : 0,
  };
  if (placement.skewX) next.skewX = -placement.skewX;
  if (placement.skewY) next.skewY = -placement.skewY;
  const flipped = across ? !placement.flipX : !placement.flipY;
  const key = across ? 'flipX' : 'flipY';
  if (flipped) next[key] = true;
  else delete next[key];
  return next;
}
