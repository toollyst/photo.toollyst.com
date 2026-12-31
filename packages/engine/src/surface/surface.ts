import {
  applyHomography,
  type Homography,
  invertHomography,
  isConvexQuad,
  squareToQuad,
} from '../core/place/placement';
import type { Size, WarpMesh } from '../core/types';

/*
 * A face of something in a photo that art is laid on, told by where its edges
 * are in the picture and nothing more: a flat one by its four corners, a
 * round one (a cup, a bottle) by the straight lines of its two sides and how
 * far the ring between them bulges at its top and at its foot. No depth is
 * guessed and nothing is modelled in 3D (docs/build/05-release.md, R-14):
 * a place on the face goes to the picture by a line of arithmetic. Pixels of
 * the picture, pure.
 */

export type XY = readonly [x: number, y: number];

/** The four corners from the top left, clockwise; and of a round one, the middle of its front at the top and at the foot. */
export type Surface = {
  corners: readonly [XY, XY, XY, XY];
  round?: readonly [top: XY, foot: XY];
  /** How large the picture is. */
  frame: Size;
};

const mix = (a: XY, b: XY, t: number): XY => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
const minus = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]];
const long = ([x, y]: XY) => Math.hypot(x, y);
const apart = (a: XY, b: XY) => long(minus(a, b));

const SAME: Homography = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A surface as the numbers a layer keeps, 0–1 of the picture: 8 for a flat one, 12 for a round one. */
export const surfaceNumbers = ({
  corners,
  round,
  frame: { width, height },
}: Surface): number[] =>
  [...corners, ...(round ?? [])].flatMap(([x, y]) =>
    [x / width, y / height].map((n) => Math.round(n * 1e6) / 1e6),
  );

/** The surface those numbers are, in pixels; null for what is none. */
export function surfaceOf(numbers: unknown, frame: Size): Surface | null {
  if (
    !Array.isArray(numbers) ||
    (numbers.length !== 8 && numbers.length !== 12) ||
    !numbers.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
    return null;
  const at = (i: number): XY => [
    numbers[i * 2] * frame.width,
    numbers[i * 2 + 1] * frame.height,
  ];
  return {
    frame,
    corners: [at(0), at(1), at(2), at(3)],
    ...(numbers.length === 12 ? { round: [at(4), at(5)] as const } : {}),
  };
}

/** Whether four corners make a face: they bulge out on every side. */
export const isFace = ({ corners }: Surface): boolean =>
  isConvexQuad(corners.flat());

/**
 * A place on the face (0–1 across from its left, 0–1 down) in the picture.
 * Across a round one goes as far as its front goes round: 0 and 1 are its
 * sides, where it turns away.
 */
export function onSurface(surface: Surface): (u: number, v: number) => XY {
  const { corners, round } = surface;
  if (!round) {
    const map = squareToQuad(corners.flat()) ?? SAME;
    return (u, v) => applyHomography(map, u, v);
  }
  const [tl, tr, br, bl] = corners;
  const top = minus(round[0], mix(tl, tr, 0.5));
  const foot = minus(round[1], mix(bl, br, 0.5));
  return (u, v) => {
    // Straight on past its sides, for a hand that drags it there.
    const seen = Math.min(1, Math.max(0, u));
    const angle = (seen - 0.5) * Math.PI;
    const across = (1 + Math.sin(angle)) / 2 + (u - seen);
    const bulge = Math.cos(angle);
    const [x, y] = mix(mix(tl, tr, across), mix(bl, br, across), v);
    const [sx, sy] = mix(top, foot, v);
    return [x + sx * bulge, y + sy * bulge];
  };
}

/** The place on the face a point of the picture is; the nearest it has, for one off a round one. */
export function offSurface(surface: Surface): (at: XY) => XY {
  const { corners, round } = surface;
  if (!round) {
    const map = squareToQuad(corners.flat());
    const back = (map && invertHomography(map)) ?? SAME;
    return ([x, y]) => applyHomography(back, x, y);
  }
  const to = onSurface(surface);
  return (at) => {
    // By steps down the slope of its two coordinates, from its middle.
    let [u, v] = [0.5, 0.5];
    const EPS = 1e-4;
    for (let i = 0; i < 24; i++) {
      const p = to(u, v);
      const miss = minus(at, p);
      if (long(miss) < 1e-3) break;
      const du = minus(to(u + EPS, v), to(u - EPS, v));
      const dv = minus(to(u, v + EPS), to(u, v - EPS));
      const det = du[0] * dv[1] - dv[0] * du[1];
      if (Math.abs(det) < 1e-12) break;
      const step = (n: number) => Math.min(0.2, Math.max(-0.2, n * 2 * EPS));
      u += step((miss[0] * dv[1] - dv[0] * miss[1]) / det);
      v += step((du[0] * miss[1] - miss[0] * du[1]) / det);
      u = Math.min(0.99, Math.max(0.01, u));
    }
    return [u, v];
  };
}

/** A lens as most photos are taken with, for how long the picture's longer side is; and how far from it one is believed. */
const LENS = { usual: 1.1, least: 0.6, most: 4 } as const;

/**
 * How wide a flat face is for how high: of all rectangles seen through one
 * lens, the one that looks as its corners do. The lens is told by the two
 * vanishing points of its sides where both are there, else a usual one.
 */
function flatAspect({ corners, frame }: Surface): number {
  const map = squareToQuad(corners.flat());
  if (!map) return 1;
  const [cx, cy] = [frame.width / 2, frame.height / 2];
  const side = (i: 0 | 1) => {
    const [x, y, z] = [map[i], map[3 + i], map[6 + i]];
    return [x - cx * z, y - cy * z, z] as const;
  };
  const [a, b] = [side(0), side(1)];
  const long = Math.max(frame.width, frame.height);
  const both = a[2] * b[2];
  const seen = both ? -(a[0] * b[0] + a[1] * b[1]) / both : -1;
  const near = (LENS.least * long) ** 2;
  const far = (LENS.most * long) ** 2;
  const lens = seen > near && seen < far ? seen : (LENS.usual * long) ** 2;
  const size = ([x, y, z]: typeof a) =>
    Math.sqrt((x * x + y * y) / lens + z * z);
  return size(a) / Math.max(1e-9, size(b));
}

/**
 * How wide the face is for how high, if it were laid flat before the eye.
 * Round, as far as its front goes round: half of what is round it. How far
 * from above it is seen is told by its bulge, and it is as much higher than
 * it looks.
 */
export function surfaceAspect(surface: Surface): number {
  const { corners, round } = surface;
  if (!round) return flatAspect(surface);
  const [tl, tr, br, bl] = corners;
  const wide = (apart(tl, tr) + apart(bl, br)) / 2;
  const high = apart(mix(tl, tr, 0.5), mix(bl, br, 0.5));
  const bulge =
    (apart(round[0], mix(tl, tr, 0.5)) + apart(round[1], mix(bl, br, 0.5))) / 2;
  const slant = Math.min(0.9, (2 * bulge) / Math.max(1e-3, wide));
  return (
    ((Math.PI / 2) * Math.max(1e-3, wide) * Math.sqrt(1 - slant * slant)) /
    Math.max(1e-3, high)
  );
}

/** Where art lies on a face: its middle (0–1 of the face), how much of the face's width it has, and how far it is turned (degrees). */
export type OnFace = { u: number; v: number; size: number; turn: number };

/** The art's own place (0–1 of it) on the face. `aspect`: how wide the art is for how high. */
export const lies = (
  { u, v, size, turn }: OnFace,
  aspect: number,
  /** How wide the face is for how high. */
  wide: number,
) => {
  const [c, s] = [
    Math.cos((turn * Math.PI) / 180),
    Math.sin((turn * Math.PI) / 180),
  ];
  return (x: number, y: number): XY => {
    const across = (x - 0.5) * size;
    const down = ((y - 0.5) * size) / aspect;
    return [u + across * c - down * s, v + (across * s + down * c) * wide];
  };
};

/**
 * The four corners of art on a flat face, or its outline's corners on a round
 * one, in the picture. `wide`: how wide the face is for how high, when that
 * is known of the picture as it was before a crop, whose middle told it.
 */
export function artCorners(
  surface: Surface,
  at: OnFace,
  aspect: number,
  wide = surfaceAspect(surface),
): Surface['corners'] {
  const to = onSurface(surface);
  const place = lies(at, aspect, wide);
  const corner = (x: number, y: number) => to(...place(x, y));
  return [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
}

/** Points a side of the mesh art is bent through on a round face: as many as a warp may have. */
const MESH = 8;

/** The mesh that lays art on a round face, its points in pixels of the picture. */
export function artMesh(
  surface: Surface,
  at: OnFace,
  aspect: number,
  wide = surfaceAspect(surface),
): WarpMesh {
  const to = onSurface(surface);
  const place = lies(at, aspect, wide);
  const points: number[] = [];
  for (let j = 0; j < MESH; j++)
    for (let i = 0; i < MESH; i++)
      points.push(...to(...place(i / (MESH - 1), j / (MESH - 1))));
  return { columns: MESH, rows: MESH, points };
}

/** Where art lies on a face, and how wide it is there for how high, by its corners in the picture. */
export function onFace(
  surface: Surface,
  corners: Surface['corners'],
): OnFace & { aspect: number } {
  const off = offSurface(surface);
  const wide = surfaceAspect(surface);
  // Down the face in the units it is wide by.
  const [a, b, c, d] = corners.map((at): XY => {
    const [u, v] = off(at);
    return [u, v / wide];
  });
  const across = mix(minus(b, a), minus(c, d), 0.5);
  const down = mix(minus(d, a), minus(c, b), 0.5);
  const middle = mix(mix(a, b, 0.5), mix(d, c, 0.5), 0.5);
  return {
    u: middle[0],
    v: middle[1] * wide,
    size: long(across),
    turn: (Math.atan2(across[1], across[0]) * 180) / Math.PI,
    aspect: long(across) / Math.max(1e-9, long(down)),
  };
}
