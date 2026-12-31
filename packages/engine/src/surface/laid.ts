import type { PathData, PathPoint } from '../core/path/vector-path';
import { withCorners, withWarp } from '../core/place/placement';
import type { Placement, Size } from '../core/types';
import {
  artCorners,
  artMesh,
  isFace,
  lies,
  type OnFace,
  onSurface,
  type Surface,
  type XY as SurfaceXY,
  surfaceAspect,
  surfaceOf,
} from './surface';

/*
 * Art on a face as a layer keeps it: the face, in 0–1 of the picture, and
 * where on it the art lies. A crop or a turn moves the face; where the art
 * lies on it stays. Pure.
 */

/**
 * `aspect`: how wide the art is for how high, on the face; `wide`, how wide
 * the face is for how high. Both as they were when it was laid: the picture's
 * middle tells the second, and a crop moves that.
 */
export type Laid = OnFace & { face: number[]; aspect: number; wide: number };

const within = (n: unknown, least: number, most: number): number | null =>
  typeof n === 'number' && Number.isFinite(n)
    ? Math.round(Math.min(most, Math.max(least, n)) * 1e6) / 1e6
    : null;

/** The art is no smaller than this of the face's width, and no larger. */
export const LAID_SIZE = { least: 0.01, most: 4 } as const;

export function normalizeLaid(value: unknown): Laid | null {
  if (!value || typeof value !== 'object') return null;
  const given = value as Partial<Laid>;
  const face = surfaceOf(given.face, { width: 1, height: 1 });
  if (!face || !isFace(face)) return null;
  const u = within(given.u, -2, 3);
  const v = within(given.v, -2, 3);
  const size = within(given.size, LAID_SIZE.least, LAID_SIZE.most);
  const turn = within(given.turn, -360, 360);
  const aspect = within(given.aspect, 0.001, 1000);
  const wide = within(given.wide, 0.001, 1000);
  if (u === null || v === null || size === null || turn === null) return null;
  if (!aspect || !wide) return null;
  return {
    face: (given.face as number[]).map((n) => Math.round(n * 1e6) / 1e6),
    u,
    v,
    size,
    turn,
    aspect,
    wide,
  };
}

/** Where a place of the art (0–1 of it) is in the picture, in pixels. */
export function onLaid(
  laid: Laid,
  surface: Surface,
): (x: number, y: number) => SurfaceXY {
  const to = onSurface(surface);
  const place = lies(laid, laid.aspect, laid.wide);
  return (x, y) => to(...place(x, y));
}

/** The box that draws a picture lying so, all of it stretched over the art. */
export function laidPlacement(laid: Laid, frame: Size): Placement | null {
  const surface = surfaceOf(laid.face, frame);
  if (!surface) return null;
  const mesh = surface.round
    ? artMesh(surface, laid, laid.aspect, laid.wide)
    : null;
  const places =
    mesh?.points ?? artCorners(surface, laid, laid.aspect, laid.wide).flat();
  // Begun where it ends: a bend is told by how far it goes from its box, which has an end.
  const [xs, ys] = [0, 1].map((k) => places.filter((_, i) => i % 2 === k));
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const wide = Math.max(1e-3, Math.max(...xs) - x);
  const high = Math.max(1e-3, Math.max(...ys) - y);
  const box: Placement = {
    x: x / frame.width,
    y: y / frame.height,
    width: wide / frame.width,
    height: high / frame.height,
    rotation: 0,
  };
  return mesh
    ? withWarp(
        box,
        {
          ...mesh,
          points: places.map((n, i) =>
            i % 2 ? (n - y) / high : (n - x) / wide,
          ),
        },
        frame,
      )
    : withCorners(
        box,
        places.map((n, i) => n / (i % 2 ? frame.height : frame.width)),
        frame,
      );
}

/** How far a quarter of a ring's handles reach. */
const REACH = 0.5522847498;

/** The outline of a face, 0–1 of the picture: what art on it is seen within. */
export function faceOutline({ corners, round, frame }: Surface): PathData {
  const place = (x: number, y: number) => ({
    x: x / frame.width,
    y: y / frame.height,
  });
  if (!round)
    return [{ closed: true, points: corners.map(([x, y]) => place(x, y)) }];
  const [tl, tr, br, bl] = corners;
  /** Three points round the front of a ring, from its left. */
  const ring = (
    a: Surface['corners'][0],
    b: Surface['corners'][0],
    front: Surface['corners'][0],
  ): PathPoint[] => {
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const half = [(b[0] - a[0]) / 2, (b[1] - a[1]) / 2];
    const bulge = [front[0] - middle[0], front[1] - middle[1]];
    const at = (x: number, y: number) =>
      place(
        middle[0] + half[0] * x + bulge[0] * y,
        middle[1] + half[1] * x + bulge[1] * y,
      );
    return [
      { ...at(-1, 0), out: at(-1, REACH) },
      { ...at(0, 1), in: at(-REACH, 1), out: at(REACH, 1) },
      { ...at(1, 0), in: at(1, REACH) },
    ];
  };
  const foot = ring(bl, br, round[1])
    .reverse()
    .map(({ in: from, out: to, ...p }) => ({
      ...p,
      ...(to ? { in: to } : {}),
      ...(from ? { out: from } : {}),
    }));
  return [{ closed: true, points: [...ring(tl, tr, round[0]), ...foot] }];
}

/** Art as it is first laid on a face: in its middle, upright, over most of what is seen well of it. */
export function firstLaid(surface: Surface, aspect: number): OnFace {
  const wide = surfaceAspect(surface);
  // A round face turns away toward its sides.
  const across = surface.round ? 0.5 : 0.7;
  return {
    u: 0.5,
    v: 0.5,
    size: Math.min(across, (0.7 * aspect) / wide),
    turn: 0,
  };
}
