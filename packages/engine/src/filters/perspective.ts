import { fitHomography } from '../stack/homography';
import type { Pixels } from '../stack/panorama';

/*
 * Photoshop's Perspective Crop: a four-cornered part of the picture (a sign
 * shot from the side, a page on a table) made a straight rectangle. Each
 * output pixel is read back through the homography from the rectangle to
 * the corners, averaged over a few samples where the part shrinks. Pure.
 */

export type Quad = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];

type Edge = { x1: number; y1: number; x2: number; y2: number };

/** The corners (top left, top right, bottom right, bottom left) of a top and a bottom edge (0–1) on a `width` × `height` picture, in pixels. */
export function quadOf(
  top: Edge,
  bottom: Edge,
  width: number,
  height: number,
): Quad {
  return [
    [top.x1 * width, top.y1 * height],
    [top.x2 * width, top.y2 * height],
    [bottom.x2 * width, bottom.y2 * height],
    [bottom.x1 * width, bottom.y1 * height],
  ];
}

/** The size the corners (top left, top right, bottom right, bottom left) straighten to: their edges' average lengths. */
export function straightSize(quad: Quad): { width: number; height: number } {
  const length = (a: [number, number], b: [number, number]) =>
    Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [tl, tr, br, bl] = quad;
  return {
    width: Math.max(1, Math.round((length(tl, tr) + length(bl, br)) / 2)),
    height: Math.max(1, Math.round((length(tl, bl) + length(tr, br)) / 2)),
  };
}

/** The least the shape is wide or tall, in pixels, to be straightened. */
const THIN = 2;

/**
 * Why four corners (top left, top right, bottom right, bottom left) make no
 * shape to straighten: their edges cross or one is inside the others
 * (`crossed`), or they are in one place or a line (`flat`). Null when they do.
 */
export function quadProblem(quad: Quad): 'crossed' | 'flat' | null {
  const turns = quad.map(([x, y], k) => {
    const [ax, ay] = quad[(k + 1) % 4];
    const [bx, by] = quad[(k + 2) % 4];
    return (ax - x) * (by - ay) - (ay - y) * (bx - ax);
  });
  const reach = Math.max(
    ...quad.flatMap(([x, y]) => quad.map(([a, b]) => Math.hypot(a - x, b - y))),
  );
  const area = Math.abs(
    quad.reduce((sum, [x, y], k) => {
      const [ax, ay] = quad[(k + 1) % 4];
      return sum + x * ay - ax * y;
    }, 0) / 2,
  );
  if (reach < THIN || turns.every((turn) => Math.abs(turn) < THIN * reach)) {
    return 'flat';
  }
  // Clockwise on the screen at every corner, and each a corner.
  if (turns.some((turn) => turn <= THIN * reach * 0.01)) return 'crossed';
  return area < THIN * reach ? 'flat' : null;
}

/** A 35 mm frame's diagonal, in mm: what an equivalent focal length is of. */
const FRAME_35 = Math.hypot(36, 24);
/** What a sheet is most often photographed with when nothing says: a phone. */
const USUAL_35 = 28;
/** The lenses there are: another one found means the corners don't say it. */
const LENSES_35 = [10, 400] as const;
/** How far apart two edges must point, in radians, to say how far away they meet: 3°. */
const DRAWN_TOGETHER = (3 * Math.PI) / 180;

/** The shape four corners had before the camera saw them from the side, and what told it. */
export type QuadShape = { ratio: number; by: 'lens' | 'corners' | 'guess' };

/**
 * The shape (width / height) of the flat thing whose corners `quad` are, on
 * a picture of `size` whose middle the lens pointed at: by the lens's 35 mm
 * equivalent when it is known; by the corners alone when both pairs of
 * edges draw together; else as if a phone had taken it, which is a guess.
 * From Zhang and He's whiteboard scanning (US7171056, expired 2025): the
 * plane's two directions are at right angles, and as long as its sides.
 */
export function shapeOfQuad(
  quad: Quad,
  size: { width: number; height: number },
  focal35?: number,
): QuadShape {
  type Vector = [number, number, number];
  const [m1, m2, m4, m3] = quad.map(
    ([x, y]): Vector => [x - size.width / 2, y - size.height / 2, 1],
  );
  const cross = (a: Vector, b: Vector): Vector => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const across = cross(m1, m4);
  const k2 = dot(across, m3) / dot(cross(m2, m4), m3);
  const k3 = dot(across, m2) / dot(cross(m3, m4), m2);
  // Along the top edge and down the left one, as far as each goes.
  const along = m2.map((v, i) => k2 * v - m1[i]) as Vector;
  const down = m3.map((v, i) => k3 * v - m1[i]) as Vector;
  const of = (focal: number) => {
    const length = ([x, y, z]: Vector) => Math.hypot(x / focal, y / focal, z);
    return length(along) / length(down);
  };
  const diagonal = Math.hypot(size.width, size.height);
  const pixels = (focal: number) => (focal / FRAME_35) * diagonal;
  if (focal35) return { ratio: of(pixels(focal35)), by: 'lens' };
  const angle = (a: number, b: number) => {
    const [from, to] = [quad[a], quad[b]];
    return Math.atan2(to[1] - from[1], to[0] - from[0]);
  };
  const apart = (a: number, b: number) =>
    Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const drawn =
    apart(angle(0, 1), angle(3, 2)) > DRAWN_TOGETHER &&
    apart(angle(0, 3), angle(1, 2)) > DRAWN_TOGETHER;
  if (drawn) {
    const squared =
      -(along[0] * down[0] + along[1] * down[1]) / (along[2] * down[2]);
    const found = Math.sqrt(squared);
    if (
      squared > 0 &&
      found >= pixels(LENSES_35[0]) &&
      found <= pixels(LENSES_35[1])
    ) {
      return { ratio: of(found), by: 'corners' };
    }
  }
  return { ratio: of(pixels(USUAL_35)), by: 'guess' };
}

/**
 * The size a Perspective Crop makes: the corners' own (`straightSize`),
 * or with a set `ratio` (width / height) that shape keeping their area.
 */
export function straightenedSize(
  quad: Quad,
  ratio: number,
): { width: number; height: number } {
  const natural = straightSize(quad);
  if (!ratio) return natural;
  const area = natural.width * natural.height;
  return {
    width: Math.max(1, Math.round(Math.sqrt(area * ratio))),
    height: Math.max(1, Math.round(Math.sqrt(area / ratio))),
  };
}

/**
 * How a `width` × `height` straightened picture reads `quad`: the
 * homography from its pixels to the picture's (null when the corners make
 * no shape) and the samples a side each pixel averages, more where many
 * of the picture's pixels fall in one.
 */
export function straightening(quad: Quad, width: number, height: number) {
  const corners: [number, number][] = [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
  const h = fitHomography(
    corners.map(([ax, ay], k) => ({
      ax,
      ay,
      bx: quad[k][0],
      by: quad[k][1],
    })),
  );
  const natural = straightSize(quad);
  const along = Math.max(natural.width / width, natural.height / height);
  return { h, samples: Math.max(1, Math.min(4, Math.ceil(along))) };
}

/**
 * The part of `source` inside `quad` (pixels), straightened to `width` ×
 * `height`. Bytes, or floats (0–255) where nothing is to be rounded.
 */
export function perspectiveCrop<
  T extends Pixels | { data: Float32Array; width: number; height: number },
>(source: T, quad: Quad, width: number, height: number): T | null {
  const { h, samples: n } = straightening(quad, width, height);
  if (!h) return null;
  const out =
    source.data instanceof Float32Array
      ? new Float32Array(width * height * 4)
      : new Uint8ClampedArray(width * height * 4);
  const { data, width: sw, height: sh } = source;
  const sum = new Float64Array(4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      sum.fill(0);
      let count = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const u = x + (i + 0.5) / n;
          const v = y + (j + 0.5) / n;
          const w = h[6] * u + h[7] * v + h[8];
          const px = (h[0] * u + h[1] * v + h[2]) / w - 0.5;
          const py = (h[3] * u + h[4] * v + h[5]) / w - 0.5;
          if (px < -0.5 || py < -0.5 || px > sw - 0.5 || py > sh - 0.5)
            continue;
          const x0 = Math.max(0, Math.min(sw - 1, Math.floor(px)));
          const y0 = Math.max(0, Math.min(sh - 1, Math.floor(py)));
          const x1 = Math.min(sw - 1, x0 + 1);
          const y1 = Math.min(sh - 1, y0 + 1);
          const tx = Math.max(0, Math.min(1, px - x0));
          const ty = Math.max(0, Math.min(1, py - y0));
          for (let c = 0; c < 4; c++) {
            const a = data[(y0 * sw + x0) * 4 + c];
            const b = data[(y0 * sw + x1) * 4 + c];
            const d = data[(y1 * sw + x0) * 4 + c];
            const e = data[(y1 * sw + x1) * 4 + c];
            const top = a + (b - a) * tx;
            sum[c] += top + (d + (e - d) * tx - top) * ty;
          }
          count++;
        }
      }
      if (!count) continue;
      const at = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) out[at + c] = sum[c] / count;
    }
  }
  return { data: out, width, height } as T;
}
